// build/games.test.mjs — 「诗趣游戏」题库质量契约测试
// 校验：可解压 / 数量与 manifest 一致 / 五类题目可溯源（gid 有效、w 在 works 字典）/ 答案正确性 / 去重
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadAll } from './load.mjs';

const DATA = path.join('www', 'data');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

const D = await loadAll();
D.pieces.forEach((p, idx) => { p.gid = idx; });
const works = new Map(D.works);
const total = D.pieces.length;

// 1. 文件存在可解压 + manifest 一致
const man = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
let games = null;
try {
  games = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, 'games.json.gz'))).toString('utf8'));
  ok(true, `games.json.gz 可解压（v${games.v}）`);
} catch (e) { ok(false, 'games.json.gz 不可读：' + e.message); }

if (games) {
  const m = man.games || {};
  ok(games.fill.length === m.fill, `fill 题数 ${games.fill.length} 与 manifest ${m.fill} 一致`);
  ok(games.rebuild.length === m.rebuild, `rebuild 题数 ${games.rebuild.length} 与 manifest ${m.rebuild} 一致`);
  ok(games.scene.length === m.scene, `scene 题数 ${games.scene.length} 与 manifest ${m.scene} 一致`);
  ok(games.lianju.length === m.lianju, `lianju 题数 ${games.lianju.length} 与 manifest ${m.lianju} 一致`);
  ok(Object.keys(games.feihua).length === m.feihua, `feihua 字数 ${Object.keys(games.feihua).length} 与 manifest ${m.feihua} 一致`);

  // 2. 所有 gid 有效（< total）且句子可溯源（w 在 works 字典）
  let badGid = 0, badW = 0;
  const checkGid = g => { if (!Number.isInteger(g) || g < 0 || g >= total) badGid++; };
  const checkW = w => { if (!w || !works.has(w)) badW++; };
  for (const x of games.fill) { checkGid(x.gid); checkW(x.w); }
  for (const ch in games.feihua) for (const x of games.feihua[ch]) { checkGid(x.gid); checkW(x.w); }
  for (const x of games.scene) { checkGid(x.gid); checkW(x.w); }
  for (const x of games.lianju) { checkGid(x.gid); checkW(x.w); }
  for (const x of games.rebuild) checkW(x.w);
  ok(badGid === 0, `全部引用 gid 有效（${games.fill.length + Object.values(games.feihua).reduce((a, l) => a + l.length, 0) + games.scene.length + games.lianju.length} 条引用，越界 ${badGid}）`);
  ok(badW === 0, `全部题目作品可溯源（w 均在 works 字典，缺失 ${badW}）`);

  // 3. fill：答案在 opts 中、题干含 __
  let badFill = 0;
  for (const x of games.fill) {
    if (!x.q.includes('__') || !x.a || x.a.length !== 2) badFill++;
    if (!x.opts.includes(x.a[0]) || !x.opts.includes(x.a[1])) badFill++;
    if (x.opts.length < 6) badFill++;
  }
  ok(badFill === 0, `fill 题结构合法（题干含空位/答案在选项/选项≥6字，异常 ${badFill}）`);

  // 4. feihua（对句版）：每字≥8句、整句含该字、up/down 纯汉字 3-12 字、同字内无重复
  const norm = s => String(s || '').replace(/[\s，。！？；：、,.!?;:'"“”‘’（）()《》〈〉「」『』【】\[\]·—…～~\-_/\\|]+/g, '');
  let badFh = 0, dupFh = 0;
  for (const ch in games.feihua) {
    const list = games.feihua[ch];
    if (list.length < 8) badFh++;
    const seenInChar = new Set();
    for (const x of list) {
      if (!x.up || !x.down) badFh++;
      if (!(x.up + x.down).includes(ch)) badFh++;
      if (!/^[\u4e00-\u9fff]{3,12}$/.test(x.up) || !/^[\u4e00-\u9fff]{3,12}$/.test(x.down)) badFh++;
      const k = norm(x.up + x.down);
      if (seenInChar.has(k)) dupFh++; else seenInChar.add(k);
    }
  }
  ok(badFh === 0, `feihua 每字≥8句且句含该字、半句 3-12 字纯汉字（异常 ${badFh}）`);
  ok(dupFh === 0, `feihua 同字内无重复句（重复 ${dupFh}）`);

  // 5. rebuild：干扰句不在答案行中、篇目有效、行数 4-7（含干扰）
  let badRb = 0;
  for (const x of games.rebuild) {
    if (x.lines.length < 4 || x.lines.length > 6) badRb++;
    if (!works.has(x.w)) badRb++;
    if (x.intruder) {
      const nl = norm(x.intruder);
      if (x.lines.some(l => norm(l) === nl)) badRb++;
    }
  }
  ok(badRb === 0, `rebuild 篇目行数 4-6、干扰句不重复（异常 ${badRb}）`);

  // 6. lianju：词块 3-6、干扰块不在答案块、order 重组=原句 norm、块数与 order 一致
  let badLj = 0;
  for (const x of games.lianju) {
    if (x.blocks.length < 4 || x.blocks.length > 7) badLj++;           // 答案 3-6 + 干扰 1
    if (!Array.isArray(x.order) || x.order.length !== x.blocks.length - 1) badLj++;
    if (x.blocks.some(b => typeof b !== 'string' || !b.length)) badLj++;
    const candSet = new Set(x.blocks);
    if (!candSet.has(x.intruder)) badLj++;
    if (x.blocks.filter(b => b === x.intruder).length !== 1) badLj++;
    // order 是 blocks 中非干扰块的下标，且重组拼接 = 原拆句的某个分段（lianju 按标点分段出题，gid 指整条拆句）
    const ansBlocks = x.order.map(i => x.blocks[i]);
    if (ansBlocks.length + 1 !== x.blocks.length) badLj++;
    if (new Set(x.order).size !== x.order.length) badLj++;
    if (x.order.some(i => i < 0 || i >= x.blocks.length || x.blocks[i] === x.intruder)) badLj++;
    const src = D.pieces[x.gid];
    if (src) {
      const joined = norm(ansBlocks.join(''));
      const segsNorm = String(src.t || '').split(/[，,；;。！？!?]/).map(s => norm(s)).filter(Boolean);
      if (!segsNorm.includes(joined)) badLj++;
    }
  }
  ok(badLj === 0, `lianju 词块重组=原句、干扰唯一且不在答案序（异常 ${badLj}）`);

  // 7. scene：opts 4 项、ans 指向正确场景
  let badSc = 0;
  const sceneSet = new Set(D.scenes.map(s => s.id));
  for (const x of games.scene) {
    if (x.opts.length !== 4) badSc++;
    if (x.ans < 0 || x.ans >= 4) badSc++;
    if (x.opts[x.ans] !== (D.pieces[x.gid] || {}).s?.[0]) badSc++;
    for (const o of x.opts) if (!sceneSet.has(o)) badSc++;
  }
  ok(badSc === 0, `scene 四选一且答案=原句场景（异常 ${badSc}）`);

  // 8. 体积上限（防题库失控膨胀）
  const gzSize = fs.statSync(path.join(DATA, 'games.json.gz')).size;
  ok(gzSize < 400 * 1024, `games.json.gz 体积可控（${(gzSize / 1024).toFixed(1)}KB < 400KB）`);
}

console.log(`\n${fail ? '✗' : '✅'} 游戏题库测试 ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
