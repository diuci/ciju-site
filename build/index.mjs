// 索引器 v2：构建「与分片独立」的倒排索引（架构 2.3 / 2.4）。
//
// v1 的教训：把「整句拼音」当 token 存，产生 42,031 条超长 token（均长 55 字符），
// 光 token 表就 2.78MB（brotli 488KB），索引整体 brotli 1.07MB —— 与全部分片同量级，
// 放进预加载关键路径（架构 6.1）不可接受。v2 做三件事：
//   1) 拼音从核心索引剥离 → 见 pinyinidx.mjs（旁挂文件，输入拉丁字母时才按需加载）；
//   2) posting 改 delta + varint 连续编码（一个大 Buffer + 偏移表），替代 46k 个独立 Int32 Buffer；
//   3) 增加「分面 token」(#s/#m/#p/#a/#g/#c/#w/#d) 与 lens/cls 旁路数组
//      → 场景/心情/地点/作者/大类/来源/字数 的筛选与计数，索引就绪即可全站进行，无需任何分片。
//
// 分词规则：中文按单字；英文/数字按词（小写）；场景/心情/地点/作者/作品/地名 同样分词。
// posting = 命中该 token 的全局整数 id（升序去重）。
import { SHARD_SIZE, cjkChars, latinWords, buildKeywords, emitPack } from './dataplan.mjs';

// 无符号 varint（LEB128）写入
function putVarint(out, v) {
  while (v > 127) { out.push((v & 127) | 128); v >>>= 7; }
  out.push(v);
}

const CLS_CODE = { classic: 0, modern: 1, world: 2 };

export function buildIndex(D, { write }) {
  const pieces = D.pieces;
  const total = pieces.length;
  const map = new Map();
  const add = (tok, gid) => {
    if (!tok) return;
    let arr = map.get(tok);
    if (!arr) { arr = []; map.set(tok, arr); }
    arr.push(gid);
  };

  const lens = Buffer.alloc(total);
  const cls = Buffer.alloc(total);

  pieces.forEach((p, gid) => {
    // 可检索正文域：正文 + 白话 + 外文原句（「怎么用」是使用建议、措辞高度雷同，入索引只会制造噪音，故排除）
    // 运行时 search-worker 的子串校验必须与这里的字段口径完全一致，否则会出现「索引命中但校验落空」
    const t = p.t || '';
    const body = [t, p.x || '', p.o || ''].join(' ');
    cjkChars(body).forEach(ch => add(ch, gid));   // 中文按字
    latinWords(body).forEach(w => add(w, gid));   // 英文按词（小写）

    const kw = buildKeywords(p, D);               // 场景名/关键词/心情/地点/地名/作者/作品
    if (kw) {
      cjkChars(kw).forEach(ch => add(ch, gid));
      latinWords(kw).forEach(w => add(w, gid));
    }

    // 分面 token：让「按分类筛选/计数」完全不依赖分片（架构 3.7 索引就绪即全站可用）
    (p.s || []).forEach(id => {
      add('#s' + id, gid);
      const sc = D.sceneMap[id];
      if (sc && sc.g) add('#g' + sc.g, gid);
    });
    (p.m || []).forEach(id => add('#m' + id, gid));
    (p.pl || []).forEach(id => add('#p' + id, gid));
    (p.gw || []).forEach(id => add('#w' + id, gid));
    (p.gd || []).forEach(id => add('#d' + id, gid));
    if (p.authorSlug) add('#a' + p.authorSlug, gid);
    const c = CLS_CODE[p.origin] ?? 1;
    add('#c' + c, gid);

    lens[gid] = Math.min(255, p.len || [...t].length);
    cls[gid] = c;
  });

  // token 升序 + posting 连续 delta/varint 编码（运行时二分查 token，按偏移切片解码）
  const tks = [...map.keys()].sort();
  const bytes = [];
  const off = Buffer.alloc((tks.length + 1) * 4);
  tks.forEach((tok, i) => {
    off.writeUInt32LE(bytes.length, i * 4);
    const ids = [...new Set(map.get(tok))].sort((a, b) => a - b);
    putVarint(bytes, ids.length);
    let prev = 0;
    for (const id of ids) { putVarint(bytes, id - prev); prev = id; }
  });
  off.writeUInt32LE(bytes.length, tks.length * 4);
  const pst = Buffer.from(bytes);

  const payload = {
    v: 2,
    shardSize: SHARD_SIZE,
    total,
    tks,
    pst,
    off,
    lens,
    cls,
    // names 供运行时做「命中校验」与筛选标签显示：索引里按名称/关键词命中的条目，
    // 正文里并不含该词，必须靠这张表才能验证（否则会被子串校验误杀）。
    names: {
      scenes: D.scenes.map(s => ({ id: s.id, name: s.name, g: s.g, kw: s.kw || [] })),
      groups: D.groups.map(g => ({ id: g.id, name: g.name })),
      moods: D.moods.map(m => ({ id: m.id, name: m.name })),
      places: D.places.map(pl => ({ id: pl.id, name: pl.name })),
      authors: D.authors.map(a => ({ slug: a.slug, name: a.name })),
      geo: (D.geo || []).map(g => ({ id: g.i, name: g.n }))
    }
  };
  return Object.assign(emitPack('index', payload, write), {
    tokenCount: tks.length, postingBytes: pst.length
  });
}
