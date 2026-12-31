import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { SITE, NAV } from './site.config.mjs';
import { loadAll } from './load.mjs';

const read = p => fs.readFileSync(p, 'utf8');
const exists = p => fs.existsSync(p);
const contentRoot = process.env.CONTENT_ROOT || '../chinese-language-k12';

test('产品配置只保留积累馆（好词好句）栏目与正式域名', () => {
  assert.equal(SITE.name, '积累馆');
  assert.equal(SITE.shortName, '积累馆');
  assert.equal(SITE.origin, 'https://ciju.diuci.com');
  assert.equal(SITE.base, '/');
  for (const label of ['好词好句', '歇后语', '成语典故', '名言警句', '每日好句', '场景', '心情', '地点', '作者']) {
    assert.ok(NAV.some(n => n.label === label), `导航应含「${label}」`);
  }
  assert.ok(!JSON.stringify(NAV).match(/works|games|原文|游戏|月冕|大作战/));
});

test('去重产物与心情别名可审计且与站点索引一致', () => {
  const content = JSON.parse(read(path.join(contentRoot, 'data/ciju.json')));
  const audit = JSON.parse(read(path.join(contentRoot, 'data/ciju-dedupe.json')));
  assert.equal(content.counts.pieces, audit.after.pieces);
  assert.equal(content.counts.moods, audit.after.moods);
  assert.equal(audit.removedPieces, audit.before.pieces - audit.after.pieces);
  assert.ok(content.pieces.some(p => (p.variants || []).length > 0));
  const variantRows = new Set(content.pieces.flatMap(p => (p.variants || []).map(v => v.source.row)));
  assert.equal(variantRows.size, audit.removedPieces);
  const meta = JSON.parse(zlib.gunzipSync(fs.readFileSync('www/data/meta.json.gz')).toString('utf8'));
  assert.deepEqual(meta.moods.wenrou.aliases, ['wennuan']);
  assert.equal(meta.moods.wennuan, undefined);
});

test('出处元数据与同作品推荐依赖保留，原文全文不进入装载结果', async () => {
  const D = await loadAll();
  assert.ok(D.pieces.length >= 6000);
  assert.equal(D.works, undefined);
  assert.ok(D.pieces.some(p => p.a && p.w && p.d));
  assert.ok(D.pieces.filter(p => p.w).length > 1000);
  const related = read('assets/js/related.js');
  assert.match(related, /r\.w/);
  assert.match(related, /workPools/);
  for (const mod of ['datacache.js', 'records.js', 'card.js', 'meta.js', 'today.js', 'related.js', 'db.js', 'hashsearch.js']) {
    assert.ok(exists(path.join('assets/js', mod)), `${mod} 必须保留`);
  }
  assert.ok(exists(path.join(contentRoot, 'data/ciju.json')), '正式构建必须使用文本内容仓产物');
  assert.ok(exists(path.join(contentRoot, 'data/ciju-supplement.json')), '辅助内容必须来自文本内容仓');
  assert.equal(exists('data/world-history.json'), false, '站点仓不得保留历史内容副本');
  assert.equal(exists('build/_jq_data.mjs'), false, '站点仓不得保留节气内容副本');
  assert.ok(exists(path.join(contentRoot, 'ciju/archive/词句数据.xlsx')), '原始 Excel 应归档在内容仓');
  assert.ok(exists('archive/pre-product-simplification-2026-11-28/build/works.mjs'));
  assert.ok(exists('archive/retired-works-games/assets/js/games.js'));
});

test('简体归一保留，繁体 UI/DOM 转换已移除', async () => {
  const src = read('assets/js/i18n.js');
  assert.doesNotMatch(src, /new MutationObserver|data-lang-toggle|export function s2t|cn2t\.js|zh-TW/);
  const mod = await import('../assets/js/i18n.js');
  await mod.ensureOpenCC();
  assert.equal(mod.normalizeQuery('舉頭望明月'), '举头望明月');
  assert.equal(mod.normalizeQuery('低頭思故鄉'), '低头思故乡');
  assert.equal(mod.normalizeQuery('猫が眠る'), '猫が眠る');
  assert.equal(read('assets/js/tts.js').includes("u.lang = 'zh-CN'"), true);
});

test('构建产物移除 retired 路由、数据、脚本和样式，保留今日与统一外壳', () => {
  for (const p of ['www/index.html', 'www/data/manifest.json', 'www/sw.js']) assert.ok(exists(p), `请先构建：${p}`);
  for (const p of ['www/works', 'www/games', 'www/data/works.json.gz', 'www/data/works.meta.json.gz', 'www/data/games.json.gz', 'www/data/puzz.json.gz', 'www/assets/js/works.js', 'www/assets/js/games.js', 'www/assets/js/game-common.js']) {
    assert.equal(exists(p), false, `产物不得包含 ${p}`);
  }
  const man = JSON.parse(read('www/data/manifest.json'));
  assert.equal(man.works, undefined);
  assert.equal(man.games, undefined);
  assert.equal(man.puzz, undefined);
  assert.ok(man.shards.length > 0 && man.index && man.suggest && man.pinyin);
  assert.equal(read('www/CNAME'), 'ciju.diuci.com');
  const home = read('www/index.html');
  assert.match(home, /<span class="dc-brand-t">积累馆<\/span>/);
  assert.match(home, /class="ciju-subnav"/);
  assert.match(home, /data-today/);
  assert.match(home, /data-random/);
  assert.doesNotMatch(home, /data-lang-toggle|查看原文|\/games\/|\/works\//);
  const tabCount = [...home.matchAll(/class="([^"]*)"/g)].filter(match => match[1].split(/\s+/).includes('dc-tab')).length;
  assert.equal(tabCount, 5);
  assert.match(home, /<span class="tx">好句<\/span>/);
  assert.equal((home.match(/class="dc-nav-links"/g) || []).length, 1);
  for (const label of ['首页', '学语文', '积累馆', '画甲骨', '猜字谜', '汉兜', '连词成句', '游戏乐园']) assert.ok(home.includes(label));
  // 旧站内「汉字大作战」必须彻底移除；「月冕」可作为统一导航里的独立站外链出现，不再放进站内游戏路由
  assert.ok(!home.includes('大作战'));
  assert.doesNotMatch(home, /href="[^"]*\/(games\/lost-moon|moon\/)/);
  const css = read('www/assets/style.css');
  assert.doesNotMatch(css, /\.q-work|\.w-card|\.wd-body|\.g-card|\.g-play/);
  assert.ok(exists('www/assets/core/chrome.css') && exists('www/assets/core/navigation.mjs'));
  const sitemap = read('www/sitemap.xml');
  // 构建产物 sitemap = 11 个核心栏目入口 + 故事馆所有目录/index 页（详情词句页由主站 postbuild-seo 统一扩展收录）
  const countIndex = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, ent) => {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) return n + countIndex(p);
    return n + (ent.name === 'index.html' ? 1 : 0);
  }, 0)
  const expectedLocs = 11 + countIndex('www/gushi');
  assert.equal((sitemap.match(/<loc>/g) || []).length, expectedLocs);
  assert.ok(expectedLocs >= 130, `故事馆与核心入口应完整进 sitemap：${expectedLocs}`);
  for (const p of ['/xiehouyu/', '/chengyu/', '/mingyan/', '/duilian/', '/yanyu/', '/daily/', '/gushi/', '/gushi/quanbu/', '/gushi/lu/', '/gushi/renwu/', '/gushi/shu/', '/gushi/shidai/', '/gushi/mao-sui-zi-jian/']) assert.ok(sitemap.includes(p), '站点地图应含 ' + p);
  assert.ok(!sitemap.includes('ciju.net') && !/\/works\/|\/games\//.test(sitemap));
  assert.match(read('www/robots.txt'), /Disallow: \/works\//);
  assert.match(read('www/robots.txt'), /Disallow: \/games\//);
  assert.ok(read('www/llms.txt').startsWith('# 积累馆'));
  assert.ok(!read('www/llms.txt').includes('ciju.net'));
});

test('旧 Service Worker 升级后清旧缓存，retired 深链与旧数据优先返回 410', async () => {
  const code = read('www/sw.js');
  assert.ok(!/const SHELL=.*(?:works|games)/.test(code));
  const listeners = new Map();
  const oldKey = 'ciju-app-oldversion';
  const oldCache = new Map();
  oldCache.set('https://ciju.test/works/?w=x', new Response('old works', { status: 200 }));
  const stores = new Map([[oldKey, oldCache]]);
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async k => stores.delete(k),
    match: async req => {
      const key = typeof req === 'string' ? new URL(req, 'https://ciju.test').href : req.url;
      for (const cache of stores.values()) if (cache.has(key)) return cache.get(key);
      return undefined;
    },
    open: async key => {
      if (!stores.has(key)) stores.set(key, new Map());
      const cache = stores.get(key);
      return { addAll: async list => { for (const item of list) cache.set(new URL(item, 'https://ciju.test/').href, new Response('shell')); }, put: async (req, res) => cache.set(req.url, res) };
    }
  };
  const context = {
    URL, Response, caches, location: new URL('https://ciju.test/'),
    self: { skipWaiting() {}, clients: { claim() {} }, addEventListener: (type, fn) => listeners.set(type, fn) },
    fetch: async () => new Response('栏目已下线', { status: 200 })
  };
  vm.runInNewContext(code, context);
  await listeners.get('install')({ waitUntil: p => p });
  await listeners.get('activate')({ waitUntil: p => p });
  assert.equal(stores.has(oldKey), false, 'activate 必须删除旧缓存');
  const appKey = [...stores.keys()][0];
  stores.get(appKey).set('https://ciju.test/works/?w=x', new Response('stale works in new cache', { status: 200 }));
  for (const url of ['https://ciju.test/works/?w=x', 'https://ciju.test/games/?g=daily', 'https://ciju.test/data/works.json.gz', 'https://ciju.test/data/games.json.gz', 'https://ciju.test/data/puzz.json.gz']) {
    let promise;
    listeners.get('fetch')({ request: { url, method: 'GET', mode: 'navigate' }, respondWith: p => { promise = p; } });
    const response = await promise;
    assert.equal(response.status, 410, url);
  }
  let homePromise;
  listeners.get('fetch')({ request: { url: 'https://ciju.test/', method: 'GET', mode: 'navigate' }, respondWith: p => { homePromise = p; } });
  assert.equal((await homePromise).status, 200, '正常首页不受 retired 拦截影响');
});

test('每日好句页有唯一可见 h1', () => {
  const html = read('www/daily/index.html');
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, '每日好句页应恰有一个 h1');
  assert.ok(html.includes('class="daily-title"'), 'h1 使用可见标题样式');
  assert.ok(html.includes('每日好句'));
});

