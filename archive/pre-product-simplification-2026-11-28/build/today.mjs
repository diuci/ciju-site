// 今日数据包（架构 7.x 演进）：构建期只预计算 366 天「事件→配句 gid」+「主题配句 gid」，
// 写入 today.json（配置）。实际记录不再单独发包——今日板块改为从「主分片」按 gid 取句，
// 与全站数据单一数据源，彻底消除 467KB 的重复传输；首页后台预载全量主分片后今日即就绪。
//
// 匹配口径必须与 assets/js/search-worker.js 的 matchText/matchName 完全一致：
//   正文域 = t / x / o / a / w（子串匹配）
//   名称域 = 场景名+关键词 / 心情名 / 地点名 / 地名（buildKeywords 拼装）
// 与运行期「分片到齐后的精确结果」等价（构建期跳过倒排候选，直接全表验证）。
import zlib from 'node:zlib';
import { buildKeywords } from './dataplan.mjs';

// 与 assets/js/today.js 保持一致（改动需同步）
const SEASON_KW = {
  spring: ['春', '花', '柳', '燕', '莺', '桃', '杏', '草', '绿', '风'],
  summer: ['夏', '暑', '荷', '蝉', '凉', '扇', '蛙', '雷', '骤雨', '荔枝', '瓜'],
  autumn: ['秋', '月', '霜', '枫', '菊', '雁', '桂', '梧', '黄叶', '愁'],
  winter: ['雪', '寒', '梅', '炉', '冬', '冰', '炭', '腊', '岁暮']
};
const SEASON_LABEL = { spring: '春日', summer: '夏日', autumn: '秋日', winter: '冬日' };
function seasonByMonth(m) {
  return (m >= 3 && m <= 5) ? 'spring' : (m >= 6 && m <= 8) ? 'summer' : (m >= 9 && m <= 11) ? 'autumn' : 'winter';
}
export function buildToday(D, hist, { write }) {
  const THIS_YEAR = new Date().getFullYear();

  // ── 匹配加速：每条的检索串缓存 + 单字倒排（子串匹配只需验证「首字候选」）──
  const body = D.pieces.map(p => [p.t, p.x, p.o, p.a, p.w].filter(Boolean).join(' ').toLowerCase());
  const kwStr = D.pieces.map(p => buildKeywords(p, D).toLowerCase());
  const charIdx = new Map();   // 单字 → [gid,...]（去重）
  D.pieces.forEach((p, gid) => {
    const chars = new Set(body[gid]);
    for (const ch of kwStr[gid]) chars.add(ch);
    for (const ch of chars) {
      let arr = charIdx.get(ch);
      if (!arr) { arr = []; charIdx.set(ch, arr); }
      arr.push(gid);
    }
  });
  const gidOf = new Map(D.pieces.map((p, i) => [p, i]));
  const sceneGids = sid => (D.bySceneMap[sid] || []).map(p => gidOf.get(p)).filter(g => g != null);

  const kwMap = new Map();     // 词 → gid 列表（缓存，366 天大量复用）
  function gidsOf(term) {
    const t = String(term).toLowerCase();
    if (!t) return [];
    if (kwMap.has(t)) return kwMap.get(t);
    const cand = charIdx.get(t[0]);
    const out = [];
    if (cand) {
      for (const gid of cand) {
        if (body[gid].indexOf(t) >= 0 || kwStr[gid].indexOf(t) >= 0) out.push(gid);
      }
    }
    kwMap.set(t, out);
    return out;
  }

  // ── 主题配句（复刻 today.js collectGids；seed 用 mmdd 数值保证「天级稳定、隔天换」）──
  function collectGids(theme, limit, seed) {
    const seen = new Set(), scored = [];
    const addList = (list, w) => {
      if (!list || !list.length) return;
      const off = list.length ? seed % list.length : 0;
      for (let k = 0; k < list.length; k++) {
        const gid = list[(off + k) % list.length];
        if (gid == null || seen.has(gid)) continue;
        seen.add(gid); scored.push([gid, w]);
      }
    };
    for (const sid of (theme.scenes || [])) addList(sceneGids(sid), 100);
    for (const kw of (theme.kw || [])) addList(gidsOf(kw), 60);
    if (scored.length < 4 && theme.s && SEASON_KW[theme.s]) {
      for (const kw of SEASON_KW[theme.s]) addList(gidsOf(kw), 25);
    }
    scored.sort((a, b) => b[1] - a[1]);
    return scored.slice(0, limit).map(x => x[0]);
  }

  // ── 事件配句（复刻 today.js eventGids）──
  function eventGids(ev, cap = 16) {
    const base = [...(ev.kw || [])].filter(Boolean);
    const chars = String(ev.t || '').replace(/[0-9a-zA-Z\s,，。·、（）()〔〕—\-]/g, '');
    const seen = new Set(); const kws = [];
    for (const k of base) if (!seen.has(k)) { seen.add(k); kws.push(k); }
    for (let len = 2; len <= 4 && kws.length < 14; len++) {
      for (let i = 0; i + len <= chars.length && kws.length < 14; i++) {
        const w = chars.slice(i, i + len);
        if (!seen.has(w)) { seen.add(w); kws.push(w); }
      }
    }
    if (!kws.length) return { count: 0, gids: [] };
    const hits = kws.map(kw => gidsOf(kw));
    const seenG = new Set(); let count = 0; const gids = [];
    for (const hit of hits) {
      if (hit.length) count++;
      for (const gid of hit) if (!seenG.has(gid)) { seenG.add(gid); if (gids.length < cap) gids.push(gid); }
    }
    return { count, gids };
  }

  // ── 逐日生成（与运行期 todayTheme 同序：节日 → 节气 → 时令）──
  const days = {};
  const allGids = new Set();
  for (let m = 1; m <= 12; m++) {
    const dim = new Date(THIS_YEAR, m, 0).getDate();
    for (let d = 1; d <= dim; d++) {
      const md = ('0' + m).slice(-2) + ('0' + d).slice(-2);
      let theme;
      const cal = hist.years && hist.years[THIS_YEAR] ? hist.years[THIS_YEAR] : null;
      if (cal && cal[md]) { const f = cal[md]; theme = { n: f.n, kind: f.kind || '节日', scenes: f.scenes || [], kw: f.kw || [], s: f.s }; }
      else if (hist.terms && hist.terms[md]) { const t = hist.terms[md]; theme = { n: t.n, kind: '节气', scenes: [], kw: [], s: t.s }; }
      else { const s = seasonByMonth(m); theme = { n: SEASON_LABEL[s], kind: '时令', scenes: [], kw: [], s }; }

      const seed = Number(md);
      const themeGids = collectGids(theme, 8, seed);
      const evs = ((hist.days || {})[md] || []).map(ev => {
        const r = eventGids(ev, 16);
        return { y: ev.y, t: ev.t, d: ev.d || '', kw: ev.kw || [], count: r.count, gids: r.gids };
      });
      themeGids.forEach(g => allGids.add(g));
      evs.forEach(e => e.gids.forEach(g => allGids.add(g)));
      days[md] = { theme, themeGids, ev: evs };
    }
  }

  // ── 今日配句 gid 集合（不再单独发包：今日板块改为从主分片按 gid 取句，单一数据源，消除重复传输）──
  const recs = allGids.size;

  // ── today.json（仅 .gz，前端 fetchJSON 直接读）：只含「事件→gid」配置，记录由主分片提供 ──
  const payload = { built: new Date().toISOString().slice(0, 10), days };
  const plain = JSON.stringify(payload);
  write('data/today.json.gz', zlib.gzipSync(Buffer.from(plain), { level: 6 }));

  return { days: Object.keys(days).length, recs };
}
