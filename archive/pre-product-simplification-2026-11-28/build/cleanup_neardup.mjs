// 近重复（同句异写）清理：字符 bigram Jaccard 相似度 + 连通分量聚类
// 用法：
//   node build/cleanup_neardup.mjs            # 默认 T=0.55，仅预演，不改动
//   node build/cleanup_neardup.mjs 0.55 --dry # 预演并打印簇清单
//   node build/cleanup_neardup.mjs 0.55 --apply # 执行删除 + 合并标签 + 写回 xlsx
//
// 列顺序（词句 sheet）：正文/作者/作品/年代国别/场景id/心情id/怎么用/外文原句/白话/地点id
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const XLSX_PATH = path.join(ROOT, 'data', '词句数据.xlsx');

const T = parseFloat(process.argv[2] || '0.55');
const APPLY = process.argv.includes('--apply');
const DRY = !APPLY;

const normText = s => String(s || '').replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');
const splitIds = v => String(v == null ? '' : v).split(/[，,、\s]+/).map(s => s.trim()).filter(Boolean);

function bigrams(s) {
  const set = new Set();
  if (!s) return set;
  if (s.length === 1) { set.add(s); return set; }
  for (let i = 0; i + 1 < s.length; i++) set.add(s.slice(i, i + 2));
  return set;
}
function jacc(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const g of small) if (large.has(g)) inter++;
  return inter / (a.size + b.size - inter);
}

// ── 读取 ──
if (!fs.existsSync(XLSX_PATH)) { console.error('找不到数据源', XLSX_PATH); process.exit(1); }
const wb = XLSX.read(fs.readFileSync(XLSX_PATH), { type: 'buffer' });
const aoa = XLSX.utils.sheet_to_json(wb.Sheets['词句'], { header: 1, defval: '', raw: false });
const head = aoa[0].map(h => String(h).trim());
// 列索引（容错：按表头名定位，找不到用默认位置）
const col = name => { const i = head.indexOf(name); return i >= 0 ? i : -1; };
const CI = {
  t: col('正文'), a: col('作者'), w: col('作品'), d: col('年代国别'),
  s: col('场景id'), m: col('心情id'), n: col('怎么用'), o: col('外文原句'),
  x: col('白话'), pl: col('地点id')
};
// 兜底默认位置（万一表头名不匹配）
if (CI.t < 0) CI.t = 0; if (CI.a < 0) CI.a = 1; if (CI.w < 0) CI.w = 2; if (CI.d < 0) CI.d = 3;
if (CI.s < 0) CI.s = 4; if (CI.m < 0) CI.m = 5; if (CI.n < 0) CI.n = 6; if (CI.o < 0) CI.o = 7; if (CI.x < 0) CI.x = 8; if (CI.pl < 0) CI.pl = 9;
const NCOL = Math.max(CI.t, CI.a, CI.w, CI.d, CI.s, CI.m, CI.n, CI.o, CI.x, CI.pl) + 1;

// 数据行（跳过表头）
const items = [];
for (let r = 1; r < aoa.length; r++) {
  const row = aoa[r];
  if (!row || row.length === 0) continue;
  const get = i => (row[i] == null ? '' : String(row[i]).trim());
  const t = get(CI.t);
  if (!t) continue;
  const norm = normText(t);
  if (!norm) continue;
  items.push({
    r, norm, len: norm.length,
    t, a: get(CI.a), w: get(CI.w), d: get(CI.d),
    s: splitIds(row[CI.s]), m: splitIds(row[CI.m]), pl: splitIds(row[CI.pl]),
    n: get(CI.n), o: get(CI.o), x: get(CI.x),
    grams: bigrams(norm)
  });
}
console.log(`读取词句行：${items.length} 条，阈值 T=${T}`);

// ── 分桶 + 相似度连边 ──
const bucketW = 15;
const buckets = new Map();
items.forEach((it, i) => {
  const b = Math.floor(it.len / bucketW);
  if (!buckets.has(b)) buckets.set(b, []);
  buckets.get(b).push(i);
});
const parent = items.map((_, i) => i);
const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])));
const union = (a, b) => { parent[find(a)] = find(b); };

let edges = 0;
for (let i = 0; i < items.length; i++) {
  const bi = Math.floor(items[i].len / bucketW);
  for (let b = bi - 1; b <= bi + 1; b++) {
    const arr = buckets.get(b);
    if (!arr) continue;
    for (const j of arr) {
      if (j <= i) continue;
      const sim = jacc(items[i].grams, items[j].grams);
      if (sim >= T) { union(i, j); edges++; }
    }
  }
}
console.log(`相似边：${edges} 条`);

// ── 连通分量 → 簇 ──
const byRoot = new Map();
items.forEach((_, i) => {
  const root = find(i);
  if (!byRoot.has(root)) byRoot.set(root, []);
  byRoot.get(root).push(i);
});
const clusters = [...byRoot.values()].filter(c => c.length > 1);
console.log(`近重复簇：${clusters.length} 个（涉及 ${clusters.reduce((a, c) => a + c.length, 0)} 条）`);

// ── keeper 选择：最长最完整优先 + 合并标签 ──
const isRealAuthor = a => a.trim() && !/^[—\-—–]+$/.test(a.trim());
function keeperOf(idxs) {
  return idxs.slice().sort((i, j) => {
    const A = items[i], B = items[j];
    if (B.norm.length !== A.norm.length) return B.norm.length - A.norm.length; // 最长
    const an = A.n.trim() ? 1 : 0, bn = B.n.trim() ? 1 : 0; if (bn !== an) return bn - an; // 有怎么用
    const aa = isRealAuthor(A.a) ? 1 : 0, ba = isRealAuthor(B.a) ? 1 : 0; if (ba !== aa) return ba - aa; // 有作者
    const aw = A.w.trim() ? 1 : 0, bw = B.w.trim() ? 1 : 0; if (bw !== aw) return bw - aw; // 有作品
    return i - j; // 稳定：保留靠前那行
  })[0];
}

const report = [];
let removeCount = 0;
const merges = [];      // {row, s, m, pl, n, o, x}  写回 keeper 用
const removedRows = []; // 待删除的数据行号（aoa 下标）
for (const idxs of clusters) {
  const k = keeperOf(idxs);
  const keeper = items[k];
  const sSet = new Set(), mSet = new Set(), plSet = new Set();
  let bestN = '', bestO = '', bestX = '';
  for (const i of idxs) {
    const it = items[i];
    it.s.forEach(id => sSet.add(id)); it.m.forEach(id => mSet.add(id)); it.pl.forEach(id => plSet.add(id));
    if (it.n.trim().length > bestN.length) bestN = it.n.trim();
    if (it.o.trim().length > bestO.length) bestO = it.o.trim();
    if (it.x.trim().length > bestX.length) bestX = it.x.trim();
  }
  // 怎么用/外文/白话：keeper 空才补（不覆盖已有）
  const nStr = keeper.n.trim() ? keeper.n.trim() : bestN;
  const oStr = keeper.o.trim() ? keeper.o.trim() : bestO;
  const xStr = keeper.x.trim() ? keeper.x.trim() : bestX;
  const removed = [];
  for (const i of idxs) {
    if (i === k) continue;
    removed.push({ r: items[i].r, t: items[i].t, a: items[i].a, w: items[i].w });
    removedRows.push(items[i].r);
  }
  removeCount += removed.length;
  merges.push({ row: keeper.r, s: [...sSet].join('，'), m: [...mSet].join('，'), pl: [...plSet].join('，'), n: nStr, o: oStr, x: xStr });
  report.push({
    keeper: { t: keeper.t, a: keeper.a, w: keeper.w, mergedScenes: sSet.size, mergedMoods: mSet.size, mergedPlaces: plSet.size },
    removed
  });
}

console.log(`每簇留 1 条，可删除：${removeCount} 条 → 剩余约 ${items.length - removeCount} 条`);

// ── 输出 ──
const reportPath = path.join(ROOT, 'data', `neardup_report_T${T}.json`);
fs.writeFileSync(reportPath, JSON.stringify(report, null, 1), 'utf8');
console.log(`簇清单已写入 ${reportPath}`);

// 抽查：含「于千万人」的簇
const sample = report.find(c => c.keeper.t.includes('于千万人') || c.removed.some(x => x.t.includes('于千万人')));
if (sample) {
  console.log('\n[抽查] 张爱玲「于千万人」簇：');
  console.log('  keeper:', sample.keeper.t, '| 合并场景', sample.keeper.mergedScenes, '心情', sample.keeper.mergedMoods, '地点', sample.keeper.mergedPlaces);
  sample.removed.forEach(x => console.log('  - 删:', x.t));
}

if (DRY) {
  console.log('\n[DRY] 仅预演，未改动数据。加 --apply 执行。');
  process.exit(0);
}

// ── APPLY ──
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
const bak = path.join(ROOT, 'data', `词句数据.backup_neardup_${stamp}.xlsx`);
fs.copyFileSync(XLSX_PATH, bak);
console.log(`\n已备份 -> ${bak}`);

// 写回 keeper 的合并标签（先更新，再删行，避免下标错位）
for (const m of merges) {
  const row = aoa[m.row];
  while (row.length < NCOL) row.push('');
  row[CI.s] = m.s; row[CI.m] = m.m; row[CI.pl] = m.pl;
  row[CI.n] = m.n; row[CI.o] = m.o; row[CI.x] = m.x;
}
const removedRowSet = new Set(removedRows);
const newAoa = aoa.filter((_, i) => !removedRowSet.has(i));
wb.Sheets['词句'] = XLSX.utils.aoa_to_sheet(newAoa);
XLSX.writeFile(wb, XLSX_PATH);
console.log(`已写回：删除 ${removedRowSet.size} 行，合并标签到 ${merges.length} 个 keeper；新表 ${newAoa.length - 1} 条词句`);
