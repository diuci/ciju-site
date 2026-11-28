// build/puzz.test.mjs — 「诗谜」题库质量契约测试
// 校验：可解压 / 与 manifest 一致 / 5|7 字纯汉字 / 拼音预计算与句子逐字对应 / 可溯源 / 去重 / 体积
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
let puzz = null;
try {
  puzz = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, 'puzz.json.gz'))).toString('utf8'));
  ok(true, `puzz.json.gz 可解压（v${puzz.v}）`);
} catch (e) { ok(false, 'puzz.json.gz 不可读：' + e.message); }

if (puzz) {
  const m = man.puzz || {};
  ok(puzz.list.length === m.count, `池量 ${puzz.list.length} 与 manifest ${m.count} 一致`);
  ok(puzz.list.length >= 100, `池量充足（${puzz.list.length} 条 ≥ 100）`);

  // 2. 每句 5|7 字纯汉字、有原文、gid 有效、无重复
  let badLen = 0, badHan = 0, badW = 0, badGid = 0;
  const seen = new Set();
  for (const q of puzz.list) {
    const n = [...q.t].length;
    if (n !== 5 && n !== 7) badLen++;
    if (!/^[\u4e00-\u9fff]+$/.test(q.t)) badHan++;
    if (!q.w || !works.has(q.w.trim())) badW++;
    if (!Number.isInteger(q.gid) || q.gid < 0 || q.gid >= total) badGid++;
    if (seen.has(q.t)) badLen++; else seen.add(q.t);
  }
  ok(badLen === 0, `全部 5|7 字且无重复（异常 ${badLen}）`);
  ok(badHan === 0, `全部纯汉字（异常 ${badHan}）`);
  ok(badW === 0, `全部可溯源（w 在 works 字典，缺失 ${badW}）`);
  ok(badGid === 0, `全部 gid 有效（越界 ${badGid}）`);

  // 3. 拼音字典：池内每个字都有 py 且三元组合法
  let badPy = 0;
  for (const q of puzz.list) {
    for (const c of [...q.t]) {
      const v = puzz.py && puzz.py[c];
      if (!Array.isArray(v) || v.length !== 3) { badPy++; continue; }
      if (typeof v[0] !== 'string' || typeof v[1] !== 'string') badPy++;
      if (typeof v[2] !== 'number' || v[2] < 0 || v[2] > 5) badPy++;
    }
  }
  ok(badPy === 0, `拼音字典覆盖池内全部字且三元组合法（异常 ${badPy}）`);
  ok(Object.keys(puzz.py || {}).length >= 200, `拼音字典规模合理（${Object.keys(puzz.py || {}).length} 字 ≥ 200）`);

  // 4. 例句抽查：经典名句应在内（名篇优先排序的旁证）
  const sample = ['床前明月光', '白日依山尽', '春眠不觉晓', '举头望明月', '疑是地上霜'].filter(s => puzz.list.some(q => q.t === s));
  ok(sample.length >= 2, `名句抽查命中（${sample.length}/5：${sample.join('、') || '—'}）`);

  // 5. 体积上限
  const gzSize = fs.statSync(path.join(DATA, 'puzz.json.gz')).size;
  ok(gzSize < 120 * 1024, `puzz.json.gz 体积可控（${(gzSize / 1024).toFixed(1)}KB < 120KB）`);
}

console.log(`\n${fail ? '✗' : '✅'} 诗谜题库测试 ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
