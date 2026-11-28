// 内容线·A2：名句释义工作清单生成器（v2 · 进度计划 v1.1 T2）
// 变更：①输出迁至 data/cache/（脱离 ciju build cache，防 cache 清理断供）
//       ②新增 unanchored 明细（无法锚定 gid 的缺口 → 兜底通道数据源）
//       ③分片动态枚举全部分片（修复默认 END=11 漏 poem.012）
// 策略不变：mingju 侧一次性 s2t 转繁（与诗库一致），诗库侧零转换；题名倒排 + 正文子串锚定 gid。
// 输出 data/cache/mingju_worklist.jsonl:     { mj_id, ju, chu, zuoze, gid, paras }
//      data/cache/mingju_unanchored.jsonl:   { mj_id, ju, chu, zuoze }
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import OpenCC from 'opencc-js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');                 // chinese/
const REC = path.join(ROOT, 'data', 'records');
const CACHE = path.join(ROOT, 'data', 'cache');
const OUT = path.join(CACHE, 'mingju_worklist.jsonl');
const UNA = path.join(CACHE, 'mingju_unanchored.jsonl');

const s2t = OpenCC.Converter({ from: 'cn', to: 't' });
const norm = (s) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, '');

async function iterJsonl(p, cb) {
  const rl = readline.createInterface({ input: fs.createReadStream(p, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    const s = line.trim();
    if (s) cb(JSON.parse(s));
  }
}

fs.mkdirSync(CACHE, { recursive: true });

// 1) 缺释义名句：出处/名句 一次性转繁并归一
const byTitle = new Map();
let gapTotal = 0;
await iterJsonl(path.join(REC, 'knowledge', 'mingju.jsonl'), (r) => {
  if (String(r.raw?.释义 || '').trim()) return;
  gapTotal++;
  const tn = norm(s2t(r.raw?.出处));
  const entry = {
    mj_id: r.id,
    juT: norm(s2t(r.raw?.名句)),
    chu: r.raw?.出处,
    ju: r.raw?.名句,
    zuoze: r.raw?.作者,
  };
  if (!byTitle.has(tn)) byTitle.set(tn, []);
  byTitle.get(tn).push(entry);
});
console.log('gaps:', gapTotal, '| distinct titles:', byTitle.size);

// 2) 分片动态枚举（env WL_START/WL_END 可切片子集，默认全量）
const shardDir = path.join(REC, 'poem');
let shards = fs.readdirSync(shardDir)
  .filter((f) => /^poem\.\d+\.jsonl$/.test(f))
  .sort();
const START = Number(process.env.WL_START || 0);
const END = Number(process.env.WL_END ?? shards.length - 1);
shards = shards.slice(START, END + 1);

let found = 0;
let left = gapTotal;
const out = fs.createWriteStream(OUT, 'utf8');
for (const [i, fn] of shards.entries()) {
  const t0 = Date.now();
  let n = 0;
  const p = path.join(shardDir, fn);
  await iterJsonl(p, (rec) => {
    n++;
    if (n % 100000 === 0) process.stdout.write(`  ${fn}: ${n} rec, ${((Date.now() - t0) / 1000).toFixed(0)}s, found=${found}\n`);
    const list = byTitle.get(norm(rec.title));
    if (!list || !list.length) return;
    const text = norm((rec.paragraphs || []).join(''));
    for (let k = list.length - 1; k >= 0; k--) {
      const e = list[k];
      if (e.juT.length >= 8 && text.includes(e.juT)) {
        out.write(JSON.stringify({
          mj_id: e.mj_id, ju: e.ju, chu: e.chu, zuoze: e.zuoze,
          gid: rec.gid, paras: rec.p,
        }) + '\n');
        found++;
        left--;
        list.splice(k, 1);
      }
    }
  });
  process.stdout.write(`[${i + 1}/${shards.length}] ${fn} done in ${((Date.now() - t0) / 1000).toFixed(0)}s, found=${found}, left=${left}\n`);
}
await new Promise((r) => out.end(r));

// 3) unanchored 明细（兜底通道数据源）
const unaOut = fs.createWriteStream(UNA, 'utf8');
for (const list of byTitle.values()) {
  for (const e of list) {
    unaOut.write(JSON.stringify({ mj_id: e.mj_id, ju: e.ju, chu: e.chu, zuoze: e.zuoze }) + '\n');
  }
}
await new Promise((r) => unaOut.end(r));
console.log(`worklist -> ${path.relative(ROOT, OUT)} (${found} anchored)`);
console.log(`unanchored -> ${path.relative(ROOT, UNA)} (${left})`);
