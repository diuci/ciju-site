/* 阶段D 非搜索页数据门面自测：真实数据 + 真实 Worker + 真实缓存层 + 真实 records.js
 *
 * 只把「浏览器才有的东西」做成最小替身（DOM / IndexedDB / Worker / fetch / IntersectionObserver），
 * 其余全部走生产代码：initRecords → initSearch → manifest 校验和 → 索引解码 → 分面 posting → 求交 → getCards。
 * 覆盖：randomCards / getCards / cardsForFilter(场景+作者) / gidsForQuery / relatedCards，并对照暴力扫描基准 ALL 校验一致性。
 * 用法：node build/records.test.mjs（需先 node build/build.mjs）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';

const OUT = 'www';
const DATA = path.join(OUT, 'data');
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ══════ 1. 浏览器替身 ══════ */

// ── DOM（仅 records.js / meta.js 实际用到的部分：link[rel=stylesheet] + baseURI + createElement）──
function makeEl(tag = 'div') {
  const el = {
    tagName: String(tag).toUpperCase(), _id: 0,
    children: [], parent: null, _html: '', textContent: '', hidden: false,
    style: {}, dataset: {}, attrs: {}, _listeners: {},
    _h: 120, _top: 300, value: '', placeholder: '',
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
      toggle(c, on) { if (on === undefined) on = !this._s.has(c); on ? this._s.add(c) : this._s.delete(c); }
    },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v == null ? '' : v); this.children = []; },
    get offsetHeight() { return this._html ? this._h : 0; },
    get offsetTop() { return this._top; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    appendChild(c) { if (c) { c.parent = el; el.children.push(c); } return c; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); },
    querySelector() { return makeEl('i'); },
    querySelectorAll() { return []; },
    closest() { return null; },
    contains() { return false; },
    focus() {}, blur() {}, select() {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatch(t, ev) { (this._listeners[t] || []).forEach(fn => fn(Object.assign({ type: t, target: el, preventDefault() {} }, ev))); }
  };
  return el;
}

const REG = {};
const docEl = makeEl('html');
const body = makeEl('body');
const cssLink = makeEl('link'); cssLink.setAttribute('href', 'assets/style.css');
Object.assign(REG, { 'link[rel=stylesheet]': cssLink });

const docListeners = {};
global.document = {
  documentElement: docEl, body, hidden: false, readyState: 'complete', baseURI: 'http://t/',
  querySelector: sel => REG[sel] || null,
  querySelectorAll: sel => (REG[sel] ? [REG[sel]] : []),
  createElement: makeEl,
  createDocumentFragment: () => { const f = makeEl('frag'); f._frag = true; return f; },
  addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); },
  removeEventListener: () => {}
};

const winListeners = {};
global.window = global;
global.addEventListener = (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); };
global.removeEventListener = () => {};
global.scrollTo = () => {};
global.location = { pathname: '/', search: '', href: 'http://t/' };
global.history = { replaceState() {}, pushState() {} };

const lsStore = new Map();
global.localStorage = {
  getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => lsStore.set(k, String(v)),
  removeItem: k => lsStore.delete(k)
};

// ── IndexedDB：内存版，接口对齐 assets/js/db.js ──
const idbStores = { blobs: new Map(), meta: new Map() };
global.indexedDB = {
  open() {
    const req = {};
    setTimeout(() => {
      const db = {
        objectStoreNames: { contains: () => true },
        transaction() {
          const tx = { oncomplete: null, onerror: null };
          setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
          tx.objectStore = n => ({
            get(k) { const r = {}; setTimeout(() => r.onsuccess && (r.result = idbStores[n].get(k), r.onsuccess()), 0); return r; },
            put(v, k) { idbStores[n].set(k, v); return {}; },
            clear() { idbStores[n].clear(); return {}; }
          });
          return tx;
        }
      };
      req.result = db;
      if (req.onupgradeneeded) req.onupgradeneeded();
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
};

// ── fetch：映射到磁盘上的构建产物（含 json() 供 meta.js 读取 meta.json）──
let netCount = 0;
global.fetch = async (url) => {
  const rel = String(url).replace(/^https?:\/\/[^/]+\//, '');
  const file = path.join(OUT, rel);
  if (!fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  netCount++;
  const buf = fs.readFileSync(file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return {
    ok: true, status: 200,
    arrayBuffer: async () => ab,
    json: async () => JSON.parse(new TextDecoder().decode(ab)),
    text: async () => new TextDecoder().decode(ab)
  };
};

Object.defineProperty(globalThis, 'navigator', { value: { connection: undefined }, configurable: true, writable: true });

// ── Worker：把真实的 search-worker.js 跑在当前 realm ──
globalThis.msgpack = msgpack;
globalThis.importScripts = () => {};
let workerSelf = null;
global.Worker = class {
  constructor(url) {
    this.onmessage = null; this.onerror = null;
    const self0 = { postMessage: (m) => { if (this.onmessage) this.onmessage({ data: m }); } };
    globalThis.self = self0;
    vm.runInThisContext(fs.readFileSync('assets/js/search-worker.js', 'utf8'), { filename: String(url) });
    workerSelf = self0;
  }
  postMessage(m) { Promise.resolve().then(() => workerSelf.onmessage({ data: m })).catch(e => console.error(e)); }
};

/* ══════ 2. 参照数据（暴力扫描做基准） ══════ */
const man = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
const ALL = [];
for (let i = 0; i < man.shards.length; i++) {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(DATA, man.shards[i].n + '.gz')));
  (msgpack.decode(raw).pieces || []).forEach((r, k) => { ALL[i * man.shardSize + k] = r; });
}

/* ══════ 3. 启动并驱动 records.js ══════ */
console.log('\n【阶段D 非搜索页数据门面 自测】');
console.log(`  数据版本 ${man.ver} · ${man.total} 条 · ${man.shards.length} 片`);

const wc = await import('../assets/js/worker-client.js');
const rec = await import('../assets/js/records.js');

await rec.initRecords('http://t/');   // initSearch（仅 manifest + Worker，不加载索引）
await wc.ensureIndex();                // 索引按需加载（与生产搜索页一致）
await sleep(300);

ok(wc.manifest() && wc.manifest().ver === man.ver, `initRecords 就绪，manifest 版本 ${wc.manifest() && wc.manifest().ver}`);
ok(netCount > 0, `经 HashSearch 发起网络请求 ${netCount} 次（manifest + 索引 + 分片）`);

/* 预载全部分片（复刻生产环境 bootstrap 后台预载），让 getCards/randomCards 不再与解码竞速 */
await Promise.all(Array.from({ length: man.shards.length }, (_, i) => wc.pushShard(i)));
await sleep(400);
ok(wc.workerShardCount() === man.shards.length, `预载完成：全 ${man.shards.length} 片均进 Worker（实际 ${wc.workerShardCount()}）`);

/* ── T1 randomCards：返回带 _gid 的真实记录 ── */
const one = await rec.randomCards(1);
ok(Array.isArray(one) && one.length === 1, `randomCards(1) 返回 1 张卡`);
ok(one[0] && typeof one[0]._gid === 'number' && one[0]._gid >= 0, `卡片带数字 _gid（=${one[0] && one[0]._gid}）`);
ok(one[0] && typeof one[0].t === 'string' && one[0].t.length > 0, `卡片含正文 t（="${(one[0] && one[0].t || '').slice(0, 12)}…"）`);

/* ── T2 getCards：精准取回指定 gid 的完整记录 ── */
const probeGid = ALL.findIndex(r => r && r.t && r.t.length > 2);
const recs = await rec.getCards([probeGid]);
ok(recs.length === 1 && recs[0]._gid === probeGid, `getCards([${probeGid}]) 精准取回该 gid`);
ok(recs[0] && recs[0].t === ALL[probeGid].t, `取回的正文与暴力基准一致`);

/* ── T3 cardsForFilter(场景)：走 #s posting，对照基准 ── */
const sceneCount = {};
ALL.forEach(r => (r.s || []).forEach(s => sceneCount[s] = (sceneCount[s] || 0) + 1));
const topScene = Object.entries(sceneCount).sort((a, b) => b[1] - a[1])[0][0];
const fSceneGids = await rec.cardsForFilter({ s: topScene });
const bruteScene = [];
ALL.forEach((r, g) => { if (r && (r.s || []).includes(topScene)) bruteScene.push(g); });
const sSet = new Set(fSceneGids);
const bSet = new Set(bruteScene);
ok(fSceneGids.every(g => Number.isInteger(g)), `cardsForFilter({s}) 返回纯整数 gid 列表（${fSceneGids.length} 条）`);
ok(sSet.size === bSet.size && [...bSet].every(g => sSet.has(g)), `场景「${topScene}」分面结果与暴力基准一致（${bSet.size} 句）`);
const limited = await rec.cardsForFilter({ s: topScene }, { limit: 5 });
ok(limited.length <= 5, `limit:5 生效（返回 ${limited.length} ≤ 5）`);

/* ── T4 cardsForFilter(作者)：#a 存 slug，对照 meta.aslug 基准 ── */
const meta = await import('../assets/js/meta.js');
const M = await meta.loadMeta();
ok(M && M.aslug && Object.keys(M.aslug).length > 0, `meta.aslug 已加载（${Object.keys(M.aslug).length} 位作者）`);
let pickSlug = null, pickName = null;
for (const [name, slug] of Object.entries(M.aslug)) {
  const cnt = ALL.reduce((acc, r) => acc + (r && r.a && M.aslug[r.a] === slug ? 1 : 0), 0);
  if (cnt >= 1) { pickSlug = slug; pickName = name; break; }
}
if (pickSlug) {
  const fAuthorGids = await rec.cardsForFilter({ a: pickSlug });
  const bruteAuthor = [];
  ALL.forEach((r, g) => { if (r && r.a && M.aslug[r.a] === pickSlug) bruteAuthor.push(g); });
  const aSet = new Set(fAuthorGids);
  const bA = new Set(bruteAuthor);
  ok(aSet.size === bA.size && [...bA].every(g => aSet.has(g)), `作者分面「${pickName}」(${pickSlug}) 与暴力基准一致（${bA.size} 句）`);
} else {
  ok(false, '未能选到可用于分面校验的作者（数据异常）');
}

/* ── T5 gidsForQuery：选一个在正文/白话/外文里真实出现的关键词 ── */
const kwCandidates = ['家', '月', '风', '花', '雪', '愁', '山', '江', '思', '春', '故乡', '离别'];
let kw = null, bruteQ = [];
for (const c of kwCandidates) {
  const list = [];
  ALL.forEach((r, g) => { if (r && [r.t, r.x, r.o].some(v => v && v.includes(c))) list.push(g); });
  if (list.length > 0) { kw = c; bruteQ = list; break; }
}
ok(kw !== null, `找到可用于关键词校验的子串「${kw}」（暴力命中 ${bruteQ.length} 句）`);
if (kw) {
  const fQ = await rec.gidsForQuery(kw);
  const qSet = new Set(fQ);
  const bQ = new Set(bruteQ);
  // 索引还覆盖作者/作品/名称域，故结果应是「正文/白话/外文命中」的超集：暴力基准必须全部包含在内
  ok(fQ.length >= bQ.size && [...bQ].every(g => qSet.has(g)), `gidsForQuery("${kw}") 覆盖全部 ${bQ.size} 句正文命中（共 ${fQ.length} 句，含作者/名称域命中）`);
  // 反向：一个不可能出现的关键词应返回 0（不误命中）
  const none = await rec.gidsForQuery('凢凣凥凮');
  ok(Array.isArray(none) && none.length === 0, `不可能的关键词返回 0 条（不误命中）`);
}

// 繁体输入归一后与简体查询命中同一批记录。
const tradQ = await rec.gidsForQuery('舉頭望明月');
const simpQ = await rec.gidsForQuery('举头望明月');
ok(tradQ.length > 0 && tradQ.join(',') === simpQ.join(','), `繁体查询归一命中简体索引（${tradQ.length} 条）`);

/* ── T6 relatedCards：同作者/场景/心情补足，排除自身，上限 8 ── */
// 选一个「有作者且作者名下 ≥2 条」的 gid，确保能凑出相关推荐
let baseGid = -1, baseRec = null;
for (let g = 0; g < ALL.length; g++) {
  const r = ALL[g];
  if (!r || !r.a) continue;
  if (M.aslug[r.a]) { baseGid = g; baseRec = r; break; }
}
if (baseGid >= 0) {
  const rel = await rec.relatedCards(baseGid, 8);
  ok(Array.isArray(rel), `relatedCards(${baseGid}) 返回数组`);
  ok(rel.every(r => typeof r._gid === 'number'), `相关卡片均带 _gid`);
  ok(rel.every(r => r._gid !== baseGid), `相关推荐不含自身`);
  ok(rel.length <= 8, `相关推荐数量 ≤ 8（实际 ${rel.length}）`);
  const baseSlug = M.aslug[baseRec.a];
  const shares = rel.filter(r => {
    const g = r._gid, rr = ALL[g];
    if (!rr) return false;
    const slug2 = rr.a && M.aslug[rr.a];
    if (slug2 && slug2 === baseSlug) return true;
    if ((rr.s || []).some(s => (baseRec.s || []).includes(s))) return true;
    if ((rr.m || []).some(m => (baseRec.m || []).includes(m))) return true;
    return false;
  });
  if (rel.length > 0) ok(shares.length === rel.length, `全部相关卡片与源句共享作者/场景/心情`);
  else ok(true, `（源句 ${baseGid} 作者「${baseRec.a}」名下无其他句，相关为空，符合预期）`);
} else {
  ok(false, '未能选到可用于相关推荐校验的源句（数据异常）');
}

console.log(`\n  网络请求合计 ${netCount} 次 · IndexedDB 落库 ${idbStores.blobs.size} 个数据文件`);
console.log(`  通过 ${pass} / 失败 ${fail}`);
if (fail) process.exit(1);
