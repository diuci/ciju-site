// 站点聚合引导：所有页面统一加载本模块，按 DOM 钩子挂载各项功能。
// 各模块自带守卫——搜索页(v2)的搜索框由 search-ui 接管(search-delegate 自动让位)，
// 无对应钩子的页面相关模块直接 no-op，互不干扰。
import { mountClipboard } from './clipboard.js';
import { mountTTS } from './tts.js';
import { mountNav, mountFilters } from './nav.js';
import { mountRandom } from './random.js';
import { mountToday } from './today.js';
import { mountNearMe } from './nearme.js';
import { mountRelated } from './related.js';
import { mountSearchDelegate, isV2 } from './search-delegate.js';
import { mountDetail } from './detail.js';
import { mountPerf } from './perf.js';
import { getManifest, getShard, getIndex, getSuggest } from './datacache.js';
import { baseHref } from './util.js';
import { bindLearning } from '../core/progress.mjs';

// Service Worker：让站点具备 App 体验（可安装、可离线、离线回退首页）。
// 只在安全上下文（https / localhost）注册；sw.js 位于站点根（baseHref()），
// 绝不能注册到 /assets/sw.js——历史曾因 baseHref 拼接错位导致 SW 从未装上（404）。
function mountSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
  navigator.serviceWorker.register(baseHref() + 'sw.js').catch(e => console.error('[sw] 注册失败', e));
}

// 首页后台预载：只下载主分片（今日板块取句 + 搜索记录共用同一份，datacache 去重只下一遍）。
// 渐进优先预载（顺序补齐，全程 fire-and-forget，不阻塞首屏 paint）：
//   P1 首屏数据(today.json + meta + geo) 已由挂载函数拉起 —— 体积小，首屏立即可见；
//   P2 主分片 ×6（首页随机/相关/今日卡片、全站浏览）—— 先下，保证首屏词句最快出现；并发 ≤3 避免与首屏抢带宽；
//   P3 搜索索引 + 建议 —— P2 完成后再下。拼音索引不预载（ensurePinyin 按需拉取，省 ~330KB 首访流量）。
// datacache 的 inflight 去重 + IDB 缓存保证：搜索页 ensureIndex 直接复用，绝不重复下载。
function saveDataOn() {
  const c = navigator.connection;
  return !!(c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType || '')));
}
function prefetchAll() {
  if (saveDataOn()) return;   // 省流量 / 2G：只按需取（今日卡片、搜索按需拉片），不做全量后台预载，避免与首屏抢带宽
  (async () => {
    try {
      const m = await getManifest();
      // P2：主分片（首页卡片、全站浏览所需）—— 优先，首屏词句最快出现；并发 ≤3，不与首屏抢带宽
      let next = 0;
      const worker = async () => {
        while (next < m.shards.length) {
          const k = next++;
          await getShard(k).catch(() => {});
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      // P3：搜索索引 + 建议（落 IndexedDB，搜索页直接复用）。
      await Promise.all([
        getIndex().catch(() => {}),
        getSuggest().catch(() => {}),
      ]);
    } catch (e) { console.error('[prefetch] 后台预载失败', e); }
  })();
}

function boot() {
  // 兼容量：旧 app.js 曾在这里写 window.__CIJU_V2，站内样式/第三方脚本可能读它
  window.__CIJU_V2 = isV2();
  // PWA：注册 Service Worker（https/localhost 才生效）
  mountSW();
  // 纯 DOM 功能（同步、必成功）
  mountClipboard();
  bindLearning(document, 'ciju', { recordVisit: false });
  mountTTS();
  mountNav();
  mountFilters();
  mountSearchDelegate();

  // 数据驱动功能（异步、可能失败，互不拖累）
  mountRandom().catch(e => console.error('[random]', e));
  mountToday().catch(e => console.error('[today]', e));
  mountNearMe().catch(e => console.error('[nearme]', e));
  mountRelated().catch(e => console.error('[related]', e));

  // 阶段 I：详情/关于/节气视图（查询字符串驱动，复用 records/card/meta）
  mountDetail();

  // 后台预载全量数据（今日取句 + 搜索就绪），不阻塞首屏渲染
  prefetchAll();

  // 性能观测（阶段 G3）：采集 LCP/INP/CLS，仅打点不阻塞
  mountPerf();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
