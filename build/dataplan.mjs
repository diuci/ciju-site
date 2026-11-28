// 构建期公共数据规约：分片大小、字段短码映射、piece→紧凑记录、关键词拼装。
// 分片器 / 索引器 / 建议词典器 必须共用本文件，以保证「全局整数 id 顺序」一致。
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';
import { createHash } from 'node:crypto';
import { pinyin } from 'pinyin-pro';

const sha12 = b => createHash('sha256').update(b).digest('hex').slice(0, 12);

// 统一产出：msgpack 编码 → gzip 压缩 → 内容哈希命名 → 写盘。
// h  = 未压缩内容哈希（用于文件名与版本锁定，与压缩方式无关）
// hgz = gz 产物的校验值（运行时拿到的就是压缩字节，直接校验它，免去先解压）
// 注：浏览器 DecompressionStream 标准不含 brotli，故只产出 .gz（见 hashsearch.js pickCompress）。
export function emitPack(prefix, payload, write) {
  const mp = msgpack.encode(payload);
  const gz = zlib.gzipSync(mp, { level: 6 });
  const h = sha12(mp);
  const n = `${prefix}.${h}.mpack`;
  write(`data/${n}.gz`, gz);
  return { h, hgz: sha12(gz), n, bytes: mp.length, gz: gz.length };
}

// 每片记录条数（当前 11,378 → 6 片，每片约 208KB）。
// 4 片偏少（单片 315KB，弱网首片到位慢）；6 片在「请求并发数」与「单片体积」间更均衡，
// 今日板块所需的少数分片更快到位，且不回到早期 29 个 ~105KB 小分片的并发泥潭。
// 单片解码在 Web Worker 内不卡主线程，「今日」板块按 gid 跨片取句也只下一份数据（无重复包）。
export const SHARD_SIZE = 1900;

// 分片记录短码字段（长字段名禁入数据文件，见架构 2.2）
// i=hashId, t=正文, a=作者, w=作品, d=年代国别, s=场景ids, m=心情ids,
// pl=地点ids, l=字数, n=怎么用, o=外文原句, x=白话, gw=题咏地ids, gd=描写地ids, c=来源class
export const REC_FIELDS = ['i', 't', 'a', 'w', 'd', 's', 'm', 'pl', 'l', 'n', 'o', 'x', 'gw', 'gd', 'c', 'rec'];

function normArr(v) { return Array.isArray(v) && v.length ? v : []; }

// 把一条 piece（来自 load.mjs 的 D.pieces 元素）映射为分片用的紧凑短码记录
export function pieceToRecord(p) {
  return {
    i: p.id,
    t: p.t,
    a: p.a,
    w: p.w || '',
    d: p.d || '',
    s: normArr(p.s),
    m: normArr(p.m),
    pl: normArr(p.pl),
    l: p.l || (p.t ? [...p.t].length : 0),
    n: p.n || '',
    o: p.o || '',
    x: p.x || '',
    gw: normArr(p.gw),
    gd: normArr(p.gd),
    c: p.origin || 'modern',
    rec: p.rec !== false
  };
}

// 拼装「名称类」关键词串：场景名+场景关键词+心情名+地点名+地名(geo)+作者+作品
// 用于索引中「按名称/作者检索」与联想词典，不进分片（索引侧单独处理）
export function buildKeywords(p, D) {
  const parts = [];
  normArr(p.s).forEach(id => {
    const sc = D.sceneMap[id];
    if (sc) { parts.push(sc.name); if (sc.kw && sc.kw.length) parts.push(sc.kw.join(' ')); }
  });
  normArr(p.m).forEach(id => { const mo = D.moodMap[id]; if (mo) parts.push(mo.name); });
  normArr(p.pl).forEach(id => { const pl = D.placeMap[id]; if (pl) parts.push(pl.name); });
  normArr(p.gw).concat(normArr(p.gd)).forEach(id => {
    const g = (D.geo || []).find(x => x.i === id);
    if (g && g.n) parts.push(g.n);
  });
  if (p.a) parts.push(p.a);
  if (p.w) parts.push(p.w);
  return parts.join(' ');
}

/* ---------- 拼音与分词工具（供索引/词典使用） ---------- */

// 提取中文单字（按字建 token，见架构 2.3）
export function cjkChars(text) {
  return text.match(/\p{Script=Han}/gu) || [];
}
// 提取英文/数字词（小写）
export function latinWords(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []);
}
// 中文串的全拼（无空格拼接），如 "明月" → "mingyue"；英文/标点自动忽略
export function pinyinFull(text) {
  try {
    const arr = pinyin(text, { toneType: 'none', type: 'array' });
    return arr.join('');
  } catch { return ''; }
}
// 中文串的拼音首字母（无空格拼接），如 "明月" → "my"
export function pinyinInitials(text) {
  try {
    const arr = pinyin(text, { pattern: 'first', toneType: 'none', type: 'array' });
    return arr.join('');
  } catch { return ''; }
}
