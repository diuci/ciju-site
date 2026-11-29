import { SITE, NAV } from './site.config.mjs';
import { esc, rel } from './util.mjs';
import { renderHeader, renderFooter, renderTabBar } from '../vendor/diuci-core/render/static.mjs';
import { THEME_BOOTSTRAP } from '../vendor/diuci-core/runtime/theme.mjs';

const V2_MODULES = ['bootstrap.js', 'worker-client.js', 'search-ui.js', 'router.js', 'preload.js', 'suggest.js', 'datacache.js', 'hashsearch.js', 'codec.js', 'db.js'];
const SITE_MODULES = ['site.js', 'records.js', 'card.js', 'meta.js', 'util.js', 'clipboard.js', 'tts.js', 'nav.js', 'random.js', 'today.js', 'nearme.js', 'related.js', 'search-delegate.js', 'worker-client.js', 'detail.js', 'perf.js', 'i18n.js', 'datacache.js', 'db.js', 'hashsearch.js', 'codec.js'];
const CORE_MODULES = [];

let SHELL_HTML = null;
export function setShellHtml(html) { SHELL_HTML = html; }

let CAT_GROUPS = [];
export function setCatGroups(D) { CAT_GROUPS = (D && D.groups ? D.groups : []).map(g => ({ id: g.id, name: g.name })); }

const siteHref = (R, href) => href.startsWith('/') ? href : R + href;
const localCore = (html, R) => html.replaceAll('https://ciju.diuci.com/', R);

export function layout({ depth = 0, title, desc, canonical, bodyClass = '', jsonld = null, content, hero = '', runtime = '', views = '', noindex = false }) {
  const R = rel(depth);
  const v2 = runtime === 'v2';
  const fullTitle = depth === 0 ? `${SITE.name} · ${SITE.tagline}` : `${title} - ${SITE.name}`;
  const d = desc || SITE.desc;
  const url = SITE.origin.replace(/\/$/, '') + SITE.base + (canonical || '');
  const subnav = NAV.map(n => `<a href="${esc(siteHref(R, n.href))}">${esc(n.label)}</a>`).join('');
  const modules = [...new Set(v2 ? [...V2_MODULES, ...SITE_MODULES, ...CORE_MODULES] : [...SITE_MODULES, ...CORE_MODULES])];
  const shell = SHELL_HTML || {
    header: renderHeader({ currentSite: 'ciju' }),
    footer: renderFooter({ currentSite: 'ciju', leftHtml: '' }),
    tabbar: renderTabBar({ currentSite: 'ciju' })
  };
  const footerLeft = `© ${SITE.year} ${esc(SITE.name)} · <a href="${SITE.origin}/">${esc(SITE.origin.replace('https://', ''))}</a><br>${esc(SITE.desc)}`;
  const shellData = JSON.stringify({ leftHtml: footerLeft }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="zh-CN"${v2 ? ' data-runtime="v2"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(d)}">
<meta name="keywords" content="${esc(SITE.keywords.join(','))}">
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(d)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#f4ede0">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='18' fill='%23c8442e'/%3E%3Ctext x='50' y='72' font-size='64' text-anchor='middle' fill='%23fdf8ee' font-family='serif'%3E%E5%8F%A5%3C/text%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="${R}assets/apple-touch-icon.png">
<link rel="manifest" href="${R}assets/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="${esc(SITE.shortName)}">
<script>${THEME_BOOTSTRAP}</script>
<link rel="stylesheet" href="${R}assets/style.css">
<link rel="stylesheet" href="${R}assets/core/ui.css">
${(v2 || /data-(random|today|nearme|related|gid)\b/.test(String(hero) + String(content)))
      ? `<link rel="preload" href="${R}data/manifest.json" as="fetch" crossorigin>\n` : ''}${(depth === 0 && /data-today\b/.test(String(content)))
      ? `<link rel="preload" href="${R}data/today.json.gz" as="fetch" crossorigin>\n<link rel="preload" href="${R}data/meta.json.gz" as="fetch" crossorigin>\n` : ''}${modules.map(m => `<link rel="modulepreload" href="${R}assets/${m.startsWith('core/') ? m : 'js/' + m}">`).join('\n')}
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>\n` : ''}</head>
<body class="${bodyClass}">
<a class="skip" href="#main">跳到正文</a>
<div id="ciju-header">${localCore(shell.header, R)}</div>
<nav class="ciju-subnav" aria-label="站内导航"><div>${subnav}</div></nav>
${hero}
<main id="main" class="dc-page-in"><div id="hub-index">${content}</div>${views}<div id="detail-root" hidden></div></main>
<div class="wrap">${catNav(R)}</div>
<div id="ciju-footer">${localCore(shell.footer, R)}</div>
<div id="ciju-tabbar">${localCore(shell.tabbar, R)}</div>
<script type="application/json" id="ciju-shell-data">${shellData}</script>
<script type="module" src="${R}assets/vue/main.js"></script>
<script type="module" src="${R}assets/js/site.js"></script>
${v2 ? `<script type="module" src="${R}assets/js/bootstrap.js"></script>\n` : ''}</body>
</html>`;
}

export function nearMeBlock() {
  return `<section class="near-me" data-nearme>
    <div class="nm-inner">
      <h2 class="nm-title">按你所在的地方找</h2>
      <p class="nm-sub">授权获取你的位置，全站词句会按「就在此处 → 就在附近 → 这一带 → 这一方水土」由近及远铺开，每个古地名单独成组。比如你在镇江南山，先给你京口北固亭，再是瓜洲、广陵、金陵，最后才是整个江南。</p>
      <button class="nm-btn" type="button" data-geo-btn>获取我的位置</button>
      <div class="nm-out" data-geo-out></div>
    </div>
  </section>`;
}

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
