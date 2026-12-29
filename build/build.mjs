import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { loadAll } from './load.mjs';
import { KID_SCENES, matchesKidScene, kidSceneScore } from './kid-scenes.mjs';
import { geoClientJSON } from './gazetteer.mjs';
import { tagPieces } from './geotag.mjs';
import { SITE } from './site.config.mjs';
import { yearCalendar, fallbackTerms } from './lunar.mjs';
import { homePage } from './pages.mjs';
import { scenesIndexPage, moodsIndexPage, authorsIndexPage, placesIndexPage, searchPage } from './pages2.mjs';
import { setCatGroups, setShellHtml, layout } from './templates.mjs';
import { JQ, WORLD_HISTORY } from './content.mjs';
import { SHARD_SIZE, REC_FIELDS } from './dataplan.mjs';
import { buildShards } from './shard.mjs';
import { buildIndex } from './index.mjs';
import { buildSuggest } from './suggest.mjs';
import { buildPinyin } from './pinyinidx.mjs';
import { buildToday } from './today.mjs';
import { syncCore } from './sync-core.mjs';
import { buildVueShell, clientAssets } from './vue-shell.mjs';
import { loadCategories, buildCategories, dailyPage } from './categories.mjs';
import { loadGushi, buildGushi } from './gushi.mjs';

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
const CONTENT_ROOT_DIR = process.env.CONTENT_ROOT ? path.resolve(process.env.CONTENT_ROOT) : path.join(ROOT, '..', 'chinese-language-k12');
const CATS = loadCategories(CONTENT_ROOT_DIR);
const GUSHI = loadGushi(CONTENT_ROOT_DIR);
D.categoryCounts = { xiehouyu: CATS.xiehouyu.items.length, chengyu: CATS.chengyu.items.length, mingyan: CATS.mingyan.items.length, duilian: CATS.duilian.items.length, yanyu: CATS.yanyu.items.length, gushi: GUSHI.counts.stories };

// 站点简介动态化：把全站数据写进 SITE.desc（随数据变化自动更新，用于首页简介/meta/JSON-LD）
(function buildDesc() {
  const P = D.pieces;
  const CC = D.categoryCounts;
  SITE.desc = `积累馆：说好句，写好文。收录 ${P.length} 条可复制公版词句（古典名句 + 公版诗文新编摘句），另设歇后语 ${CC.xiehouyu} 条、成语典故 ${CC.chengyu} 个、名言警句 ${CC.mingyan} 条、对联 ${CC.duilian} 副、谚语与惯用语 ${CC.yanyu} 条与每日好句仿写；故事馆另收 ${GUSHI.counts.stories} 篇成语故事、历史典故、神话寓言与古典小说片段，配 ${GUSHI.counts.trails} 条阅读路线。按场景、心情、地点、作者与 24 节气查找，每句标好出处、白话译文与使用建议。`;
})();

const vueShell = await buildVueShell();
setShellHtml({
  header: await vueShell.renderHeader(),
  footer: await vueShell.renderFooter(),
  tabbar: await vueShell.renderTabBar()
});
// 故事馆页面必须在外壳 HTML（含 Vue 水合注释标记）设好之后再生成，
// 否则 fallback 静态外壳缺少 <!--[--> 标记，客户端水合失配会把头部再挂一遍。
const GUSHI_PAGES = buildGushi(GUSHI);
const GUSHI_RELS = GUSHI_PAGES.map(p => p.rel);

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
// 小朋友写话 29 个场景（C1）：按 kid-scenes.mjs 的同一套规则在构建期把 gid 归好，
// 供首页/场景页入口、详情页（/scenes/?id=kid-*）与主站适龄审计（tools/check-age.mjs）共用。
// 落入成人三组（心动与情爱 / 生死与无常 / 失意与低谷）的句子一律不进小朋友场景。
const sceneGroupById = Object.fromEntries(D.scenes.map(s => [s.id, s.g]));
D.kidScenes = KID_SCENES.map(k => {
  const rows = [];
  for (const p of D.pieces) {
    const sc = kidSceneScore(p, k, sceneGroupById);
    if (sc > 0) rows.push([sc, p.len, p.gid]);
  }
  // 正文命中关键词的排最前，其次场景/心情命中；同档短句在前，孩子一眼能读完
  rows.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
  const gids = rows.map(r => r[2]);
  return {
    id: k.id, name: k.name, chip: k.chip || k.name, group: k.group,
    desc: `${k.chip || k.name}时用得上的好句，挑一句喜欢的，写进作文或日记里。`,
    gids, count: gids.length
  };
});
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
writePage('search', searchPage(D)); n++;
// 404 / 下线说明统一使用 diju-core 外壳，并纳入 SW 版本哈希。
writePage('daily', dailyPage(D)); n++;
for (const pg of buildCategories(CATS, GUSHI)) { write(pg.rel, pg.html); if (pg.rel.endsWith('/index.html')) n++; }
for (const pg of GUSHI_PAGES) { write(pg.rel, pg.html); if (pg.rel.endsWith('/index.html')) n++; }
const rootAbs = s => String(s).replace(/\b(href|src)="\.\//g, '$1="/');
write('404.html', rootAbs(layout({ title: '没找着', docTitle: '这页还没收好 | 积累馆 · 丢词夺理', canonical: '404.html', noindex: true, bodyClass: 'page-home', content: `<section class="dc-not-found"><p class="dc-not-found-code" aria-hidden="true">404</p><h1>这句，还没收</h1><p class="dc-not-found-desc">你要找的那一句，本站暂时没有。不如换个处境翻翻，或者去全站里慢慢找。</p><form class="dc-not-found-search" action="https://diuci.com/search/" method="get" role="search"><label class="dc-sr-only" for="dcNotFoundQ">全站搜索</label><input id="dcNotFoundQ" type="search" name="q" placeholder="搜一句好词、一首诗、一个字谜…" autocomplete="off"><button class="dc-button" type="submit">全站搜索</button></form><div class="dc-not-found-links"><a class="dc-button" href="/">回积累馆首页</a><a class="dc-chip" href="/scenes/">全部场景</a><a class="dc-chip" href="/moods/">按心情找</a><a class="dc-chip" href="/daily/">每日好句</a></div></section>` })));
write('gone.html', rootAbs(layout({ title: '栏目已下线', canonical: 'gone.html', noindex: true, bodyClass: 'page-home', content: `<section class="hero"><div class="wrap"><h1>这个栏目已下线</h1><p class="hero-sub">积累馆现在只保留好词好句检索、今日、随机与相关推荐。作品原文库和诗词游戏不再提供。</p><div class="hero-hot"><a href="/">回到首页</a><a href="https://diuci.com/search/">全站搜索</a><a href="/scenes/">按场景找</a></div></div></section>` })));


// 静态资源 + ../diuci-core 统一外壳（构建时同步，源文件不复制进仓库 assets）。
copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
const CORE_FILES = syncCore(OUT);
CORE_FILES.forEach(f => written.add(path.resolve(path.join(OUT, f))));
written.add(path.resolve(path.join(OUT, 'assets/core/LICENSE')));
for (const file of clientAssets()) {
  const rel = path.relative(path.join(ROOT, '.build', 'client'), file);
  const dest = path.join(OUT, 'assets', 'vue', rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(file, dest);
  written.add(path.resolve(dest));
}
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
  moods: Object.fromEntries(D.moods.map(m => [m.id, { name: m.name, desc: m.desc || '', aliases: m.aliases || [] }])),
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
// 小朋友写话 29 个场景（C1）：id / name / chip / group / desc / gids；前端 /scenes/?id=kid-* 按 gid 取卡，不走搜索索引
writeJSON('data/kid-scenes.json', { version: 1, scenes: D.kidScenes });
const sh = buildShards(D, { write });
const ix = buildIndex(D, { write });
const su = buildSuggest(D, { write });
const py = buildPinyin(D, { write });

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
  pinyin: { h: py.h, hgz: py.hgz, n: py.n, bytes: py.bytes, gz: py.gz, count: py.count }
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
  ...CORE_FILES.map(f => fs.readFileSync(path.join(OUT, f))),
  ...JS_MODULES.map(f => fs.readFileSync(path.join(JS_DIR, f))),
  ...clientAssets().map(file => fs.readFileSync(file))
]);
// 页面 HTML 也纳入 SW 版本哈希：否则只改页面（不改数据/JS/CSS）时，老用户 SW 版本号不变、
// 浏览器不重装，cache-first 的页面会一直返回旧 HTML（作者页多次改版都踩过这个坑）。
const PAGE_RELS = ['index.html', 'scenes/index.html', 'moods/index.html', 'places/index.html', 'authors/index.html', 'search/index.html', 'xiehouyu/index.html', 'chengyu/index.html', 'mingyan/index.html', 'duilian/index.html', 'yanyu/index.html', 'daily/index.html', '404.html', 'gone.html', ...GUSHI_RELS];
const pageFiles = PAGE_RELS.filter(f => fs.existsSync(path.join(OUT, f)));
const pageBuf = Buffer.concat(pageFiles.map(f => fs.readFileSync(path.join(OUT, f))));
const APP_VER = createHash('sha256').update(DATA_VER).update(shellBuf).update(pageBuf).digest('hex').slice(0, 8);
console.log(`  SW 指纹源：数据 ${DATA_VER} + 前端静态资源（${JS_MODULES.length} 个 ES 模块 + ${CORE_FILES.length} 个 core 文件 + msgpack + css）+ 页面 HTML（${pageFiles.length} 个）`);

// ── 今日版块数据：节日/节气日历（预推 16 年）+ 历史上的今天 ──
// 历史数据来自文本内容仓的 ciju-supplement.json。
const THIS_YEAR = new Date().getFullYear();
const calYears = {};
for (let y = THIS_YEAR; y <= THIS_YEAR + 15; y++) calYears[y] = yearCalendar(y);

if (WORLD_HISTORY) {
  // ① 全球精选：直接采用内容仓精选的世界事件；每天按年代排序、最多备 6 条（运行期取前 4）
  const wh = WORLD_HISTORY;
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
  console.log(`  历史上的今天（内容仓精选）：${Object.keys(days).length} 天 · ${evTotal} 条`);
} else {
  console.warn('  ⚠ 内容仓未提供历史事件数据，「今日」版块无历史事件');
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
// 自定义域名（GitHub Pages / 静态托管根域名）。
write('CNAME', SITE.origin.replace(/^https?:\/\//, '').replace(/\/$/, ''));
// 离线回退页：未缓存页面在断网时明确提示，而不是把首页当成搜索结果
write('offline.html', `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>当前离线 · 积累馆</title><style>body{margin:0;font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#f6f1e7;color:#2b2419;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;box-sizing:border-box}main{max-width:520px;background:#fffdf8;border:1px solid #e2d7c4;border-radius:18px;padding:28px 24px;text-align:center}h1{font-size:22px;margin:0 0 12px}p{line-height:1.8;color:#6d6253;margin:0 0 14px}a{display:inline-block;margin:4px 6px;padding:8px 16px;border-radius:999px;background:#9e3a2e;color:#fff;text-decoration:none;font-size:14px}a.ghost{background:transparent;color:#2b2419;border:1px solid #d8ccb8}</style></head><body><main><h1>当前离线，这个页面还没有保存到本机</h1><p>已保存的故事路线可以继续离线阅读；未缓存的页面恢复网络后再看。</p><a href="/gushi/">去故事馆</a><a class="ghost" href="/gushi/lu/">看看阅读路线</a></main></body></html>`);
// Service Worker：让站点具备 App 体验（可安装、可离线、秒开）
write('sw.js', `const APP='ciju-app-${APP_VER}';
const SHELL=['./','./index.html','./offline.html','./assets/style.css','./assets/core/tokens.css','./assets/core/chrome.css','./assets/core/navigation.mjs','./assets/core/theme.mjs','./assets/vue/main.js','./assets/msgpack.min.js','./assets/manifest.webmanifest','./assets/icon.svg','./404.html','./gone.html','./scenes/','./moods/','./places/','./authors/','./search/','./xiehouyu/','./chengyu/','./mingyan/','./duilian/','./yanyu/','./daily/','./gushi/','./gushi/quanbu/','./gushi/lu/','./gushi/renwu/','./gushi/shu/','./gushi/shidai/','./gushi/guanxi/','./data/today.json.gz','./data/meta.json.gz','./data/geo.json.gz',${JS_MODULES.map(f => `'./assets/js/${f}'`).join(',')}];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(APP).then(c=>c.addAll(SHELL)).then(()=>true));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==APP&&k.indexOf('ciju-offline-pack-')!==0).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin)return;
  const indexPage=()=>caches.match('./index.html');
  const offlinePage=()=>caches.match('./offline.html').then(m=>m||new Response('当前离线：已保存的路线仍可阅读，未保存页面请联网后再看。',{status:503,headers:{'Content-Type':'text/html;charset=utf-8'}}));
  const gone=()=>fetch('./gone.html').then(r=>r.ok?new Response(r.body,{status:410,statusText:'Gone',headers:{'Content-Type':'text/html;charset=utf-8','X-Robots-Tag':'noindex'}}):new Response('栏目已下线',{status:410,headers:{'Content-Type':'text/plain;charset=utf-8'}})).catch(()=>new Response('栏目已下线',{status:410,headers:{'Content-Type':'text/plain;charset=utf-8'}}));
  // 升级防护必须先于缓存/导航判断：即使 Cache Storage 尚有旧 works/games 响应，也绝不返回已删除页面。
  const retired=/^\\/(?:works|games)(?:\\/|$)/.test(url.pathname)||url.searchParams.has('g')||/^\\/data\\/(?:works(?:\\.meta)?|games|puzz)\\.json(?:\\.gz)?$/.test(url.pathname);
  if(retired){e.respondWith(gone());return;}
  if(req.mode==='navigate'){
    e.respondWith(caches.match(req).then(m=>m||fetch(req).then(r=>{
      if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}
      return r&&r.ok?r:indexPage();
    }).catch(()=>offlinePage())));
    return;
  }
  const cacheFirst=()=>caches.match(req).then(m=>m||fetch(req).then(r=>{if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}return r;}).catch(indexPage));
  const networkFirst=()=>fetch(req).then(r=>{if(r&&r.ok){const cp=r.clone();caches.open(APP).then(c=>c.put(req,cp));}return r;}).catch(()=>caches.match(req).then(m=>m||indexPage));
  if(url.pathname.indexOf('/data/')>=0){
    if(url.pathname.indexOf('.mpack')>=0||/manifest\\.json$/.test(url.pathname)){e.respondWith(fetch(req));return;}
    e.respondWith(networkFirst());return;
  }
  if(url.pathname.indexOf('/assets/')>=0){e.respondWith(networkFirst());return;}
  e.respondWith(cacheFirst());
});`);
const base = SITE.origin.replace(/\/$/, '') + SITE.base;
// sitemap 只含当前产品页面；已下线的 works/games 不收录。
const coreUrls = ['', 'xiehouyu/', 'chengyu/', 'mingyan/', 'duilian/', 'yanyu/', 'daily/', 'scenes/', 'moods/', 'places/', 'authors/'];
const gushiUrls = GUSHI_RELS.filter(r => r.endsWith('/index.html')).map(r => r.replace(/index\.html$/, ''));
const urls = [...coreUrls, ...gushiUrls];
const storyUrlSet = new Set(GUSHI.stories.map(s => `gushi/${s.slug}/`));
const prio = u => u === '' ? '1.0' : u.startsWith('gushi/') ? (storyUrlSet.has(u) ? '0.8' : '0.7') : '0.9';
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `<url><loc>${base}${u}</loc><changefreq>weekly</changefreq><priority>${prio(u)}</priority></url>`).join('\n')}
</urlset>`);
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /works/\nDisallow: /games/\n\nSitemap: ${base}sitemap.xml\n`);

// llms.txt —— 让 AI 检索时能快速理解本站结构
write('llms.txt', `# ${SITE.name}

> ${SITE.desc}

${SITE.name} 是丢词夺理旗下按「具体处境」组织的中文积累馆。公开好词好句只保留可证公版的中国古典名句与从仓内公版古诗文选编的摘句，归置到 ${D.scenes.length} 个日常场景下，并为每一句标注适用长度、情绪与使用建议；另设歇后语、成语典故、名言警句、对联库、谚语与惯用语、每日好句仿写与故事馆。

## 数据规模
- 公版词句：${D.pieces.length} 条（古典公版 + 公版诗文新编摘句）
- 歇后语：${D.categoryCounts?.xiehouyu ?? 1500} 条
- 成语典故：${D.categoryCounts?.chengyu ?? 1000} 个
- 名言警句：${D.categoryCounts?.mingyan ?? 1000} 条
- 对联：${D.categoryCounts?.duilian ?? 500} 副
- 谚语与惯用语：${D.categoryCounts?.yanyu ?? 500} 条
- 故事馆故事：${GUSHI.counts.stories} 篇（成语故事 / 历史典故 / 神话寓言 / 古典小说片段，附 ${GUSHI.counts.chengyuWords} 个库内成语、${GUSHI.counts.quizzes} 道小问答、${GUSHI.counts.relations} 条关系）
- 故事阅读路线：${GUSHI.counts.trails} 条
- 故事人物档案：${GUSHI.counts.figures} 位（其中 ${GUSHI.figures.filter(f => f.storyCount >= GUSHI.pageThreshold).length} 位单独成页）
- 故事典籍档案：${GUSHI.counts.works} 部（其中 ${GUSHI.works.filter(w => w.storyCount >= GUSHI.pageThreshold).length} 部单独成页）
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
- 歇后语：${base}xiehouyu/
- 成语典故：${base}chengyu/
- 名言警句：${base}mingyan/
- 对联库：${base}duilian/
- 谚语与惯用语：${base}yanyu/
- 每日好句 · 仿写小练：${base}daily/
- 故事馆：${base}gushi/（全部故事：${base}gushi/quanbu/；阅读路线：${base}gushi/lu/；人物档案：${base}gushi/renwu/；典籍书架：${base}gushi/shu/；时代地图：${base}gushi/shidai/；关系地图：${base}gushi/guanxi/）
- 今日：${base}#today
- 随机一句：${base}#random
- 关于本站：${base}?view=about
- 二十四节气：${base}?view=jq
- 全站搜索：https://diuci.com/search/
- 结构化数据（明文 msgpack·gzip 压缩·运行时加载）：${base}data/
`);

const stale = pruneStale(OUT);

console.log(`\n  ${SITE.name} 构建完成`);
if (stale) console.log(`  清理陈旧文件 ${stale} 个`);
console.log(`  页面 ${n} 个 · 词句 ${D.pieces.length} 条 · 场景 ${D.scenes.length} 个 · 作者 ${D.authors.length} 位 · 写入 ${wrote} / 跳过 ${skipped} · ${Date.now() - t0}ms`);
if (D.poemLinked) console.log(`  出处延伸：${D.poemLinked} 条词句已挂学语文原篇精确链接`);
if (D.warnings.length) {
  console.log(`\n  ⚠ 数据提醒 ${D.warnings.length} 条：`);
  D.warnings.slice(0, 40).forEach(w => console.log('    - ' + w));
  if (D.warnings.length > 40) console.log(`    …还有 ${D.warnings.length - 40} 条`);
}
console.log('');
