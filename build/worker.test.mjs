import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';

globalThis.msgpack = msgpack;
globalThis.importScripts = () => {};
const inbox = [];
const fakeSelf = { postMessage: (m) => inbox.push(m), onmessage: null };
globalThis.self = fakeSelf;

const src = fs.readFileSync('assets/js/search-worker.js', 'utf8');
vm.runInThisContext(src, { filename: 'search-worker.js' });

const man = JSON.parse(fs.readFileSync('www/data/manifest.json', 'utf8'));
const send = async (m) => { await fakeSelf.onmessage({ data: m }); };
const rd = (n, ext) => fs.readFileSync('www/data/' + n + '.' + ext);

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; } else { fail++; console.log('  x ' + msg); } };

await send({ t: 'idx', buf: rd(man.index.n, 'gz'), ext: 'gz' });
const ready = inbox.find(x => x.t === 'ready' && x.what === 'idx');
ok(ready && ready.total === man.total, 'index ready total=' + (ready && ready.total));
ok(ready && ready.tokens === man.index.tokens, 'token count');
console.log('索引就绪：' + ready.total + ' 条 / ' + ready.tokens + ' token / 场景' + ready.names.scenes.length
  + ' 心情' + ready.names.moods.length + ' 地点' + ready.names.places.length
  + ' 作者' + ready.names.authors.length + ' 大类' + ready.names.groups.length);

for (let i = 0; i < man.shards.length; i++) await send({ t: 'shard', i, buf: rd(man.shards[i].n, 'gz'), ext: 'gz' });
console.log('分片全部载入：' + man.shards.length + ' 片');

const all = [];
for (let i = 0; i < man.shards.length; i++) {
  const pack = msgpack.decode(zlib.gunzipSync(rd(man.shards[i].n, 'gz')));
  (pack.pieces || pack).forEach((r, k) => { all[i * man.shardSize + k] = r; });
}
ok(all.length === man.total, 'brute force records ' + all.length);

const query = async (o) => {
  inbox.length = 0;
  await send(Object.assign({ t: 'q', rid: 1 }, o));
  const rs = inbox.filter(x => x.t === 'res');
  return rs[rs.length - 1];
};
const brute = (pred) => { const out = []; for (let i = 0; i < all.length; i++) if (pred(all[i])) out.push(i); return out; };
// 与构建期 index.mjs / worker matchText 同一口径：正文域 t/x/o/a/w + 名称域（场景名+kw、心情、地点、地名）
const N = ready.names;
const mapOf = (list, key, extra) => new Map(list.map(x => [x[key], ((x.name || '') + (extra && x[extra] ? ' ' + x[extra].join(' ') : '')).toLowerCase()]));
const SN = mapOf(N.scenes, 'id', 'kw'), MN = mapOf(N.moods, 'id'), PN = mapOf(N.places, 'id'), GN = mapOf(N.geo, 'id');
const nameHit = (ids, mp, q) => (ids || []).some(i => (mp.get(i) || '').includes(q));
const hasText = (r, q0) => {
  const q = q0.toLowerCase();
  return [r.t, r.x, r.o, r.a, r.w].some(v => v && v.toLowerCase().includes(q)) ||
    nameHit(r.s, SN, q) || nameHit(r.m, MN, q) || nameHit(r.pl, PN, q) || nameHit(r.gw, GN, q) || nameHit(r.gd, GN, q);
};

for (const q of ['明月', '长安', '春风', '不知', '归去']) {
  const r = await query({ q, mode: 'precise' });
  const b = brute(x => hasText(x, q));
  const got = [...r.gids].sort((a, c) => a - c).join(',');
  ok(got === b.join(','), '精确 ' + q + ' worker=' + r.total + ' brute=' + b.length);
  if (got === b.join(',')) console.log('  精确「' + q + '」 ' + r.total + ' 条 exact=' + r.exact);
}
{
  const phrase = '人间值得';
  const r = await query({ q: phrase, mode: 'precise' });
  const covers = [...r.gids].slice(0, 8).map(g => {
    const rec = all[g];
    return Math.min(1, phrase.length / (rec.l || Array.from(rec.t || '').length || phrase.length));
  });
  ok(covers.every((v, i) => i === 0 || covers[i - 1] >= v),
    '短语命中按贴合度降序：' + covers.map(v => v.toFixed(2)).join(','));
  console.log('  贴合度排序「' + phrase + '」 ' + r.total + ' 条，前几：'
    + [...r.gids].slice(0, 3).map(g => all[g].t.slice(0, 24)).join(' / '));
}
{
  const r = await query({ q: '春风 江南', mode: 'combo' });
  const b = brute(x => hasText(x, '春风') && hasText(x, '江南'));
  ok([...r.gids].sort((a, c) => a - c).join(',') === b.join(','), '组合 worker=' + r.total + ' brute=' + b.length);
  console.log('  组合「春风 江南」 ' + r.total + ' 条');
}
await send({ t: 'py', buf: rd(man.pinyin.n, 'gz'), ext: 'gz' });
for (const q of ['mingyue', 'chunfeng', 'my']) {
  const r = await query({ q, mode: 'fuzzy' });
  ok(r.total > 0, '拼音 ' + q + ' 命中 ' + r.total);
  const sample = [...r.gids].slice(0, 3).map(g => all[g].t.slice(0, 12));
  console.log('  拼音「' + q + '」 ' + r.total + ' 条 例：' + sample.join(' / '));
}
{
  const scene = ready.names.scenes[0].id;
  const r = await query({ q: '', f: { s: scene } });
  const b = brute(x => (x.s || []).includes(scene));
  ok(r.total === b.length, '分面场景 ' + scene + ': worker=' + r.total + ' brute=' + b.length);
  console.log('  分面场景「' + scene + '」 ' + r.total + ' 条');

  const r2 = await query({ q: '', f: { c: 0 } });
  const b2 = brute(x => x.c === 'classic');
  ok(r2.total === b2.length, '分面来源 classic: worker=' + r2.total + ' brute=' + b2.length);
  console.log('  分面来源 classic ' + r2.total + ' 条（古典）');

  const r3 = await query({ q: '', f: { tier: 0 } });
  const b3 = brute(x => x.l <= 12);
  ok(r3.total === b3.length, '字数档 极短: worker=' + r3.total + ' brute=' + b3.length);
  console.log('  字数档 极短(<=12字) ' + r3.total + ' 条');
}
{
  const scene = ready.names.scenes.find(s => s.id === 'songbie') || ready.names.scenes[0];
  const r = await query({ q: '风', f: { s: scene.id, tier: 1 } });
  const b = brute(x => hasText(x, '风') && (x.s || []).includes(scene.id) && x.l > 12 && x.l <= 28);
  ok(r.total === b.length, '复合 worker=' + r.total + ' brute=' + b.length);
  console.log('  复合「风」+场景' + scene.id + '+适中 ' + r.total + ' 条');
}
{
  const r = await query({ q: '𠀋𠀌', mode: 'precise' });
  ok(r.total === 0, '生僻字应 0 条');
}
{
  inbox.length = 0;
  await send({ t: 'evict' });
  const r = await query({ q: '明月', mode: 'precise' });
  ok(r.pending > 0, '弃分片后应有候选待验证 pending=' + r.pending);
  console.log('  弃分片后「明月」候选 ' + r.total + ' 条（pending ' + r.pending + '）→ 分片到货后收敛');
  inbox.length = 0;
  await send({ t: 'shard', i: 0, buf: rd(man.shards[0].n, 'gz'), ext: 'gz' });
  const rs = inbox.filter(x => x.t === 'res');
  ok(rs.length >= 1 && rs[rs.length - 1].refresh === true, '分片到货应自动推送刷新结果');
}
{
  for (let i = 0; i < man.shards.length; i++) await send({ t: 'shard', i, buf: rd(man.shards[i].n, 'gz'), ext: 'gz' });
  const r = await query({ q: '明月', mode: 'precise' });
  inbox.length = 0;
  await send({ t: 'items', rid: 9, gids: [...r.gids].slice(0, 5) });
  const it = inbox.find(x => x.t === 'items');
  ok(it && it.items.length === Math.min(5, r.total), 'items 返回条数');
  const got = it.items.filter(Boolean).length;
  console.log('  items：请求 5 条，已解码 ' + got + ' 条，仍缺分片 ' + it.need.length + ' 个');
}

console.log('\n断言 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
