// build/games.mjs — 「诗趣游戏」题库生成器
// 从词句表 + 作品原文生成 games.json.gz（纯前端游戏用，零运行时计算）
// 设计要点：
//  1. 所有句子可溯源：引用拆句带 gid（< total）、作品带 w（在 works 字典）
//  2. 确定性随机（mulberry32 seed 固定）→ 每次构建题库幂等，避免 SW 缓存频繁失效
//  3. 质量红线：句子长度适中、无对话引文、去重
//  4. 不入 DATA_VER（与 works 同理：展示/游戏增强数据，版本解耦）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const zlib = require('node:zlib');

// ── 确定性随机（mulberry32）──────────────────────────────
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260812);
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const shuffle = arr => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// ── 切句/过滤工具 ───────────────────────────────────────
const norm = s => String(s || '').replace(/[\s，。！？；：、,.!?;:'"“”‘’（）()《》〈〉「」『』【】\[\]·—…～~\-_/\\|]+/g, '');
const BAD_START = /^(曰|云|对曰|答曰|问曰|臣闻|臣密言|亮曰|权曰|子曰|』|」|[「『])/;
const HAN = /^[\u4e00-\u9fff]+$/;

// 作品名 → 作者（从 D.works 字典）
// 拆句可出题性：长度适中、有作品、非对话引文、有正文
function isQuizPiece(p) {
  const t = (p.t || '').trim();
  const bare = norm(t);
  const len = bare.length;
  if (len < 6 || len > 40) return false;
  if (!p.w) return false;
  if (BAD_START.test(t)) return false;
  if (/^[《].+[》]$/.test(t)) return false;
  return true;
}

// ── 构建入口 ────────────────────────────────────────────
export function buildGames(D, { write }) {
  const works = new Map(D.works); // name → work {n,a,mode,t,src,note}
  // 只选「有原文可溯源」的拆句出题（w 在 works 字典 → 题目可挂原文链接）
  const pieces = D.pieces.filter(p => isQuizPiece(p) && works.has((p.w || '').trim()));
  // 作品收录频次：该作品在站内的拆句数（名篇=高频）。供前端「难度爬坡」排序（高频名句在前）。
  const wfreq = new Map();
  for (const p of D.pieces) {
    const w = (p.w || '').trim();
    if (w) wfreq.set(w, (wfreq.get(w) || 0) + 1);
  }
  // 场景/作者预索引：多出「同场景/同作者取干扰」原为 O(n²) 全扫，改查表（load.mjs 已有 bySceneMap；byAuthor 在此预建）
  const byScene = D.bySceneMap || {};
  const byAuthor = new Map(); // author -> pieces[]
  for (const p of pieces) {
    if (!byAuthor.has(p.a)) byAuthor.set(p.a, []);
    byAuthor.get(p.a).push(p);
  }

  // ============ 1. fill 挖字题 ============
  // 结构：「上句，下句。」按逗号拆成前后段，挖掉后段 2-3 个关键位（整字词），
  // 玩家从 8 个字块中选填。答案来自原句，干扰字取同场景句高频字。
  const fill = [];
  const usedFill = new Set();
  for (const p of shuffle(pieces)) {
    if (fill.length >= 300) break;
    const t = (p.t || '').trim();
    // 需要「X，Y。」两句结构（逗号或分号分隔两段）
    const m = t.match(/^(.{2,16})[，,；;](.{2,24})[。！？!?]?$/);
    if (!m) continue;
    const up = m[1], down = m[2];
    const upLen = norm(up).length, downLen = norm(down).length;
    if (upLen < 4 || downLen < 5 || upLen > 18 || downLen > 20) continue;
    const key = norm(t);
    if (usedFill.has(key)) continue;
    usedFill.add(key);
    // 挖字位：后段随机 1-2 个连续 2 字块（用位置定位，避免正则误挖）
    const downChars = [...down];
    const chars = [...new Set(downChars.filter(c => /[\u4e00-\u9fff]/.test(c)))];
    if (chars.length < 6) continue;
    // 选后段中一个「非开头、非结尾」的 2 字连续块作为答案
    let ansIdx = -1;
    for (let k = 0; k < 8; k++) {
      const at = 1 + Math.floor(rnd() * Math.max(1, downChars.length - 3));
      const two = downChars.slice(at, at + 2).join('');
      if (two.length === 2 && /[\u4e00-\u9fff]/.test(two[0]) && /[\u4e00-\u9fff]/.test(two[1]) && !downChars.slice(0, at).join('').includes(two)) {
        ansIdx = at; break;
      }
    }
    if (ansIdx < 0) continue;
    const ans = downChars.slice(ansIdx, ansIdx + 2).join('');
    const blanks = downChars.slice(0, ansIdx).join('') + '__' + downChars.slice(ansIdx + 2).join('');
    // 干扰字：同场景其他句的汉字（避免全库随机太简单；byScene 查表替代全扫）
    const distract = new Set();
    const scenePieces = p.s && p.s.length && byScene[p.s[0]] ? byScene[p.s[0]] : [];
    for (const sp of scenePieces) {
      for (const c of (sp.t || '')) if (/[\u4e00-\u9fff]/.test(c) && !ans.includes(c)) distract.add(c);
      if (distract.size >= 6) break;
    }
    if (distract.size < 6) {
      for (const sp of shuffle(pieces)) {
        for (const c of (sp.t || '')) if (/[\u4e00-\u9fff]/.test(c) && !ans.includes(c)) distract.add(c);
        if (distract.size >= 6) break;
      }
    }
    fill.push({
      q: `${up}，${blanks}。`,
      a: ans,
      opts: shuffle([...ans.split(''), ...[...distract].slice(0, 6)]).join(''),
      w: p.w, au: p.a || '', d: p.d || '', gid: p.gid, f: wfreq.get(p.w) || 0
    });
  }

  // ============ 3. feihua 飞花令（对句版：含字的两句结构句） ============
  // v3：不再存单句，改为「上句，下句。」完整两句结构 → 前端提示一半、玩家补全另一半。
  // up/down 各 3-12 字（不含标点）；整句含关键字；确定性排序（名篇优先）供前端轮流出题。
  const FEIHUA_CHARS = ['月', '花', '风', '雪', '山', '水', '春', '秋', '人', '心', '云', '雨', '夜', '梦', '酒', '天', '江', '海', '日', '年', '愁', '柳', '雁', '钟', '舟', '灯', '梅', '竹', '松', '霜'];
  const feihua = {};
  const feihuaSeen = new Set();
  for (const p of shuffle(pieces)) {
    const t = (p.t || '').trim();
    const m = t.match(/^(.{3,12})[，,；;]([^，,；;。！？!?]{3,12})[。！？!?]?$/);
    if (!m) continue;
    const up = m[1].trim(), down = m[2].trim();
    if (!/^[\u4e00-\u9fff]+$/.test(up) || !/^[\u4e00-\u9fff]+$/.test(down)) continue;
    const full = up + down;
    if (feihuaSeen.has(full)) continue;
    feihuaSeen.add(full);
    const f = wfreq.get(p.w) || 0;
    for (const ch of FEIHUA_CHARS) {
      if (!full.includes(ch)) continue;
      if (!feihua[ch]) feihua[ch] = [];
      if (feihua[ch].length >= 30) continue;
      feihua[ch].push({ up, down, full, w: p.w, au: p.a || '', gid: p.gid, f });
    }
  }
  // 每字确定性命名字篇在前（前端轮流出题体验稳定）
  for (const ch of FEIHUA_CHARS) {
    if (feihua[ch]) feihua[ch].sort((a, b) => b.f - a.f || (a.full < b.full ? -1 : 1));
  }

  // ============ 4. rebuild 拼句成篇 ============
  // 从 works（full/para）切句，选 4-6 句篇目，混入 1 句干扰（同作者/同场景）
  const rebuild = [];
  const usedRb = new Set();
  const worksArr = shuffle([...works.entries()].filter(([, w]) => (w.mode === 'full' || w.mode === 'para') && w.t && w.t.length > 40));
  for (const [name, w] of worksArr) {
    if (rebuild.length >= 200) break;
    // 切句：按段落（|||）再按句末标点切
    const lines = [];
    for (const seg of String(w.t || '').split('|||')) {
      for (const s of seg.split(/(?<=[。！？；])/)) {
        const s2 = s.trim().replace(/[「」『』]/g, '');
        const bare = norm(s2);
        if (bare.length >= 5 && bare.length <= 24 && !/^(曰|云|对曰|答曰|问曰)/.test(s2)) lines.push(s2);
      }
    }
    if (lines.length < 4 || lines.length > 6) continue;
    const key = name + '|' + lines.length;
    if (usedRb.has(key)) continue;
    usedRb.add(key);
    // 干扰句：同作者其他句（无则同场景；byAuthor 查表替代全扫）
    let intruder = null;
    const sameAuthor = (byAuthor.get(w.a) || []).filter(p => !lines.some(l => norm(l) === norm(p.t)));
    for (const sp of shuffle(sameAuthor)) {
      const bare = norm(sp.t);
      if (bare.length >= 5 && bare.length <= 20) { intruder = sp.t; break; }
    }
    if (!intruder) {
      for (const sp of shuffle(pieces)) {
        const bare = norm(sp.t);
        if (bare.length >= 5 && bare.length <= 20 && !lines.some(l => norm(l) === bare)) { intruder = sp.t; break; }
      }
    }
    rebuild.push({ w: name, au: w.a || '', lines, intruder });
  }

  // ============ 4.5 lianju 连词成句 ============
  // 一句诗（5-8 字单段）按「古典双字词表」贪心切成 3-5 个词块，混入 1 个干扰词块。
  // 质量红线（宁缺毋滥）：单字块最多 1 个且必须位于句首或句尾（「床前/明月/光」✓，「黄河/入/海/流」✗跳过）；
  // 词表 = classic bigram 高频 top 1500 + 手工名句词（覆盖「明月/春风/千里/万里」等诗词高频块）。
  const classicPieces = pieces.filter(p => p.origin === 'classic');
  // 词表 = 出现在 ≥3 部不同作品的 2 字组合（跨作品通用才是真词；「心一/来相/人不」这类
  // 跨词边界组合只在单作品出现 → 自动排除）+ 手工名句词（覆盖「明月/春风/千里」等）。
  const bigramWorks = new Map(); // k -> Set(作品)
  for (const p of classicPieces) {
    const arr = [...norm(p.t)];
    const w = p.w || '';
    for (let i = 0; i < arr.length - 1; i++) {
      const k = arr[i] + arr[i + 1];
      if (!bigramWorks.has(k)) bigramWorks.set(k, new Set());
      bigramWorks.get(k).add(w);
    }
  }
  const HAND_LEX = ('明月 春风 白云 青山 绿水 江水 长江 黄河 天涯 人间 相思 不见 不知 何处 千里 万里 一片 孤舟 落日 长河 大漠 孤烟 落木 无边 不尽 滚滚 欲穷 更上 一层 入海 白日 依山 春眠 不觉 处处 啼鸟 夜来 风雨 花落 多少 床前 疑是 举头 低头 故乡 会当 凌绝 一览 众山 两岸 猿声 轻舟 已过 万重 千山 鸟飞 人踪 孤舟 蓑笠 独钓 寒江 遥望 瀑布 飞流 直下 三千 疑是 银河 落天 朝辞 白帝 彩云 千里 江陵 两岸 猿声 轻舟 万重 山重 水复 疑无 柳暗 花明 又村 不识 庐山 真面 只缘 身在 此山 横看 成岭 侧成 远近 高低 各不 同山 海上 明月 天涯 共此 情人 怨遥 竟夕 起相 灭烛 怜光 满披 觉露 盈手 还赠 梦佳 不堪 盈手 赠还 与君 海内 知己 天涯 比邻 无为 歧路 儿女 共沾 前不 古人 后不 来者 念天 地之 悠悠 独怆 然而 涕下 白日 依山 黄河 欲穷 更上').split(/\s+/).filter(Boolean);
  const lex = new Set([...bigramWorks.entries()].filter(([k, s]) => s.size >= 3 && /^[\u4e00-\u9fff]{2}$/.test(k)).map(e => e[0]));
  for (const w of HAND_LEX) if (w.length === 2 && /^[\u4e00-\u9fff]+$/.test(w)) lex.add(w);
  // 切词：贪心 2 字词优先；单字块 ≤1 且须在句首或句尾；块数 3-5
  const segment = t => {
    const arr = [...t];
    const blocks = [];
    let i = 0;
    while (i < arr.length) {
      if (i + 1 < arr.length && lex.has(arr[i] + arr[i + 1])) { blocks.push(arr[i] + arr[i + 1]); i += 2; }
      else { blocks.push(arr[i]); i += 1; }
    }
    if (blocks.length < 3 || blocks.length > 5) return null;
    const singleIdx = [];
    blocks.forEach((b, k) => { if (b.length === 1) singleIdx.push(k); });
    if (singleIdx.length > 1) return null;
    if (singleIdx.length === 1 && singleIdx[0] !== 0 && singleIdx[0] !== blocks.length - 1) return null;
    return blocks;
  };
  const lianju = [];
  const usedLj = new Set();
  for (const p of shuffle(classicPieces)) {
    if (lianju.length >= 200) break;
    const segs = String(p.t || '').split(/[，,；;。！？!?]/).map(s => s.trim()).filter(Boolean);
    for (const seg of segs) {
      if (lianju.length >= 200) break;
      const n = norm(seg);
      if (!HAN.test(n) || n.length < 5 || n.length > 8) continue;
      const blocks = segment(n);
      if (!blocks) continue;
      if (usedLj.has(n)) continue;
      usedLj.add(n);
      // 干扰词块：同场景/同作者句的 2 字词（classic），不与答案块重复（byScene/byAuthor 查表替代全扫）
      let intruder = null;
      const candSet = new Set(blocks);
      const near = p.s && p.s.length && byScene[p.s[0]] ? byScene[p.s[0]] : [];
      const nearPool = near.length ? near : (byAuthor.get(p.a) || []);
      for (const sp of shuffle(nearPool.length ? nearPool : classicPieces)) {
        const sn = norm(sp.t);
        if (sn === n) continue;
        for (let k = 0; k + 1 < sn.length && k < 8; k++) {
          const two = sn[k] + sn[k + 1];
          if (/[\u4e00-\u9fff]/.test(two[0]) && two.length === 2 && !candSet.has(two) && lex.has(two)) { intruder = two; break; }
        }
        if (intruder) break;
      }
      if (!intruder) {
        const fallback = shuffle([...lex]).find(w => !candSet.has(w) && !n.includes(w));
        if (fallback) intruder = fallback;
      }
      if (!intruder) continue;
      // blocks + intruder 打乱；order = 原句顺序答案块在打乱数组中的下标（前端按 order 依次点选即还原）
      // 重复词块（如「山外青山楼外楼」两个「山外」）用实例键区分，防 Map 覆盖
      const blk = blocks.map((b, k) => ({ b, k: b + '#' + k }));
      const all = shuffle([...blk.map(x => ({ b: x.b, k: x.k })), { b: intruder, k: 'x-intr' }]);
      const order = blk.map(x => all.findIndex(a => a.k === x.k));
      if (order.some(i => i < 0)) continue;
      lianju.push({ blocks: all.map(x => x.b), order, intruder, w: p.w, au: p.a || '', gid: p.gid, f: wfreq.get(p.w) || 0 });
    }
  }

  // ============ 5. scene 猜场景 ============
  // 出句 + 4 个场景选项（正确 + 同大类 3 干扰），前端用 meta.scenes 显示名
  const scenePools = {};
  const sceneById = new Map(D.scenes.map(s => [s.id, s]));
  for (const p of pieces) {
    if (!p.s || !p.s.length) continue;
    const sid = p.s[0];
    if (!sceneById.has(sid)) continue;
    if (!scenePools[sid]) scenePools[sid] = [];
    if (scenePools[sid].length >= 40) continue;
    scenePools[sid].push(p);
  }
  const sceneQ = [];
  const usedSc = new Set();
  for (const [sid, list] of shuffle(Object.entries(scenePools))) {
    if (sceneQ.length >= 300) break;
    const sInfo = sceneById.get(sid);
    if (!sInfo) continue;
    const g = sInfo.g;
    // 同大类干扰场景（排除自身）
    const sameGroup = D.scenes.filter(s => s.g === g && s.id !== sid);
    const others = D.scenes.filter(s => s.g !== g);
    for (const p of shuffle(list)) {
      if (sceneQ.length >= 300) break;
      const key = norm(p.t);
      if (usedSc.has(key)) continue;
      usedSc.add(key);
      const distract = shuffle(sameGroup).slice(0, 2).concat(shuffle(others).slice(0, 2)).slice(0, 3);
      if (distract.length < 3) continue;
      const opts = shuffle([sid, ...distract.map(s => s.id)]);
      // 同场景延伸：答对后展示「这个场景还能用」的句子（取同场景其他句 2 条）
      const related = shuffle(list.filter(x => x.gid !== p.gid)).slice(0, 2).map(x => x.gid);
      sceneQ.push({ t: p.t, w: p.w, au: p.a || '', gid: p.gid, opts, ans: opts.indexOf(sid), f: wfreq.get(p.w) || 0, related });
    }
  }

  // ============ 汇总输出 ============
  const payload = {
    v: 3,
    built: new Date().toISOString().slice(0, 10),
    meta: {
      fill: fill.length,
      feihua: Object.keys(feihua).length,
      rebuild: rebuild.length, scene: sceneQ.length, lianju: lianju.length
    },
    fill, feihua, rebuild, scene: sceneQ, lianju
  };
  const json = JSON.stringify(payload);
  const gz = zlib.gzipSync(Buffer.from(json), { level: 6 });
  write('data/games.json.gz', gz);
  return {
    count: fill.length + Object.values(feihua).reduce((a, l) => a + l.length, 0) + rebuild.length + sceneQ.length + lianju.length,
    bytes: json.length, gz: gz.length,
    fill: fill.length,
    feihua: Object.keys(feihua).length, rebuild: rebuild.length, scene: sceneQ.length, lianju: lianju.length
  };
}
