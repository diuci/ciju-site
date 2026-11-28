import { SITE, NAV } from './site.config.mjs';
import { esc, rel } from './util.mjs';

// runtime:'v2' = 启用新运行时（ES 模块 + Worker 搜索 + 分片按需）。
// 只有开启的页面才会注入模块脚本，其余页面继续走既有 app.js，改造可逐页推进、互不影响。
const V2_MODULES = ['bootstrap.js', 'worker-client.js', 'search-ui.js', 'router.js', 'preload.js', 'suggest.js', 'datacache.js', 'hashsearch.js', 'codec.js', 'db.js'];
// 全站模块（非搜索功能 + 聚合引导）：所有页面都会加载 site.js，故都预载其依赖链。
// site.js 直接 import datacache（今日板块/后台预载）与 games.js（栏目/玩法挂载），
// 其链上 db/hashsearch/codec/game-common 一并预载，避免浏览器瀑布式发现
// （fetch → 解析 import → 再 fetch），一次并行拉齐。
const SITE_MODULES = ['site.js', 'records.js', 'card.js', 'meta.js', 'util.js', 'clipboard.js', 'theme.js', 'i18n.js', 'tts.js', 'nav.js', 'random.js', 'today.js', 'nearme.js', 'related.js', 'search-delegate.js', 'worker-client.js', 'detail.js', 'perf.js', 'works.js', 'games.js', 'game-common.js', 'datacache.js', 'db.js', 'hashsearch.js', 'codec.js'];

/* 头部图标入口（游戏/搜索）：与明暗/简繁同风格的紧凑小方钮，桌面与移动端都露头。
 * 语义上是导航，故用 <a> 而非 <button>；文案放进 title/aria-label 供无障碍与测试读取。 */
const NAV_ICONS = [
  { href: 'search/', label: '搜索', text: '搜' },
  { href: 'games/', label: '游戏', text: '玩' },
];

/* 全部大类名单：由 build.mjs 在生成页面前灌入一次，供 layout() 在页尾输出全分类互链（架构 4.2）。
 * 走模块级状态而非层层传参，是为了让「每一页都有全分类链接」这件事无法被某个页面遗漏。 */
let CAT_GROUPS = [];
export function setCatGroups(D) { CAT_GROUPS = (D && D.groups ? D.groups : []).map(g => ({ id: g.id, name: g.name })); }

export function layout({ depth = 0, title, desc, canonical, bodyClass = '', jsonld = null, content, hero = '', runtime = '', views = '' }) {
  const R = rel(depth);
  const v2 = runtime === 'v2';
  const fullTitle = depth === 0 ? `${SITE.name} · ${SITE.tagline}` : `${title} - ${SITE.name}`;
  const d = desc || SITE.desc;
  const url = SITE.origin.replace(/\/$/, '') + SITE.base + (canonical || '');
  return `<!DOCTYPE html>
<html lang="zh-CN"${v2 ? ' data-runtime="v2"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(d)}">
<meta name="keywords" content="${esc(SITE.keywords.join(','))}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(d)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#a8322d">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='18' fill='%23a8322d'/%3E%3Ctext x='50' y='72' font-size='64' text-anchor='middle' fill='%23faf7f0' font-family='serif'%3E%E8%AF%8D%3C/text%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="${R}assets/apple-touch-icon.png">
<link rel="manifest" href="${R}assets/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="词句">
<link rel="stylesheet" href="${R}assets/style.css">
${/* 每一页都加载 site.js 模块链，故每一页都预载它——否则模块依赖只能一层层瀑布式发现（架构 3.2）。
     manifest.json 是所有数据请求的第一跳，提前发起可让索引链路早启动（架构 6.1）；
     但只在本页真的要取数时才预载（看有没有数据钩子），否则浏览器会报「预载了却没用」。
     首页今日板块 stage1 只依赖 today/meta 两个小 JSON，随 manifest 一并 preload，首访省一个 RTT。
     分片一律不出现在首屏关键路径，只由后台调度器按序拉取。 */''}
${(v2 || /data-(random|today|nearme|related|gid)\b/.test(String(hero) + String(content)))
      ? `<link rel="preload" href="${R}data/manifest.json" as="fetch" crossorigin>\n` : ''}${(depth === 0 && /data-today\b/.test(String(content)))
      ? `<link rel="preload" href="${R}data/today.json.gz" as="fetch" crossorigin>\n<link rel="preload" href="${R}data/meta.json.gz" as="fetch" crossorigin>\n` : ''}${[...new Set(v2 ? [...V2_MODULES, ...SITE_MODULES] : SITE_MODULES)].map(m => `<link rel="modulepreload" href="${R}assets/js/${m}">`).join('\n')}
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">跳到正文</a>
<header class="site-head">
  <div class="wrap head-inner">
    <a class="brand" href="${R}">
      <span class="brand-mark">词</span>
      <span class="brand-text"><b>${esc(SITE.name)}</b><i>${esc(SITE.tagline)}</i></span>
    </a>
    <nav class="nav">
      ${NAV.filter(n => !NAV_ICONS.some(i => i.href === n.href)).map(n => `<a href="${R}${n.href}">${esc(n.label)}</a>`).join('')}
    </nav>
    <button class="nav-toggle" aria-label="菜单" data-nav-toggle>☰</button>
    <div class="toggles">
      ${NAV_ICONS.map(n => `<a class="nav-icon" href="${R}${n.href}" title="${esc(n.label)}" aria-label="${esc(n.label)}">${n.text}</a>`).join('')}
      <button class="theme-toggle lang-toggle" type="button" data-lang-toggle title="切换到繁體" aria-label="切换到繁體">繁</button>
      <button class="theme-toggle" type="button" data-theme-toggle aria-label="切换明暗模式" title="切换明暗模式">暗</button>
    </div>
  </div>
</header>
${hero}
<main id="main"><div id="hub-index">${content}</div>${views}<div id="detail-root" hidden></div></main>
<footer class="site-foot">
  <div class="wrap">
    <div class="foot-cols">
      <div>
        <b>${esc(SITE.name)}</b>
        <p>${esc(SITE.desc)}</p>
      </div>
      <div>
        <b>逛一逛</b>
        <a href="${R}scenes/">全部场景</a>
        <a href="${R}moods/">按心情找</a>
        <a href="${R}places/">按地点找</a>
        <a href="${R}authors/">按作者找</a>
        <a href="${R}?view=jq">二十四节气</a>
      </div>
      <div>
        <b>关于</b>
        <a href="${R}?view=about">关于本站</a>
        <a href="${R}search/">站内搜索</a>
        <span class="muted">收录内容多为公有领域作品，近现代及外文引文均标注出处。</span>
      </div>
    </div>
    ${catNav(R)}
    <div class="copy">© ${SITE.year} ${esc(SITE.name)} · ciju.net · 此时此刻，此情此景，说句好的！</div>
  </div>
</footer>
<nav class="tabbar" aria-label="底部导航">
  <a class="tb" data-tb="home" href="${R}"><span class="tb-ic">⌂</span><span>首页</span></a>
  <a class="tb" data-tb="scenes" href="${R}scenes/"><span class="tb-ic">◫</span><span>场景</span></a>
  <a class="tb" data-tb="moods" href="${R}moods/"><span class="tb-ic">☺</span><span>心情</span></a>
  <a class="tb" data-tb="places" href="${R}places/"><span class="tb-ic">⌖</span><span>地点</span></a>
  <a class="tb" data-tb="authors" href="${R}authors/"><span class="tb-ic">✎</span><span>作者</span></a>
  <a class="tb" data-tb="games" href="${R}games/"><span class="tb-ic">♟</span><span>游戏</span></a>
  <a class="tb" data-tb="search" href="${R}search/"><span class="tb-ic">⌕</span><span>搜索</span></a>
</nav>
<script type="module" src="${R}assets/js/site.js"></script>
${v2 ? `<script type="module" src="${R}assets/js/bootstrap.js"></script>` : ''}
</body>
</html>`;
}

/* ── 「附近的诗句」定位入口（地点页完整版；首页已不再内嵌该入口） ── */
export function nearMeBlock() {
  return `<section class="near-me" data-nearme>
    <div class="nm-inner">
      <h2 class="nm-title">📍 按你所在的地方找</h2>
      <p class="nm-sub">授权获取你的位置，全站词句会按「就在此处 → 就在附近 → 这一带 → 这一方水土」由近及远铺开，每个古地名单独成组。比如你在镇江南山，先给你京口北固亭，再是瓜洲、广陵、金陵，最后才是整个江南。</p>
      <button class="nm-btn" type="button" data-geo-btn>获取我的位置</button>
      <div class="nm-out" data-geo-out></div>
    </div>
  </section>`;
}

// 全部分类互链（阶段 E2）：出现在各分类索引页，便于爬虫与用户横向穿梭
function catNav(R, D) {
  const list = (D && D.groups ? D.groups : CAT_GROUPS) || [];
  const groups = list.map(g => `<a href="${R}scenes/?type=g&id=${g.id}">${esc(g.name)}</a>`).join('');
  return `<nav class="cat-nav" aria-label="全部分类">
  <span class="cat-nav-lead">全部分类</span>
  <a href="${R}scenes/">场景</a>
  <a href="${R}moods/">心情</a>
  <a href="${R}places/">地点</a>
  <a href="${R}authors/">作者</a>
  ${groups}
</nav>`;
}
