// build/puzz.mjs — 「诗谜」题库生成器（汉兜式·猜诗句）
// 从词句表选 5/7 字纯汉字名句，pinyin-pro 构建期预计算每字的声母/韵母/声调，
// 前端做 Wordle 式四维反馈（字格绿黄灰 + 拼音线索高亮），零运行时开销。
// 设计要点：
//  1. 目标句 = 5 或 7 字纯汉字、有原文（w 在 works）、名篇优先（f=作品拆句频次）
//  2. 拆句多为整联/整首（逗号句号分隔多段）→ 按标点全段拆分，每段 5|7 字且全段都是诗才入池
//  3. py 为「全局字→[声母,韵母,声调]」字典（去重，前端按字查询；输入生僻字缺失仅拼音行留空）
//  4. 池按名篇频次排序取 top（控体积）；确定性排序；不入 DATA_VER（同 games/works 解耦）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const zlib = require('node:zlib');
const { pinyin } = require('pinyin-pro');

const norm = s => String(s || '').replace(/[\s，。！？；：、,.!?;:'"“”‘’（）()《》〈〉「」『』【】\[\]·—…～~\-_/\\|]+/g, '');
const HAN = /^[\u4e00-\u9fff]+$/;
const BAD_START = /^(曰|云|对曰|答曰|问曰|臣闻|臣密言|亮曰|权曰|子曰|』|」|[「『])/;
const POOL_CAP = 3000; // 名篇优先截断，控体积

export function buildPuzz(D, { write }) {
  const works = new Map(D.works);
  // 作品收录频次（名篇=高频）
  const wfreq = new Map();
  for (const p of D.pieces) {
    const w = (p.w || '').trim();
    if (w) wfreq.set(w, (wfreq.get(w) || 0) + 1);
  }

  const isPQ = n => { const l = [...n].length; return (l === 5 || l === 7) && HAN.test(n); };
  const pool = [];
  const seen = new Set();
  for (const p of D.pieces) {
    // 诗谜定位 = 古典名句（飞鸟集等翻译诗/现代句按 origin 排除，避免 f 频次霸榜）
    if (p.origin !== 'classic') continue;
    if (!p.w || !works.has(p.w.trim())) continue;
    const rawT = String(p.t || '').trim();
    if (!rawT || BAD_START.test(rawT)) continue;
    // 按标点拆段；整句段数 2-4 且每段都是 5|7 字纯汉字 → 整首/整联入池（散文夹带整段跳过）
    const segs = rawT.split(/[，,；;。！？!?]/).map(s => s.trim()).filter(Boolean);
    const parts = segs.map(s => norm(s)).filter(n => n && HAN.test(n));
    if (parts.length === segs.length && parts.length >= 2 && parts.length <= 4 && parts.every(isPQ)) {
      // 权重：作品收录句数 + 拆句段数×5（「床前明月光」整首 4 句合一拆句 f=1 但段数 4 → 21；
      // 冷门两句句 f=1,segs=2 → 11，名篇排序大幅靠前）
      const wgt = (wfreq.get(p.w) || 0) + parts.length * 5;
      for (const h of parts) {
        if (!seen.has(h)) { seen.add(h); pool.push({ t: h, a: p.a || '', w: p.w, d: p.d || '', gid: p.gid, f: wgt }); }
      }
      continue;
    }
    // 单句路径：本身就是 5|7 字
    if (segs.length === 1) {
      const raw = norm(segs[0]);
      if (!seen.has(raw) && isPQ(raw)) {
        seen.add(raw);
        pool.push({ t: raw, a: p.a || '', w: p.w, d: p.d || '', gid: p.gid, f: wfreq.get(p.w) || 0 });
      }
    }
  }

  // 名篇优先 + 确定性排序 → 取 top（控体积）
  pool.sort((a, b) => b.f - a.f || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  const list = pool.slice(0, POOL_CAP);

  // 全局字→[声母, 韵母, 声调] 字典（含目标句全部字；输入句的字查同一字典，缺失仅拼音行留空）
  const pyMap = {};
  for (const q of list) {
    for (const c of [...q.t]) {
      if (pyMap[c]) continue;
      try {
        const fin = pinyin(c, { pattern: 'final', toneType: 'num' });
        const m = /(\d)$/.exec(fin);
        pyMap[c] = [pinyin(c, { pattern: 'initial' }), m ? fin.slice(0, -1) : fin, m ? Number(m[1]) : 0];
      } catch { pyMap[c] = ['', '', 0]; }
    }
  }

  const payload = {
    v: 2,
    built: new Date().toISOString().slice(0, 10),
    meta: { n5: list.filter(q => [...q.t].length === 5).length, n7: list.filter(q => [...q.t].length === 7).length, total: list.length },
    py: pyMap,
    list: list.map(q => ({ t: q.t, a: q.a, w: q.w, d: q.d, gid: q.gid }))
  };
  const json = JSON.stringify(payload);
  const gz = zlib.gzipSync(Buffer.from(json), { level: 6 });
  write('data/puzz.json.gz', gz);
  return { count: list.length, bytes: json.length, gz: gz.length, n5: payload.meta.n5, n7: payload.meta.n7, pyChars: Object.keys(pyMap).length };
}
