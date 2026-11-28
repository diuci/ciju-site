/* 无 brotli 环境回退自测
 *
 * Compression Streams 规范只保证 gzip / deflate / deflate-raw，brotli 属各家自选。
 * Node 本地跑得通不代表用户浏览器跑得通 —— 这条路一旦断了就是整站白屏，
 * 所以单独把 DecompressionStream('brotli') 掐掉，验证全链路自动落到 .gz：
 * 能力探测 → 取 .gz 字节 → 按 hgz 校验 → Worker 用 gzip 解压 → 正常出结果。
 * 用法：node build/nobrotli.test.mjs（需先 node build/build.mjs）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import msgpack from 'msgpack-lite';

const OUT = 'www';
const DATA = path.join(OUT, 'data');
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('\n【无 brotli 环境 回退自测】');

/* ── 掐掉 brotli：任何 brotli 解压请求一律抛错，模拟不支持的浏览器 ── */
const RealDS = globalThis.DecompressionStream;
let brotliAttempts = 0;
globalThis.DecompressionStream = class {
  constructor(fmt) {
    if (fmt === 'brotli') { brotliAttempts++; throw new TypeError('Unsupported compression format: brotli'); }
    return new RealDS(fmt);
  }
};

/* ── 最小替身：fetch / IndexedDB / Worker ── */
const asked = [];
global.fetch = async (url) => {
  const rel = String(url).replace(/^https?:\/\/[^/]+\//, '');
  asked.push(rel);
  const file = path.join(OUT, rel);
  if (!fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  const b = fs.readFileSync(file);
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};

const stores = { blobs: new Map(), meta: new Map() };
global.indexedDB = {
  open() {
    const req = {};
    setTimeout(() => {
      req.result = {
        objectStoreNames: { contains: () => true },
        transaction() {
          const tx = { oncomplete: null, onerror: null };
          setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
          tx.objectStore = n => ({
            get(k) { const r = {}; setTimeout(() => r.onsuccess && (r.result = stores[n].get(k), r.onsuccess()), 0); return r; },
            put(v, k) { stores[n].set(k, v); return {}; },
            clear() { stores[n].clear(); return {}; }
          });
          return tx;
        }
      };
      if (req.onupgradeneeded) req.onupgradeneeded();
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
};
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
Object.defineProperty(globalThis, 'navigator', { value: { connection: undefined }, configurable: true, writable: true });

globalThis.msgpack = msgpack;
globalThis.importScripts = () => {};
let workerSelf = null;
global.Worker = class {
  constructor(url) {
    this.onmessage = null;
    const self0 = { postMessage: m => { if (this.onmessage) this.onmessage({ data: m }); } };
    globalThis.self = self0;
    vm.runInThisContext(fs.readFileSync('assets/js/search-worker.js', 'utf8'), { filename: String(url) });
    workerSelf = self0;
  }
  postMessage(m) { Promise.resolve().then(() => workerSelf.onmessage({ data: m })).catch(e => console.error(e)); }
};

/* ── 跑真实模块 ── */
const hs = await import('../assets/js/hashsearch.js');
ok(hs.pickCompress() === 'gz', `能力探测落到 gzip（brotli 被拒 ${brotliAttempts} 次）`);

const wc = await import('../assets/js/worker-client.js');
let ready = false, res = null;
wc.on('ready', m => { if (m.what === 'idx') ready = true; });
wc.on('res', m => { res = m; });
wc.on('err', m => { console.log('    · worker 报错：' + m.msg); });

const man = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
await wc.initSearch('http://t/');
await wc.ensureIndex();              // 索引按需加载（与生产一致）
for (let i = 0; i < 100 && !ready; i++) await sleep(50);
ok(ready, '索引在无 brotli 环境下载入成功');

const gzAsked = asked.filter(u => u.endsWith('.gz')).length;
const brAsked = asked.filter(u => u.endsWith('.br')).length;
ok(gzAsked > 0 && brAsked === 0, `只请求了 .gz（gz ${gzAsked} 个 / br ${brAsked} 个），未浪费带宽试探 .br`);

await wc.pushShard(0);
for (let i = 0; i < 60 && !wc.isShardInWorker(0); i++) await sleep(50);
ok(wc.isShardInWorker(0), '分片以 gzip 解压后进入 Worker');

wc.query({ q: '明月', mode: 'auto' });
for (let i = 0; i < 60 && !res; i++) await sleep(50);
ok(res && res.gids && res.gids.length > 0, `无 brotli 环境搜索可用：「明月」命中 ${res ? res.gids.length : 0} 条`);

// 只载了第 0 片，所以取记录也只能挑落在第 0 片里的 gid（其余会以 need 形式回报缺片）
const inShard0 = Array.from(res.gids).filter(g => wc.shardOf(g) === 0).slice(0, 3);
const it = await wc.fetchItems(inShard0.length ? inShard0 : [0]);
const first = (it.items || []).find(Boolean);
ok(!!(first && first.r && first.r.t), `记录可正常解码：「${first ? String(first.r.t).slice(0, 16) : ''}…」`);
ok(man.shards.every(s => s.hgz), 'manifest 为每个分片都备了 gz 校验值');

globalThis.DecompressionStream = RealDS;
console.log(`\n  通过 ${pass} / 失败 ${fail}`);
process.exit(fail ? 1 : 0);
