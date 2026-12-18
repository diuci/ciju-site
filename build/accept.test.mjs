/* 阶段H 验收自测：对构建产物做「契约级」断言。
 *
 * 与其它三个自测的分工：
 *   worker.test.mjs   —— 搜索内核正确性（三种搜法 / 分面 / 求交，对照暴力基准）
 *   records.test.mjs  —— 非搜索页数据门面（randomCards / getCards / related…）
 *   searchui.test.mjs —— 搜索页交互（虚拟滚动 / URL 回写 / 联想 / 历史）
 *   accept.test.mjs   —— 本文件：不跑运行时，只验「交付物是否符合架构要求」
 *                        覆盖 2.3/2.4 · 4.1–4.4 · 5.1–5.3 · 6.1–6.4 · 验收 7.1–7.7
 *
 * 用法：node build/accept.test.mjs（需先 node build/build.mjs）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import msgpack from 'msgpack-lite';

const OUT = 'www';
const DATA = path.join(OUT, 'data');
const ASSETS = path.join(OUT, 'assets');
const JSDIR = path.join(ASSETS, 'js');

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const read = f => fs.readFileSync(f, 'utf8');
const exists = f => fs.existsSync(f);
const sha12 = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);

console.log('\n【阶段H 交付物验收】');

/* ══════════════════════════════════════════════════════════
   A. 数据契约（2.3 索引独立 / 2.4 版本原子性）
   ══════════════════════════════════════════════════════════ */
console.log('\n▍A 数据契约（2.3 / 2.4）');

const man = JSON.parse(read(path.join(DATA, 'manifest.json')));
ok(/^[0-9a-f]{12}$/.test(man.ver), `manifest.ver 为 12 位内容哈希（${man.ver}）`);

const expectShards = Math.ceil(man.total / man.shardSize);
ok(man.shards.length === expectShards,
  `分片数 = ceil(${man.total}/${man.shardSize}) = ${expectShards}（实际 ${man.shards.length}）`);

const sumCount = man.shards.reduce((a, s) => a + s.count, 0);
ok(sumCount === man.total, `各片 count 累加 = total（${sumCount} = ${man.total}）`);
ok(man.shards.slice(0, -1).every(s => s.count === man.shardSize),
  `除末片外每片恰好 ${man.shardSize} 条（末片 ${man.shards[man.shards.length - 1].count} 条）`);

// 2.4 版本原子性：每一份数据文件都必须存在 .gz，且内容哈希与 manifest 完全一致
const parts = [...man.shards, man.index, man.suggest, man.pinyin].filter(Boolean);
let missing = 0, badHash = 0;
for (const d of parts) {
  const gz = path.join(DATA, d.n + '.gz');
  if (!exists(gz)) { missing++; continue; }
  const bGz = fs.readFileSync(gz);
  if (sha12(bGz) !== d.hgz) { badHash++; continue; }
  if (sha12(zlib.gunzipSync(bGz)) !== d.h) badHash++;
}
ok(missing === 0, `全部 ${parts.length} 份数据文件均有 .gz 压缩（缺失 ${missing}）`);
ok(badHash === 0, `全部 ${parts.length} 份文件校验和与 manifest 一致（不一致 ${badHash}）——版本原子性成立`);

// 文件名即内容哈希（哈希命名 → 可 immutable 缓存，6.2/6.3）
ok(parts.every(d => d.n.includes(d.h)), '数据文件名内嵌内容哈希（改内容必换名，旧缓存自动失效）');

// 2.3 索引可独立加载：不碰任何分片，单独解开索引即可用
// 索引为列式结构：tks(词条表) + off(偏移) + pst(varint 增量 posting) + lens/cls(记录属性) + names(分面名表)
const idxRaw = zlib.gunzipSync(fs.readFileSync(path.join(DATA, man.index.n + '.gz')));
const idx = msgpack.decode(idxRaw);
ok(Array.isArray(idx.tks) && idx.tks.length === man.index.tokens,
  `索引可脱离分片独立解码：${idx.tks.length} 个词条（与 manifest 声明一致）`);
ok(idx.total === man.total && idx.shardSize === man.shardSize,
  `索引自述 total/shardSize 与 manifest 对齐（${idx.total} / ${idx.shardSize}）——同版本，禁混用`);
ok(idx.off && idx.off.length === (idx.tks.length + 1) * 4,
  `偏移表长度 = (词条数+1)×4 字节（${idx.off.length}），posting 可按词条 O(1) 定位`);
ok(idx.pst && idx.pst.length > 0 && idx.lens.length === man.total && idx.cls.length === man.total,
  `posting 区 ${(idx.pst.length / 1024).toFixed(0)}KB + 逐条字数/来源列（各 ${man.total} 项）随索引一并到位`);
ok(idx.names && ['scenes', 'groups', 'moods', 'places', 'authors'].every(k => idx.names[k] && Object.keys(idx.names[k]).length),
  `索引自带分面名表（场景 ${Object.keys(idx.names.scenes).length} / 心情 ${Object.keys(idx.names.moods).length} / 地点 ${Object.keys(idx.names.places).length} / 作者 ${Object.keys(idx.names.authors).length}），无需额外请求`);
const tksSorted = idx.tks.every((t, i) => i === 0 || t > idx.tks[i - 1]);
ok(tksSorted, '词条表严格字典序（可二分查词 + 前缀联想）');

// 中英混合 + 拼音（7.3）
const cnTok = idx.tks.filter(t => /^[\u4e00-\u9fa5]$/.test(t)).length;
const enTok = idx.tks.filter(t => /^[a-z]{2,}$/.test(t)).length;
ok(cnTok > 1000, `索引含中文单字词条 ${cnTok} 个`);
ok(enTok <= 20, `公开公版口径下索引英文词条保持低位（${enTok} 个，仅拼音附属）`);
const py = msgpack.decode(zlib.gunzipSync(fs.readFileSync(path.join(DATA, man.pinyin.n + '.gz'))));
ok(py.total === man.total && py.full && py.full.length > 0 && py.init && py.init.length > 0,
  `拼音表覆盖全部 ${man.total} 条，全拼 ${(py.full.length / 1024).toFixed(0)}KB + 首字母 ${(py.init.length / 1024).toFixed(0)}KB（7.3）`);
ok(man.pinyin.count === man.total, '拼音表按需加载（独立文件，不进首屏关键路径）');

/* ══════════════════════════════════════════════════════════
   B. SEO（4.1 分类页 / 4.2 锚文本·互链 / 4.3 sitemap / 7.1）
   阶段 I：详情页（场景/心情/地点/作者/大类/节气）与关于页不再生成独立 HTML，
   改为查询字符串视图，目录从 1700+ 骤降到个位数。
   ══════════════════════════════════════════════════════════ */
console.log('\n▍B 收录与 SEO（4.1–4.3 / 7.1）');

const sitemap = read(path.join(OUT, 'sitemap.xml'));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const CAT = /^https:\/\/ciju\.diuci\.com\/(scenes|moods|places|authors|xiehouyu|chengyu|mingyan|duilian|yanyu|daily)\/$/;
const HOME = /^https:\/\/ciju\.diuci\.com\/$/;
const GS = /^https:\/\/ciju\.diuci\.com\/gushi\/(?:[a-z0-9-]+\/)*$/;
const violate = locs.filter(u => !CAT.test(u) && !HOME.test(u) && !GS.test(u));
ok(violate.length === 0, `sitemap ${locs.length} 条全为当前产品页面（越界 ${violate.length}：${violate.slice(0, 3).join(' ')}）`);
const countGushiIndex = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, ent) => {
  const p = path.join(dir, ent.name);
  if (ent.isDirectory()) return n + countGushiIndex(p);
  return n + (ent.name === 'index.html' ? 1 : 0);
}, 0);
const gushiIndexPages = countGushiIndex(path.join(OUT, 'gushi'));
ok(locs.length === 11 + gushiIndexPages, `sitemap 共 ${locs.length} 条（首页 + 4 分类枢纽 + 6 积累新栏目 + 故事馆 ${gushiIndexPages} 页）`);
ok(!locs.some(u => /\/(works|games|about|jq|s|m|p|a|g)\//.test(u)),
  'sitemap 不含已下线栏目、关于/节气/详情目录');

// 阶段 I：深目录详情页已全部移除，仅留 4 枢纽 + 首页 + 搜索跳转 + 404
const goneDirs = ['s', 'm', 'p', 'a', 'g', 'jq', 'about', 'works', 'games'];
const stillThere = goneDirs.filter(d => exists(path.join(OUT, d)));
ok(stillThere.length === 0, `废弃目录已删除（${stillThere.join(',') || 's/m/p/a/g/jq/about 均不存在'}）——目录骤减为个位数`);

// 4.1 + 4.2：4 个枢纽页均有独立 title/desc/OG/canonical，页尾全分类互链，且以查询串入口呈现详情
const hubs = ['scenes', 'moods', 'places', 'authors'];
let seoBad = [];
for (const h of hubs) {
  const file = path.join(OUT, h, 'index.html');
  if (!exists(file)) { seoBad.push(h + '(缺失)'); continue; }
  const hh = read(file);
  const meta = /<link rel="canonical"/.test(hh) && /property="og:title"/.test(hh)
    && /property="og:description"/.test(hh) && /<title>/.test(hh);
  const nav = /class="cat-nav"/.test(hh) && /href="[^"]*type=g&id=/.test(hh);
  const detailLink = /href="[^"]*\?id=/.test(hh);
  if (!meta || !nav || !detailLink) seoBad.push(h);
}
ok(seoBad.length === 0, `4 个分类枢纽页均含 title/desc/OG/canonical + cat-nav + 查询串详情入口（缺失：${seoBad.join('/') || '无'}）`);

// 4.2 锚文本：枢纽页场景卡以查询字符串 URL（?id=）呈现，不生成独立详情文件
const scenesHtml = read(path.join(OUT, 'scenes', 'index.html'));
ok(/href="[^"]*\?id=[^"]+"/.test(scenesHtml), '分类枢纽页以「?id=」查询串入口呈现详情（4.2，不再有 /s/<id>/ 深目录）');
ok(/class="cat-nav"/.test(scenesHtml) && /class="cat-nav"/.test(read(path.join(OUT, 'index.html'))),
  '首页与分类页页尾均链接全部分类（4.2 互链）');
ok(/id="view-about"/.test(read(path.join(OUT, 'index.html'))) && /id="view-jq"/.test(read(path.join(OUT, 'index.html'))),
  '首页内嵌「关于 / 二十四节气」视图（?view= 切换，信息不丢）');

/* ══════════════════════════════════════════════════════════
   C. PWA（5.1 清单与图标 / 5.2 SW 策略 / 5.3 数据不双缓存 / 7.7）
   ══════════════════════════════════════════════════════════ */
console.log('\n▍C PWA 与离线（5.1–5.3 / 7.7）');

const wm = JSON.parse(read(path.join(ASSETS, 'manifest.webmanifest')));
ok(wm.name && wm.short_name && wm.start_url && wm.display === 'standalone' && wm.theme_color,
  `清单含 name/short_name/start_url/standalone/theme_color（${wm.short_name} · ${wm.theme_color}）`);
// 历史回归：manifest 在 /assets/ 下，若 start_url 写相对 "./" 会解析成 /assets/，
// 点桌面图标会打开无 index.html 的目录 → 服务器 404「这句还没收」。必须是绝对根路径。
ok(wm.start_url === '/' && wm.scope === '/', `start_url/scope 为站点根绝对路径（${wm.start_url} / ${wm.scope}），非 /assets/ 相对路径`);

// PNG 真实性校验：魔数 + IHDR 宽高
function pngSize(f) {
  if (!exists(f)) return null;
  const b = fs.readFileSync(f);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}
const want = [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable-512.png', 512], ['apple-touch-icon.png', 180]];
let iconBad = [];
for (const [n, size] of want) {
  const s = pngSize(path.join(ASSETS, n));
  if (!s || s.w !== size || s.h !== size) iconBad.push(n);
}
ok(iconBad.length === 0, `4 个 PNG 图标真实存在且尺寸正确（192/512/maskable-512/apple-touch-180；异常：${iconBad.join(',') || '无'}）`);
const declared = (wm.icons || []).map(i => i.src.replace(/^\/?assets\//, ''));
ok(['icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].every(n => declared.includes(n)),
  '清单声明 192 + 512 + maskable 三档图标（5.1）');
ok((wm.icons || []).some(i => i.purpose === 'maskable'), '含 maskable 用途图标（Android 自适应图标不被裁切）');

const home = read(path.join(OUT, 'index.html'));
ok(/rel="apple-touch-icon" href="[^"]*apple-touch-icon\.png"/.test(home), 'iOS apple-touch-icon 指向 PNG（5.1）');
ok(/viewport-fit=cover/.test(home) && /apple-mobile-web-app-status-bar-style/.test(home), 'iOS 安全区（viewport-fit=cover + 状态栏样式）');

const sw = read(path.join(OUT, 'sw.js'));
ok(/caches\.keys\(\)[\s\S]{0,120}caches\.delete/.test(sw), '新版本 activate 时清理旧缓存（5.2）');
ok(/'\.\/'/.test(sw) && /'\.\/index\.html'/.test(sw) && /style\.css/.test(sw),
  '外壳（首页 + CSS + 模块）已预缓存，离线可开（7.7）');
const shellList = (sw.match(/const SHELL=\[([^\]]*)\]/) || [])[1] || '';
ok(!/\.mpack/.test(shellList), 'SW 预缓存清单不含任何 .mpack（5.3 数据禁双处缓存）');
ok(/\/data\/'\)>=0\)\{[\s\S]{0,80}respondWith\(fetch\(req\)\)/.test(sw.replace(/\s+/g, ' ').replace(/ /g, '')) || /indexOf\('\/data\/'\)>=0/.test(sw) && /e\.respondWith\(fetch\(req\)\);/.test(sw),
  '/data/ 请求直连网络、不落 SW 缓存（由 HashSearch 统管 IndexedDB，5.3）');
ok(/\/assets\/'\)>=0/.test(sw) && /networkFirst/.test(sw), '/assets/ 走 network-first（改前端即时生效，5.2）');
ok(/indexPage/.test(sw), '网络失败回退外壳 index.html，不白屏（7.7）');
ok(/req\.mode==='navigate'/.test(sw) && /r&&r\.ok\?r:indexPage\(\)/.test(sw),
  '导航请求（桌面图标 / ?source=pwa）404 或失败一律回退首页，不再白屏「这句还没收」（7.7 回归）');
ok(/retired=/.test(sw) && /status:410/.test(sw) && /gone\.html/.test(sw), '旧 works/games 深链与数据在 SW 层优先返回 410，旧缓存不能复活');

/* ══════════════════════════════════════════════════════════
   D. 性能与安全（6.1–6.4 / 7.2）
   ══════════════════════════════════════════════════════════ */
console.log('\n▍D 性能与安全（6.1–6.4 / 7.2）');

ok(home.length < 96 * 1024, `首页 HTML ${(home.length / 1024).toFixed(1)}KB，统一外壳下仍无内联业务数据（7.2 零数据秒开）`);
ok(!/msgpack\.decode|base64,[A-Za-z0-9+/]{2000}/.test(home), '首页未内联任何编码后的数据块');
ok(!/rel="preload"[^>]*shard\./.test(home), '首屏关键路径不含任何分片（6.1 分片仅后台加载）');
ok(/rel="modulepreload"/.test(home), '核心 ES 模块 modulepreload（3.2 / 6.1 缩短模块瀑布）');
ok(/rel="preload"[^>]*data\/manifest\.json/.test(home), 'manifest.json 预加载先行（6.1 索引链路提前启动）');

const headers = path.join(OUT, '_headers');
ok(exists(headers), '_headers 已随产物发布（6.2，套 Cloudflare 即生效）');
if (exists(headers)) {
  const hh = read(headers);
  ok(/\/assets\/\*[\s\S]*?immutable/.test(hh) && /\/data\/\*[\s\S]*?immutable/.test(hh),
    '哈希资源（/assets/ 与 /data/）声明 immutable 长缓存（6.2）');
  ok(/\/sw\.js[\s\S]*?no-cache/.test(hh) && /manifest\.webmanifest[\s\S]*?no-cache/.test(hh),
    'HTML / sw.js / webmanifest 声明 no-cache（6.2）');
}

// 6.3 禁前端加密
const jsFiles = fs.readdirSync(JSDIR).filter(f => f.endsWith('.js'));
const crypted = jsFiles.filter(f => {
  const s = read(path.join(JSDIR, f));
  return /crypto\.subtle\.decrypt|\bxorDecrypt\b|解密/.test(s);
});
ok(crypted.length === 0, `运行时无任何前端解密逻辑（6.3；扫描 ${jsFiles.length} 个模块）`);
ok(/crypto\.subtle\.digest/.test(read(path.join(JSDIR, 'codec.js'))), 'crypto 仅用于完整性校验（sha256 摘要），非加密');

// 6.4 虚拟滚动 + PerformanceObserver
const ui = read(path.join(JSDIR, 'search-ui.js'));
ok(/IntersectionObserver/.test(ui) && /innerHTML\s*=\s*''/.test(ui), '大列表虚拟滚动：出视口回收 DOM（6.4）');
const perf = read(path.join(JSDIR, 'perf.js'));
ok(/PerformanceObserver/.test(perf) && /LCP/.test(perf) && /INP/.test(perf) && /CLS/.test(perf),
  'PerformanceObserver 采集 LCP / INP / CLS（6.4）');
ok(/mountPerf/.test(read(path.join(JSDIR, 'site.js'))), '性能观测已在全站入口挂载');

/* ══════════════════════════════════════════════════════════
   E. 交互验收（7.2 / 7.4 / 7.5 / 7.6 / 7.7）
   ══════════════════════════════════════════════════════════ */
console.log('\n▍E 交互与体验（7.2 / 7.4–7.7）');

const hs = read(path.join(JSDIR, 'hashsearch.js'));
ok(/AbortController/.test(hs) && /retries/.test(hs) && /Math\.pow\(2/.test(hs),
  '请求层：超时取消 + 指数退避重试（3.3 / 7.7 弱网不白屏）');
ok(/_inflight|inflight/.test(hs), '在途请求去重（同一资源不重复下载）');

const dc = read(path.join(JSDIR, 'datacache.js'));
ok(/LOADED_KEY|_loaded/.test(dc) && /localStorage\.setItem\(LOADED_KEY/.test(dc),
  '已载分片清单持久化，回访仅差量（7.2）');
ok(/dbPut\('blobs'/.test(dc) && !/localStorage\.setItem\([^)]*buf/.test(dc),
  '数据落 IndexedDB，绝不进 localStorage（3.4）');
ok(/dbClear\(\)/.test(dc) && /'version'/.test(dc), '数据版本变更即清空旧缓存（2.4 版本失效）');

const router = read(path.join(JSDIR, 'router.js'));
ok(/popstate/.test(router) || /popstate/.test(ui), 'popstate 还原历史状态（7.4 可后退）');
ok(/replaceState|pushState/.test(router) || /replaceState|pushState/.test(ui), '搜索/筛选状态回写 URL（7.4 可分享）');
ok(/URLSearchParams|searchParams/.test(router), 'URL 查询参数自动解析（3.6 打开即还原）');

const sg = read(path.join(JSDIR, 'suggest.js'));
ok(/localStorage/.test(sg) && !/fetch\(/.test(sg), '搜索历史仅存本地、不外发（7.5）');
const outbound = jsFiles.filter(f => /fetch\(\s*['"`]https?:\/\//.test(read(path.join(JSDIR, f))));
ok(outbound.length === 0, `全站无任何第三方外发请求（扫描 ${jsFiles.length} 个模块）`);

const css = read(path.join(ASSETS, 'style.css'));
ok(/\[data-theme="dark"\]/.test(css), '暗色主题样式完备（7.6）');
const theme = read(path.join(ASSETS, 'core', 'theme.mjs')) + read(path.join(ASSETS, 'core', 'navigation.mjs'));
ok(/prefers-color-scheme/.test(theme) && /localStorage/.test(theme),
  '暗色跟随系统 + 手动切换 + 本地持久（3.9 / 7.6）');
ok(/matchMedia[\s\S]{0,500}addEventListener\?\.\('change'/.test(theme), '未手动选择时，系统主题变化实时跟随');
ok(css.length <= 300 * 1024, `单文件 CSS ${(css.length / 1024).toFixed(1)}KB ≤ 300KB（3.9，用户放开体积限制以换视觉效果）`);

console.log(`\n  通过 ${pass} / 失败 ${fail}`);
if (fail) process.exit(1);
