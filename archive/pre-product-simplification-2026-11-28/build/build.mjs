import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { loadAll } from './load.mjs';
import { geoClientJSON } from './gazetteer.mjs';
import { tagPieces } from './geotag.mjs';
import { SITE } from './site.config.mjs';
import { yearCalendar, fallbackTerms } from './lunar.mjs';
import { homePage } from './pages.mjs';
import { scenesIndexPage, moodsIndexPage, authorsIndexPage, placesIndexPage, searchPage, worksIndexPage, gamesIndexPage } from './pages2.mjs';
import { setCatGroups } from './templates.mjs';
import { JQ } from './_jq_data.mjs';
import { SHARD_SIZE, REC_FIELDS } from './dataplan.mjs';
import { buildShards } from './shard.mjs';
import { buildIndex } from './index.mjs';
import { buildSuggest } from './suggest.mjs';
import { buildPinyin } from './pinyinidx.mjs';
import { buildToday } from './today.mjs';
import { buildWorks } from './works.mjs';
import { buildGames } from './games.mjs';
import { buildPuzz } from './puzz.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, process.env.BUILD_OUT || 'www');

const written = new Set();
let skipped = 0, wrote = 0;
function write(rel, content) {
  const file = path.join(OUT, rel);
  written.add(path.resolve(file));
  // 增量写入：目标已存在且内容一致则跳过（大幅减少小文件 IO）
  const isBuf = Buffer.isBuffer(content);
  try {
    if (isBuf) {
      const cur = fs.readFileSync(file);
      if (cur.length === content.length && cur.equals(content)) { skipped++; return file; }
    } else {
      if (fs.readFileSync(file, 'utf8') === content) { skipped++; return file; }
    }
  } catch {}
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, isBuf ? undefined : 'utf8');
  wrote++;
  return file;
}

// JSON 预压缩写出：仅 .gz（前端 fetchJSON 只取 .gz；浏览器 DecompressionStream 不支持 brotli，明文兜底已移除）
function writeJSON(rel, obj) {
  const s = JSON.stringify(obj);
  write(rel + '.gz', zlib.gzipSync(Buffer.from(s), { level: 6 }));
}

// 清掉上一次构建残留、这次不再生成的页面（场景 id 改名时会用到）
function pruneStale(dir) {
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      removed += pruneStale(full);
      try { if (!fs.readdirSync(full).length) { fs.rmdirSync(full); } } catch {}
    } else if (!written.has(path.resolve(full))) {
      try { fs.unlinkSync(full); removed++; } catch {}
    }
  }
  return removed;
}
function writePage(dir, html) { write(dir ? `${dir}/index.html` : 'index.html', html); }

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

const t0 = Date.now();
const D = await loadAll();

// 站点简介动态化：把全站数据写进 SITE.desc（随数据变化自动更新，用于首页简介/meta/JSON-LD）
(function buildDesc() {
  const P = D.pieces;
  let c = 0, mo = 0, wo = 0;
  P.forEach(p => { if (p.origin === 'classic') c++; else if (p.origin === 'modern') mo++; else wo++; });
  SITE.desc = `按此刻的处境找词句。登顶、放榜、送别、深夜加班……${D.scenes.length} 个具体场景、${D.moods.length} 种心情、${D.places.length} 处地点，收录 ${P.length} 条可复制的词句（古典 ${c} · 近现代 ${mo} · 外国 ${wo}），出自 ${D.authors.length} 位古今中外作者，覆盖 24 节气。每一句都标好出处、怎么用、长度与白话译文，支持语音朗读、一键复制，点一下就带走。`;
})();

// 构建前校验：错位 id / 空场景 / 重复正文 一律告警，避免脏数据静默上线
(function validate() {
  const sc = new Set(D.scenes.map(s => s.id));
  const mo = new Set(D.moods.map(s => s.id));
  const pls = new Set(D.places.map(s => s.id));
  const norm = s => String(s || '').replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');
  const seen = new Set();
  let badS = 0, badM = 0, badP = 0, emptyS = 0, dup = 0;
  for (const p of D.pieces) {
    (p.s || []).forEach(x => { if (!sc.has(x)) { badS++; console.warn('  ⚠ 未知场景id:', x, '|', (p.t || '').slice(0, 14)); } });
    (p.m || []).forEach(x => { if (!mo.has(x)) { badM++; console.warn('  ⚠ 未知心情id:', x, '|', (p.t || '').slice(0, 14)); } });
    (p.pl || []).forEach(x => { if (!pls.has(x)) { badP++; console.warn('  ⚠ 未知地点id:', x, '|', (p.t || '').slice(0, 14)); } });
    if (!p.s || !p.s.length) emptyS++;
    const k = norm(p.t); if (k) { if (seen.has(k)) dup++; else seen.add(k); }
  }
  if (emptyS) console.warn('  ⚠ 空场景id 条目:', emptyS);
  if (dup) console.warn('  ⚠ 重复正文 条数:', dup);
  if (!badS && !badM && !badP && !emptyS && !dup) console.log('  校验通过：无错位 id / 空场景 / 重复正文');
})();

// 地名自动标注：扫「出处/题目」得题咏地(gw)，扫「正文」得描写地(gd)
const geoStat = tagPieces(D.pieces);
console.log(geoStat.report());
if (D.mergedDups) console.log(`  重复正文已合并 ${D.mergedDups} 组（标签并入先收录条目）`);

// gid = 词条在新分片运行时里的整数下标（= 在 D.pieces 中的位置，shard.mjs 按同一顺序切片）。
// 必须在「写页面之前」赋值：卡片模板要把它烘焙成 data-gid，相关推荐/复制/朗读全靠它定位。
// 注意：不能用 load.mjs 的 _i（增补数据是 400000+i，不等于位置下标）。
D.pieces.forEach((p, idx) => { p.gid = idx; });
// 地名表挂到 D 上：索引/词典的关键词拼装要用它（dataplan.buildKeywords 读 D.geo）
const geoJson = geoClientJSON();
D.geo = geoJson;

fs.mkdirSync(OUT, { recursive: true });

// 全站页尾的「全部分类」互链需要大类名单，先灌进模板层，之后每一页自动带上（架构 4.2）
setCatGroups(D);

// 阶段 I：目录瘦身。只保留「首页 + 4 个分类枢纽页(scenes/moods/places/authors) + 搜索 + 404」为独立 HTML；
// 全部详情页（场景/心情/地点/作者/大类/节气）与「关于/二十四节气」改为查询字符串视图，前端从数据渲染，不再生成深目录。
let n = 0;
writePage('', homePage(D)); n++;
writePage('scenes', scenesIndexPage(D)); n++;
writePage('moods', moodsIndexPage(D)); n++;
writePage('places', placesIndexPage(D)); n++;
writePage('authors', authorsIndexPage(D)); n++;
writePage('works', worksIndexPage(D)); n++;
writePage('games', gamesIndexPage(D)); n++;
writePage('search', searchPage(D)); n++;
// 404 页（静态模板，仅依赖 SITE）：提前写出，使其纳入下方 SW 版本哈希（pageBuf）
write('404.html', `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>没找着 — ${SITE.name}</title>
<meta name="robots" content="noindex">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='18' fill='%23a8322d'/%3E%3Ctext x='50' y='72' font-size='64' text-anchor='middle' fill='%23faf7f0' font-family='serif'%3E%E8%AF%8D%3C/text%3E%3C/svg%3E">
<link rel="stylesheet" href="assets/style.css">
</head>
<body class="page-home">
<header class="site-head"><div class="wrap head-inner"><a class="brand" href="./"><span class="brand-mark">词</span><span class="brand-text"><b>${SITE.name}</b><i>${SITE.tagline}</i></span></a></div></header>
<main id="main"><section class="hero" style="border-bottom:0"><div class="wrap">
<h1>这句，还没收</h1>
<p class="hero-sub">你要找的那一句，本站暂时没有。<br>不如换个处境翻翻，或者去全站里慢慢找。</p>
<div class="hero-hot">
<a href="./">回到首页</a><a href="scenes/">全部场景</a><a href="moods/">按心情找</a><a href="places/">按地点找</a><a href="authors/">按作者找</a><a href="search/">站内搜索</a><a href="?view=about">关于</a><a href="?view=jq">二十四节气</a>
</div>
</div></section></main>
<footer class="site-foot"><div class="wrap"><div class="copy">© ${SITE.year} ${SITE.name}</div></div></footer>
</body>
</html>`);


// 静态资源
copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
// 把 assets 下所有文件都标记为已写入，避免 pruneStale 误删
// （vendor / models 为已移除的语音资源，不再保护，允许被清理）
// ⚠️ 必须遍历「源 assets」标记对应 OUT 路径——若遍历 OUT，源里已删除的历史残留（如 game-pair.js）
//    也会被标记为已写入，pruneStale 将永不清理。
(function markAssets(srcDir, outDir) {
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (e.name === 'vendor' || e.name === 'models') continue;
      markAssets(path.join(srcDir, e.name), path.join(outDir, e.name));
    } else written.add(path.resolve(path.join(outDir, e.name)));
  }
})(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));

// ── 新阶段：分片 + 独立索引 + 建议词典 + manifest（架构 2.1 / 2.3 / 2.4）──
// 导出 geo.json（「附近的诗句」用）与 meta.json（场景/地点/作者名映射，供卡片渲染/今日提示词/相关推荐）。
writeJSON('data/geo.json', geoJson);
// 阶段 I：meta.json 扩展为带描述的富结构（详情页改为查询字符串渲染，前端需 name/desc 自行拼 hero）。
// scenes: id → {name,desc,g}；moods/places: id → {name,desc}；authors: slug → {name,d}；
// groups: id → {name,tag}；jq: 数组（节气文化数据，详情页与首页 jq 视图复用）。
const metaJson = {
  scenes: Object.fromEntries(D.scenes.map(s => [s.id, { name: s.name, desc: s.desc || '', g: s.g }])),
  moods: Object.fromEntries(D.moods.map(m => [m.id, { name: m.name, desc: m.desc || '' }])),
  places: Object.fromEntries(D.places.map(p => [p.id, { name: p.name, desc: p.desc || '' }])),
  // authors: slug → 名；aslug: 名 → slug（相关推荐要用 slug 打 #a 分面，而记录里存的是名）
  authors: Object.fromEntries((D.authors || []).map(a => [a.slug, { name: a.name, d: a.d || '', folk: !!a.folk, era: a.era || '' }])),
  // authorInfo: 作者名 → 档案（朝代/生卒年/字号/籍贯/简介/别名，来自 xlsx「作者信息」sheet，阶段 D）
  authorInfo: Object.fromEntries(D.authorInfo),
  groups: Object.fromEntries((D.groups || []).map(g => [g.id, { name: g.name, tag: g.tag || '' }])),
  jq: JQ.map(j => ({ id: j.id, name: j.name, date: j.date, desc: j.desc, time: j.time, folk: j.folk, proverb: j.proverb, food: j.food, scene: j.scene || j.id })),
  aslug: Object.fromEntries((D.authors || []).map(a => [a.name, a.slug]))
};
writeJSON('data/meta.json', metaJson);
const sh = buildShards(D, { write });
const ix = buildIndex(D, { write });
const su = buildSuggest(D, { write });
const py = buildPinyin(D, { write });
// 作品原文字典（「原文」功能）：独立小 JSON（fetchJSON 通道），不计入 DATA_VER
//（它是展示/召回增强数据，与「分片+索引+词典+拼音」的原子版本解耦；内容哈希由自身文件名无关、由版本字段单独管理）
const ws = buildWorks(D, { write });
console.log(`  作品原文 ${ws.count} 篇 · 覆盖 ${ws.covered} 条拆句（全文 gz ${(ws.gz / 1024).toFixed(1)}KB · 目录 gz ${(ws.metaGz / 1024).toFixed(1)}KB · 作者 ${ws.byAuthor} 位）`);
const gm = buildGames(D, { write });
console.log(`  游戏题库：填空 ${gm.fill} · 飞花 ${gm.feihua} 字 · 拼句 ${gm.rebuild} · 连词 ${gm.lianju} · 猜场景 ${gm.scene}（gz ${(gm.gz / 1024).toFixed(1)}KB）`);
const pz = buildPuzz(D, { write });
console.log(`  诗谜题库：5 字 ${pz.n5} · 7 字 ${pz.n7} · 共 ${pz.count} 句（gz ${(pz.gz / 1024).toFixed(1)}KB）`);
// 版本原子性（2.4）：ver 由「全部分片 + 索引 + 词典 + 拼音」的内容哈希共同锁定，禁止新旧混用
const DATA_VER = createHash('sha256')
  .update(sh.shards.map(s => s.h).join(',') + '|' + ix.h + '|' + su.h + '|' + py.h)
  .digest('hex').slice(0, 12);
const manifest = {
  ver: DATA_VER,
  built: new Date().toISOString(),
  total: sh.total,
  shardSize: SHARD_SIZE,
  fieldMap: REC_FIELDS,
  shards: sh.shards.map(s => ({ h: s.h, hgz: s.hgz, n: s.n, count: s.count, bytes: s.bytes, gz: s.gz })),
  index: { h: ix.h, hgz: ix.hgz, n: ix.n, bytes: ix.bytes, gz: ix.gz, tokens: ix.tokenCount },
  suggest: { h: su.h, hgz: su.hgz, n: su.n, bytes: su.bytes, gz: su.gz, count: su.count },
  pinyin: { h: py.h, hgz: py.hgz, n: py.n, bytes: py.bytes, gz: py.gz, count: py.count },
  works: { count: ws.count, covered: ws.covered, bytes: ws.bytes, gz: ws.gz, metaBytes: ws.metaBytes, metaGz: ws.metaGz },
  games: { fill: gm.fill, feihua: gm.feihua, rebuild: gm.rebuild, scene: gm.scene, lianju: gm.lianju, bytes: gm.bytes, gz: gm.gz },
  puzz: { count: pz.count, n5: pz.n5, n7: pz.n7, bytes: pz.bytes, gz: pz.gz }
};
write('data/manifest.json', JSON.stringify(manifest));
console.log(`  分片 ${sh.shards.length} 个(gz ${(sh.shards.reduce((a, s) => a + s.gz, 0) / 1024).toFixed(0)}KB) · 索引 ${ix.tokenCount} token(gz ${(ix.gz / 1024).toFixed(0)}KB) · 拼音 gz ${(py.gz / 1024).toFixed(0)}KB · 建议 ${su.count} 条 · 数据版本 ${DATA_VER}`);

// Service Worker 缓存版本号：随数据 manifest 版本 + 前端静态资源指纹（全部 ES 模块 / msgpack / style）
// 改任意前端文件都会让版本号变化、自动失效旧缓存（同时新数据版本亦触发失效）。
// 注意：ES 模块目录 assets/js/ 必须一并计入指纹，否则改了运行时前端却不生效（旧缓存挡路）。
const JS_DIR = path.join(ROOT, 'assets', 'js');
const JS_MODULES = fs.existsSync(JS_DIR) ? fs.readdirSync(JS_DIR).filter(f => f.endsWith('.js')).sort() : [];
const shellBuf = Buffer.concat([
  fs.readFileSync(path.join(ROOT, 'assets', 'msgpack.min.js')),
  fs.readFileSync(path.join(ROOT, 'assets', 'style.css')),
  ...JS_MODULES.map(f => fs.readFileSync(path.join(JS_DIR, f)))
]);
// 页面 HTML 也纳入 SW 版本哈希：否则只改页面（不改数据/JS/CSS）时，老用户 SW 版本号不变、
// 浏览器不重装，cache-first 的页面会一直返回旧 HTML（作者页多次改版都踩过这个坑）。
const PAGE_RELS = ['index.html', 'scenes/index.html', 'moods/index.html', 'places/index.html', 'authors/index.html', 'works/index.html', 'games/index.html', 'search/index.html', '404.html'];
const pageFiles = PAGE_RELS.filter(f => fs.existsSync(path.join(OUT, f)));
const pageBuf = Buffer.concat(pageFiles.map(f => fs.readFileSync(path.join(OUT, f))));
const APP_VER = createHash('sha256').update(DATA_VER).update(shellBuf).update(pageBuf).digest('hex').slice(0, 8);
console.log(`  SW 指纹源：数据 ${DATA_VER} + 前端静态资源（${JS_MODULES.length} 个 ES 模块 + msgpack + css）+ 页面 HTML（${pageFiles.length} 个）`);

// ── 今日版块数据：节日/节气日历（预推 16 年）+ 历史上的今天 ──
// 历史数据源：world-history.json（手工精选·全球视角·关闭中国优先引擎）
const worldHistPath = path.join(ROOT, 'data', 'world-history.json');
const THIS_YEAR = new Date().getFullYear();
const calYears = {};
for (let y = THIS_YEAR; y <= THIS_YEAR + 15; y++) calYears[y] = yearCalendar(y);

if (fs.existsSync(worldHistPath)) {
  // ① 全球精选：直接采用手工精选的世界事件，不再跑中国优先引擎；每天按年代排序、最多备 6 条（运行期取前 4）
  const wh = JSON.parse(fs.readFileSync(worldHistPath, 'utf8'));
  const days = {};
  let evTotal = 0;
  for (const [mmdd, events] of Object.entries(wh.days || {})) {
    const picked = events
      .map(e => ({ y: e.y, t: String(e.t || '').slice(0, 42), d: String(e.d || '').slice(0, 60), kw: [] }))
      .sort((a, b) => a.y - b.y)
      .slice(0, 6);
    days[mmdd] = picked;
    evTotal += picked.length;
  }
  const histPayload = { years: calYears, terms: fallbackTerms(THIS_YEAR), days };
  const tdy = buildToday(D, histPayload, { write });
  console.log(`  今日数据包：${tdy.days} 天 · 配句 ${tdy.recs} 条去重（今日板块改从主分片取句，不再单独发重复包）`);
  console.log(`  历史上的今天（全球精选 world-history.json）：${Object.keys(days).length} 天 · ${evTotal} 条 · 已关闭中国优先引擎`);
} else {
  console.warn('  ⚠ 未找到历史数据源（world-history.json），「今日」版块无历史事件');
}

// GitHub Pages / SEO 辅助文件
write('.nojekyll', '');
// public/ 下的平台配置原样发布到站点根（_headers 等）。
// GitHub Pages 不读 _headers，但一旦站点套上 Cloudflare 就立即生效——必须随产物一起发出去，
// 放在仓库里不发布等于没写（架构 6.2）。
{
  const pub = path.join(ROOT, 'public');
  if (fs.existsSync(pub)) {
    let n = 0;
    for (const f of fs.readdirSync(pub)) {
      const src = path.join(pub, f);
      if (fs.statSync(src).isFile()) { write(f, fs.readFileSync(src)); n++; }
    }
    if (n) console.log(`  平台配置：public/ → 站点根 ${n} 个文件（${fs.readdirSync(pub).join(', ')}）`);
  }
}
// 自定义域名（GitHub Pages 读取此文件把站点挂到 ciju.net）+ 404 页
write('CNAME', SITE.origin.replace(/^https?:\/\//, '').replace(/\/$/, ''));
// Service Worker：让站点具备 App 体验（可安装、可离线、秒开）
write('sw.js', `const APP='ciju-app-${APP_VER}';        // 缓存版本：随数据指纹自动变化，旧缓存自动失效（无需手改）
const SHELL=['./','./index.html','./assets/style.css','./assets/msgpack.min.js','./assets/manifest.webmanifest','./assets/icon.svg','./404.html','./scenes/','./moods/','./places/','./authors/','./works/','./games/','./search/','./data/today.json.gz','./data/meta.json.gz','./data/geo.json.gz',${JS_MODULES.map(f => `'./assets/js/${f}'`).join(',')}];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(APP).then(c=>c.addAll(SHELL).catch(()=>{})).then(()=>true));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==APP).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin)return;
  const indexPage=()=>caches.match('./index.html');
  // 导航请求（页面跳转 / 点桌面图标 / 刷新）统一走「页面」策略：cache-first，命中 404 或离线一律回退缓存的 index.html。
  // 覆盖历史坑：旧版 manifest 的 start_url 写成相对 "./" 被解析成 /assets/，点桌面图标会 404「这句还没收」；
  // 以及 iOS/部分平台会给 start_url 追加 ?source=pwa 参数。任何导航 404/失败都回退首页，图标点击永不白屏。
  if(req.mode==='navigate'){
    e.respondWith(caches.match(req).then(m=>m||fetch(req).then(r=>{
      if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}
      return r&&r.ok?r:indexPage();
    }).catch(indexPage)));
    return;
  }
  const cacheFirst=()=>caches.match(req).then(m=>m||fetch(req).then(r=>{if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}return r;}).catch(indexPage));
  const networkFirst=()=>fetch(req).then(r=>{if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}return r;}).catch(()=>caches.match(req).then(m=>m||indexPage));
  // 业务数据：.mpack（索引/分片/词典）与 manifest（版本原子性）由 HashSearch 统管（内存 + IndexedDB），不进 SW 缓存（架构 5.3）
  // 小 JSON（today/history/meta/geo）：网络优先 + 落 SW 缓存（安装期已预缓存，二次访问秒开）
  if(url.pathname.indexOf('/data/')>=0){
    if(url.pathname.indexOf('.mpack')>=0||/manifest\.json$/.test(url.pathname)){
      e.respondWith(fetch(req));
      return;
    }
    e.respondWith(networkFirst());
    return;
  }
  // 前端静态资源（ES 模块 / msgpack / css / 图标）：网络优先——改了代码立刻生效，旧缓存永不挡路；仅离线时回退缓存
  if(url.pathname.indexOf('/assets/')>=0){
    e.respondWith(networkFirst());
    return;
  }
  // 页面：cache-first（构建期不可变，版本号已变即换新缓存）
  e.respondWith(cacheFirst());
});`);
const base = SITE.origin.replace(/\/$/, '') + SITE.base;
// 阶段 I：sitemap 含首页 + 4 个分类枢纽页（详情页为查询字符串视图，无需逐条收录）。
const urls = ['', 'scenes/', 'moods/', 'places/', 'authors/'];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `<url><loc>${base}${u}</loc><changefreq>weekly</changefreq><priority>${u === '' ? '1.0' : (['scenes/', 'moods/', 'places/', 'authors/'].includes(u) ? '0.9' : '0.7')}</priority></url>`).join('\n')}
</urlset>`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${base}sitemap.xml\n`);

// llms.txt —— 让 AI 检索时能快速理解本站结构
write('llms.txt', `# ${SITE.name}

> ${SITE.desc}

${SITE.name} 是一个按「具体处境」组织的中文好词好句检索站。与按朝代、体裁分类的传统诗词站不同，本站把古今中外的作品拆成可直接使用的短句，归置到 ${D.scenes.length} 个日常场景下，并为每一句标注适用长度、情绪与使用建议。

## 数据规模
- 词句：${D.pieces.length} 条
- 场景：${D.scenes.length} 个，归入 ${D.groups.length} 个大类
- 情绪标签：${D.moods.length} 种
- 地点标签：${D.places.length} 处
- 作者：${D.authors.length} 位

## 核心设计
- 一首作品可拆为多条独立短句，分别归属不同场景
- 一条短句可同时归属多个场景（一句多用）
- 每条短句附「怎么用」的实用提示，说明适合发布的渠道与搭配
- 按字数分为极短（≤12字）、适中（13-28字）、偏长（>28字）三档

## 场景大类
${D.groups.map(g => `- ${g.name}（${g.tag}）：${D.scenesByGroup.find(x => x.id === g.id).scenes.map(s => s.name).join('、')}`).join('\n')}

## 主要入口
- 全部场景：${base}scenes/
- 按心情检索：${base}moods/
- 按地点检索：${base}places/
- 按作者检索：${base}authors/
- 关于本站：${base}?view=about
- 二十四节气：${base}?view=jq
- 结构化数据（明文 msgpack·gzip 压缩·运行时加载）：${base}data/
`);

const stale = pruneStale(OUT);

console.log(`\n  ${SITE.name} 构建完成`);
if (stale) console.log(`  清理陈旧文件 ${stale} 个`);
console.log(`  页面 ${n} 个 · 词句 ${D.pieces.length} 条 · 场景 ${D.scenes.length} 个 · 作者 ${D.authors.length} 位 · 写入 ${wrote} / 跳过 ${skipped} · ${Date.now() - t0}ms`);
if (D.warnings.length) {
  console.log(`\n  ⚠ 数据提醒 ${D.warnings.length} 条：`);
  D.warnings.slice(0, 40).forEach(w => console.log('    - ' + w));
  if (D.warnings.length > 40) console.log(`    …还有 ${D.warnings.length - 40} 条`);
}
console.log('');
