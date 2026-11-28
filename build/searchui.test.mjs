/* 阶段C 端到端无头自测：真实数据 + 真实 Worker + 真实缓存层 + 真实 UI 模块
 *
 * 只把「浏览器才有的东西」做成最小替身（DOM / IndexedDB / Worker / fetch / IntersectionObserver），
 * 其余全部走生产代码：manifest 版本校验 → 校验和比对 → 索引载入 → 倒排求交 → 分块虚拟滚动渲染。
 * 用法：node build/searchui.test.mjs（需先 node build/build.mjs）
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

// ── DOM（innerHTML 只写不解析：本测试只校验产出的 HTML 串与结构状态）──
let elSeq = 0;
function makeEl(tag = 'div') {
  const el = {
    tagName: String(tag).toUpperCase(), _id: ++elSeq,
    children: [], parent: null, _html: '', textContent: '', hidden: false,
    style: {}, dataset: {}, attrs: {}, _listeners: {},
    _h: 120, _top: 300, value: '', placeholder: '',
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
      toggle(c, on) { if (on === undefined) on = !this._s.has(c); on ? this._s.add(c) : this._s.delete(c); }
    },
    // 真实浏览器里赋值 innerHTML 会整体替换子节点；这里必须同步清空 children，
    // 否则 clearList() 之后旧的虚拟块还挂在 results 上，测试拿到的会是孤儿节点。
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v == null ? '' : v); this.children = []; },
    get offsetHeight() { return this._html ? this._h : 0; },
    get offsetTop() { return this._top; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    appendChild(c) { if (c && c._frag) { c.children.forEach(x => { x.parent = el; el.children.push(x); }); } else if (c) { c.parent = el; el.children.push(c); } return c; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); },
    querySelector() { return makeEl('i'); },
    querySelectorAll(sel) { return (el._qsa && el._qsa[sel]) || []; },
    closest() { return null; },
    contains() { return false; },
    focus() {}, blur() {}, select() {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { if (this._listeners[t]) this._listeners[t] = this._listeners[t].filter(f => f !== fn); },
    dispatch(t, ev) { (this._listeners[t] || []).forEach(fn => fn(Object.assign({ type: t, target: el, preventDefault() {} }, ev))); }
  };
  return el;
}

const REG = {};   // selector -> element
const docEl = makeEl('html');
const body = makeEl('body');
const cssLink = makeEl('link'); cssLink.setAttribute('href', 'assets/style.css');
const input = makeEl('input');
const form = makeEl('form');
const results = makeEl('div');
const status = makeEl('p');
const empty = makeEl('p'); empty.hidden = true;
const filters = makeEl('div');
const clearBtn = makeEl('button');
const sgBox = makeEl('ul');
const chips = ['mode|', 'mode|exact', 'mode|combo', 'mode|fuzzy', 'tier|', 'tier|short', 'tier|mid', 'tier|long',
  'origin|', 'origin|classic', 'origin|modern', 'origin|world', 'sort|', 'sort|long', 'sort|id']
  .map(s => { const [f, v] = s.split('|'); const c = makeEl('button'); c.dataset.f = f; c.dataset.v = v; return c; });
filters._qsa = { '[data-f]': chips };

Object.assign(REG, {
  'link[rel=stylesheet]': cssLink, '[data-search-form]': form, '#q': input,
  '#results': results, '[data-status]': status, '[data-search-empty]': empty,
  '[data-sfilters]': filters, '[data-clear]': clearBtn, '[data-suggest]': sgBox
});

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
global.location = { pathname: '/search/', search: '', href: 'http://t/search/' };
let histCalls = 0, lastUrl = '';
global.history = {
  replaceState: (s, t, u) => { histCalls++; lastUrl = u; global.location.search = u.includes('?') ? u.slice(u.indexOf('?')) : ''; },
  pushState: (s, t, u) => { histCalls++; lastUrl = u; global.location.search = u.includes('?') ? u.slice(u.indexOf('?')) : ''; }
};

const lsStore = new Map();
global.localStorage = {
  getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
  setItem: (k, v) => lsStore.set(k, String(v)),
  removeItem: k => lsStore.delete(k)
};

// ── IntersectionObserver ──
// 「视口」用 inView 集合表示（块号）。observe() 时若该块已在视口内会异步补一次回调，
// 这一点必须还原：真实浏览器对新 observe 的元素会立刻投递一次初始状态，
// 结果集中途换代（渐进精确化重画列表）时正是靠它把新块重新点亮。
const observers = [];
const inView = new Set();
global.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; this.els = []; observers.push(this); }
  observe(el) {
    this.els.push(el);
    const b = Number(el.dataset.b);
    if (inView.has(b)) setTimeout(() => { if (this.els.includes(el)) this._fire(el, true); }, 0);
  }
  unobserve(el) { this.els = this.els.filter(x => x !== el); }
  disconnect() { this.els = []; observers.splice(observers.indexOf(this), 1); }
  _fire(el, isIntersecting) { this.cb([{ target: el, isIntersecting }], this); }
};
const curIO = () => observers[observers.length - 1];
const blockEl = b => { const io = curIO(); return io && io.els.find(e => Number(e.dataset.b) === b); };
const enterBlock = b => { inView.add(b); const el = blockEl(b); if (el) curIO()._fire(el, true); };
const leaveBlock = b => { inView.delete(b); const el = blockEl(b); if (el) curIO()._fire(el, false); };

Object.defineProperty(globalThis, 'navigator', { value: { connection: undefined }, configurable: true, writable: true });

// ── fetch：映射到磁盘上的构建产物 ──
let netCount = 0;
global.fetch = async (url) => {
  const rel = String(url).replace(/^https?:\/\/[^/]+\//, '');
  const file = path.join(OUT, rel);
  if (!fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  netCount++;
  const buf = fs.readFileSync(file);
  return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
};

// ── IndexedDB：内存版，接口对齐 assets/js/db.js 的用法 ──
const idbStores = { blobs: new Map(), meta: new Map() };
global.indexedDB = {
  open() {
    const req = {};
    setTimeout(() => {
      const db = {
        objectStoreNames: { contains: () => true },
        transaction(names) {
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

// ── Worker：把真实的 search-worker.js 跑在当前 realm（一个测试只需一个实例）──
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

/* ══════ 3. 启动壳并驱动 ══════ */
console.log('\n【阶段C 搜索运行时 端到端自测】');
console.log(`  数据版本 ${man.ver} · ${man.total} 条 · ${man.shards.length} 片 · 索引 ${man.index.tokens} token`);

const wc = await import('../assets/js/worker-client.js');
await import('../assets/js/bootstrap.js');     // 自动 mountSearch + boot

// 等索引就绪
let waited = 0;
while (!(wc.manifest() && observers.length === 0) && waited < 60) { await sleep(50); waited++; }
await sleep(400);

ok(wc.manifest() && wc.manifest().ver === man.ver, `manifest 就绪，版本 ${wc.manifest() && wc.manifest().ver}`);
ok(netCount > 0, `经 HashSearch 发起网络请求 ${netCount} 次（含 manifest + 索引）`);
ok(/共 \d+ 句/.test(status.textContent), `状态条已通报：「${status.textContent}」`);
ok(results.children.length > 0, `空查询默认列出全站：${results.children.length} 个虚拟块`);
ok(results.children.length === Math.ceil(man.total / 30), `虚拟块数 = ceil(${man.total}/30) = ${Math.ceil(man.total / 30)}`);

/* ── 查询：输入防抖 → Worker → 渲染 ── */
async function typeQuery(text, opts = {}) {
  input.value = text;
  input.dispatch('input');
  await sleep(260);                       // 越过 180ms 防抖
  let n = 0;
  while (n < 40 && !status.textContent) { await sleep(25); n++; }
  await sleep(120);
}

await typeQuery('明月');
const mingyue = Number((status.textContent.match(/共 (\d+) 句/) || [])[1]);
const bruteMY = ALL.filter(r => [r.t, r.x, r.o].some(v => v && v.includes('明月'))).length;
ok(mingyue >= bruteMY, `搜「明月」得 ${mingyue} 句（正文/白话/外文直击 ${bruteMY} 句，余为场景名等命中）`);
ok(lastUrl.includes('q=%E6%98%8E%E6%9C%88'), `URL 已回写查询：${lastUrl}`);

/* ── 虚拟滚动：进入视口才渲染 ── */
ok(results.children[0].innerHTML === '', '初始：第 0 块为空占位（尚未进入视口）');
ok(/min-height/.test(JSON.stringify(results.children[0].style)) || results.children[0].style.minHeight,
  `占位高度已撑住滚动条：${results.children[0].style.minHeight}`);

enterBlock(0);
await sleep(300);
const html0 = results.children[0].innerHTML;
ok(html0.length > 0, `第 0 块进入视口后已渲染（${html0.length} 字符）`);
ok(/class="q(-skel)?"/.test(html0), '渲染出词句卡或骨架卡');

// 分片尚未全部到位时应出骨架，并把缺片插队
const hadSkeleton = /q-skel/.test(html0);
console.log(`  · 首次渲染${hadSkeleton ? '含骨架（分片在路上，已插队）' : '已直接出真卡（分片命中缓存）'}`);

// 等后台预载 + 插队把分片补齐
let tries = 0;
while (wc.workerShardCount() < man.shards.length && tries < 200) { await sleep(60); tries++; }
ok(wc.workerShardCount() === man.shards.length, `后台预载完成：${wc.workerShardCount()}/${man.shards.length} 片已进 Worker`);

await sleep(400);
// 分片全到位后条数会从「粗筛上界」收敛到精确值（渐进精确化，架构 3.6）
const mingyueExact = Number((status.textContent.match(/共 (\d+) 句/) || [])[1]);
ok(mingyueExact <= mingyue && mingyueExact >= bruteMY,
  `渐进精确化：${mingyue} → ${mingyueExact} 句（不小于暴力口径 ${bruteMY}）`);
ok(!/待校验/.test(status.textContent), `全量到位后不再有待校验：「${status.textContent}」`);

enterBlock(0);
await sleep(300);
const html1 = results.children[0].innerHTML;
ok(html1.length > 0 && !/q-skel/.test(html1), '分片到位后骨架已被真卡替换');
ok(/<mark>明月<\/mark>/.test(html1), '命中词已 <mark> 高亮');
ok(/blockquote class="q-text"/.test(html1) && /btn-copy/.test(html1), '卡片结构完整（正文 + 复制按钮）');
ok(/data-gid="\d+"/.test(html1), '卡片带 gid，便于后续定位分片');

/* ── 虚拟滚动：离开视口回收 DOM ── */
const hBefore = results.children[0]._h;
leaveBlock(0);
ok(results.children[0].innerHTML === '', '离开视口后该块 DOM 已清空（虚拟滚动回收）');
ok(results.children[0].style.minHeight === hBefore + 'px', `清空前已量高并撑住：${results.children[0].style.minHeight}`);

/* ── 分面筛选：点「古典」 ── */
const classicChip = chips.find(c => c.dataset.f === 'origin' && c.dataset.v === 'classic');
filters._listeners.click.forEach(fn => fn({ target: { closest: () => classicChip }, preventDefault() {} }));
await sleep(300);
const classicN = Number((status.textContent.match(/共 (\d+) 句/) || [])[1]);
const bruteClassic = ALL.filter((r, i) => r.c === 'classic' && [r.t, r.x, r.o].some(v => v && v.includes('明月'))).length;
ok(classicN > 0 && classicN <= mingyueExact && classicN >= bruteClassic,
  `叠加「古典」筛选后 ${classicN} 句（≤ 未筛选的 ${mingyueExact}，暴力口径 ${bruteClassic}）`);
ok(lastUrl.includes('origin=classic'), `筛选状态进入 URL：${lastUrl}`);
ok(classicChip.classList.contains('on'), '选中的筛选按钮已高亮');

// 取消筛选
const anyChip = chips.find(c => c.dataset.f === 'origin' && c.dataset.v === '');
filters._listeners.click.forEach(fn => fn({ target: { closest: () => anyChip }, preventDefault() {} }));
await sleep(300);
ok(Number((status.textContent.match(/共 (\d+) 句/) || [])[1]) === mingyueExact,
  `取消筛选后条数复原：${mingyueExact} 句`);
ok(!lastUrl.includes('origin='), `取消筛选后 URL 已清参：${lastUrl}`);

/* ── 三种搜法 ── */
await typeQuery('春风 江南');
const comboN = Number((status.textContent.match(/共 (\d+) 句/) || [])[1]);
const bruteCombo = ALL.filter(r => {
  const s = [r.t, r.x, r.o].filter(Boolean).join(' ');
  return s.includes('春风') && s.includes('江南');
}).length;
ok(comboN >= bruteCombo && comboN > 0, `组合搜「春风 江南」得 ${comboN} 句（正文直击 ${bruteCombo}）`);

const fuzzyChip = chips.find(c => c.dataset.f === 'mode' && c.dataset.v === 'fuzzy');
input.value = 'mingyue';
filters._listeners.click.forEach(fn => fn({ target: { closest: () => fuzzyChip }, preventDefault() {} }));
await sleep(1200);       // 拼音索引按需下载 + 解码
const pyN = Number((status.textContent.match(/共 (\d+) 句/) || [])[1]);
ok(pyN > 0, `拼音模糊搜「mingyue」得 ${pyN} 句（拼音文件按需加载生效）`);
ok(lastUrl.includes('mode=fuzzy'), `搜法进入 URL：${lastUrl}`);

/* ── 联想词典 ── */
const sg = await import('../assets/js/suggest.js');
await sg.ensureSuggest();
const s1 = sg.prefixSearch('苏', 8);
const s2 = sg.prefixSearch('libai', 5);
ok(s1.length > 0 && s1.every(x => x.t.startsWith('苏')), `前缀联想「苏」→ ${s1.length} 条：${s1.slice(0, 3).map(x => x.t + '(' + x.ty + ')').join(' ')}`);
ok(s2.length > 0, `拼音联想「libai」→ ${s2.map(x => x.t + '→' + x.q).join(' ')}`);
ok(sg.history().length > 0, `本地搜索历史已记录：${sg.history().join(' / ')}`);

/* ── 缓存与校验：二次取分片应命中，不再发网络 ── */
const before = netCount;
await wc.pushShard(0);
ok(netCount === before, '已载分片重复请求被去重（零新增网络请求）');

console.log(`\n  网络请求合计 ${netCount} 次 · IndexedDB 落库 ${idbStores.blobs.size} 个数据文件`);
console.log(`  通过 ${pass} / 失败 ${fail}`);
if (fail) process.exit(1);
