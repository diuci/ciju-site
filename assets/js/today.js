// 今日 · 历史上的今天 + 节气/节日 + 配几句词句。
// 数据源（架构 7.x 演进）：构建期只预生成 data/today.json（366 天事件→配句 gid 配置），
// 实际记录由「主分片」按 gid 提供 —— 与全站单一数据源，今日板块不再有独立重复包。
// 渲染分两段：第一段（today.json + meta 就绪）立刻出标题/事件/热词；第二段主分片到货后渐进补卡片。
import { renderCard, setMeta } from './card.js';
import { loadMeta, loadKidScenes } from './meta.js';
import { baseHref, esc as _esc } from './util.js';
import { fetchJSON } from './hashsearch.js';
import { getManifest, getShardRecords } from './datacache.js';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
// 首页首屏「小朋友写话」chips 只认 29 个小朋友场景（kid-*，kid-scenes.mjs）：
// 按日期给时令场景，节日/节气给对应场景，兜底永远是 kid-* —— 绝不回退到成人场景 id。
const CHIP_CAL = [
  { f: '0101', t: '0115', ids: ['kid-festival', 'kid-winter', 'kid-happy'] },
  { f: '0116', t: '0228', ids: ['kid-festival', 'kid-snow', 'kid-winter'] },
  { f: '0301', t: '0415', ids: ['kid-spring', 'kid-flower', 'kid-rain'] },
  { f: '0416', t: '0531', ids: ['kid-spring', 'kid-travel', 'kid-flower'] },
  { f: '0601', t: '0831', ids: ['kid-summer', 'kid-rain', 'kid-moon', 'kid-food'] },
  { f: '0901', t: '1031', ids: ['kid-autumn', 'kid-school', 'kid-tree'] },
  { f: '1101', t: '1219', ids: ['kid-winter', 'kid-snow', 'kid-tree'] },
  { f: '1220', t: '1231', ids: ['kid-snow', 'kid-festival', 'kid-winter'] }
];
const THEME_CHIPS = {
  '元旦': ['kid-festival', 'kid-happy'], '春节': ['kid-festival', 'kid-happy'], '除夕': ['kid-festival', 'kid-food'],
  '小年': ['kid-festival', 'kid-food'], '腊八': ['kid-festival', 'kid-food'], '元宵节': ['kid-festival', 'kid-moon'],
  '龙抬头': ['kid-spring'], '植树节': ['kid-spring', 'kid-flower'],
  '情人节': ['kid-family', 'kid-friend'], '七夕': ['kid-moon', 'kid-stars', 'kid-family'],
  '清明节': ['kid-rain', 'kid-spring'], '劳动节': ['kid-happy', 'kid-family'], '青年节': ['kid-brave', 'kid-friend'],
  '儿童节': ['kid-happy', 'kid-friend', 'kid-school'], '母亲节': ['kid-family'], '父亲节': ['kid-family'],
  '端午节': ['kid-festival', 'kid-rain'],
  '世界读书日': ['kid-school'], '教师节': ['kid-teacher'], '国庆节': ['kid-travel', 'kid-happy'],
  '中秋节': ['kid-moon', 'kid-family', 'kid-food'], '重阳节': ['kid-family', 'kid-autumn'], '中元节': ['kid-stars', 'kid-moon'],
  '平安夜': ['kid-snow', 'kid-happy'], '圣诞节': ['kid-snow', 'kid-happy'], '跨年夜': ['kid-festival', 'kid-happy'],
  '立春': ['kid-spring'], '雨水': ['kid-rain'], '惊蛰': ['kid-spring'], '春分': ['kid-spring', 'kid-flower'], '谷雨': ['kid-spring', 'kid-flower'],
  '立夏': ['kid-summer'], '小满': ['kid-summer'], '芒种': ['kid-summer', 'kid-food'], '夏至': ['kid-summer', 'kid-moon'],
  '小暑': ['kid-summer', 'kid-rain'], '大暑': ['kid-summer', 'kid-rain'],
  '立秋': ['kid-autumn', 'kid-tree'], '处暑': ['kid-autumn'], '白露': ['kid-autumn'], '秋分': ['kid-autumn'],
  '寒露': ['kid-autumn'], '霜降': ['kid-autumn', 'kid-tree'],
  '立冬': ['kid-winter'], '小雪': ['kid-snow'], '大雪': ['kid-snow'], '冬至': ['kid-winter', 'kid-food']
};

function mmdd(now) {
  return ('0' + (now.getMonth() + 1)).slice(-2) + ('0' + now.getDate()).slice(-2);
}
function shortName(name) { return name.split(/[、·，]/)[0]; }

// 今日记录改从「主分片」按 gid 取句（单一数据源，不再有独立重复包）：
// gid 在 D.pieces 中的位置即全局整数下标，分片边界 = floor(gid / shardSize)，
// 经 datacache 取压缩字节（IDB 缓存 + 版本校验，且与搜索 Worker 共享同一份下载），主线程解码
// （getShardRecords 内部有整片解码缓存，多模块共用只解一次）。
async function loadTodayRecords(gids) {
  const m = await getManifest();
  const shardSize = m.shardSize || 1900;
  const byShard = new Map();
  for (const g of gids) {
    if (g == null) continue;
    const si = Math.floor(g / shardSize);
    if (!byShard.has(si)) byShard.set(si, []);
    byShard.get(si).push(g);
  }
  const out = new Map();
  await Promise.all([...byShard.entries()].map(async ([si, gs]) => {
    let pieces;
    try { pieces = await getShardRecords(si); }
    catch (e) { console.error('[today] 分片加载失败', si, e); return; }
    for (const g of gs) {
      const rec = pieces[g % shardSize];
      if (rec) { rec._gid = g; out.set(g, rec); }
    }
  }));
  return out;
}

export async function mountToday(root = document) {
  const box = root.querySelector('[data-today]');
  if (!box) return;
  const R = baseHref();

  // 第一段：只依赖 today.json + meta（合计 ~150KB），今日板块即刻可见。
  // 两路独立（都已被首页 preload / force-cache），并行拉取，首屏标题更早出现。
  const [meta, kidData, tj] = await Promise.all([
    loadMeta().catch(() => ({})),
    loadKidScenes().catch(() => ({ list: [], byId: {} })),
    fetchJSON(R, 'today.json').catch(e => { console.error('[today] 今日数据包加载失败', e); return null; })
  ]);
  setMeta(meta);
  const now = new Date();
  const md = mmdd(now);

  // 先区分「加载失败」与「当天无数据」：tj 为 null 说明今日数据包没拿到，给刷新重试；
  // 只有已拿到 tj 但当天没有记录（闰日 0229 等）才算正常降级，不误报网络错误。
  if (!tj) {
    box.innerHTML = '<div class="t-head"><h2>今日</h2></div>'
      + '<p class="empty">今日数据加载失败，请检查网络后重试。<br>'
      + '<button type="button" class="t-retry" data-today-retry>刷新重试</button></p>';
    box.hidden = false;
    const retryBtn = box.querySelector('[data-today-retry]');
    if (retryBtn) retryBtn.addEventListener('click', () => {
      box.innerHTML = '<div class="t-head"><h2>今日</h2></div><p class="empty">正在重新加载…</p>';
      box.hidden = false;
      mountToday(root).catch(e => console.error('[today] 重试加载失败', e));
    });
    return;
  }

  const td = tj.days ? tj.days[md] : null;
  if (!td) {
    // 数据缺失（闰日 0229 等无数据天）：正常降级，不误报网络错误
    box.innerHTML = '<div class="t-head"><h2>今日</h2></div>'
      + `<p class="empty">${now.getMonth() + 1}月${now.getDate()}日暂无历史事件记录，换个日子看看。</p>`;
    box.hidden = false;
    return;
  }

  const theme = td.theme || { n: '今日', kind: '', scenes: [], kw: [], s: '' };
  // 事件排序：有配句的优先 + 年份升序（与旧版 ranked.sort 一致）
  const showEv = (td.ev || []).slice()
    .sort((a, b) => (b.count > 0 ? 1 : 0) - (a.count > 0 ? 1 : 0) || a.y - b.y)
    .slice(0, 4);

  paintHotChips(R, meta, theme, md, kidData);

  const head = `<div class="t-head"><h2>今日 <span class="t-date">${now.getMonth() + 1}月${now.getDate()}日 · 星期${WEEK[now.getDay()]}</span></h2>`
    + `<span class="t-tag">${theme.kind || ''}·${_esc(theme.n)}</span></div>`;
  const evHtml = showEv.length
    ? '<div class="t-sub-title">历史上的今天</div><div class="t-events" role="group" aria-label="历史上的今天">'
      + showEv.map((e, i) => `<button type="button" class="t-ev-link" aria-pressed="false" data-ev="${i}">`
        + `<b>${e.y}</b><span>${_esc(e.t)}</span>${e.gids.length > 0 ? '<em>可配 ' + e.gids.length + ' 句 ▸</em>' : '<em>查看 ▸</em>'}</button>`).join('')
      + '</div>'
    : '';
  const phHtml = '<div class="t-sub-title"><span data-today-label>此日此句</span><span class="t-ev-desc-inline" data-today-desc hidden></span></div>'
    + '<div class="q-list" data-today-list></div>'
    + '<div class="t-foot"><button type="button" data-today-next>换一批</button><span class="t-page" data-today-page></span>'
    + '<button type="button" class="t-back" data-today-back hidden>← 返回全部</button></div>';
  box.innerHTML = head + evHtml + phHtml;
  box.hidden = false;

  const listEl = box.querySelector('[data-today-list]');
  if (listEl) listEl.innerHTML = '<p class="empty">正在配句子…</p>';

  // 第二段：主分片到货 → 卡片渐进补渲染（标题/事件早已显示）
  let recs = new Map();
  try {
    const allGids = [...new Set([...(td.themeGids || []), ...showEv.flatMap(e => e.gids || [])])];
    recs = await loadTodayRecords(allGids);
  } catch (e) { console.error('[today] 主分片取句失败', e); }

  const themeCards = td.themeGids.map(g => recs.get(g)).filter(r => r && r.rec !== false);
  showEv.forEach(e => { e.cards = e.gids.map(g => recs.get(g)).filter(r => r && r.rec !== false); });

  if (!recs.size) {
    if (listEl) listEl.innerHTML = '<p class="empty">配句数据加载失败，稍后刷新再看看。</p>';
    return;
  }
  if (!themeCards.length && !showEv.some(e => e.cards.length)) {
    if (listEl) listEl.innerHTML = '<p class="empty">今天暂时没配到合适的句子，换个别的看看。</p>';
    return;
  }

  const PAGE = 4;
  const labelEl = box.querySelector('[data-today-label]');
  const descEl = box.querySelector('[data-today-desc]');
  const nextBtn = box.querySelector('[data-today-next]');
  const backBtn = box.querySelector('[data-today-back]');
  const pageEl = box.querySelector('[data-today-page]');
  const evEls = Array.prototype.slice.call(box.querySelectorAll('.t-events .t-ev-link'));
  let cur = 0, mode = -1;
  const activeList = () => mode < 0 ? themeCards : (showEv[mode].cards || []);
  const paint = () => {
    const list = activeList();
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (cur >= pages) cur = 0;
    if (listEl) listEl.innerHTML = list.length
      ? list.slice(cur * PAGE, cur * PAGE + PAGE).map(c => renderCard(c, { R })).join('')
      : '<p class="empty">这个事件暂时没配到合适的句子，换个别的看看。</p>';
    if (pageEl) pageEl.textContent = pages > 1 ? ((cur + 1) + ' / ' + pages) : '';
    if (nextBtn) nextBtn.hidden = pages <= 1;
  };
  const setMode = idx => {
    mode = idx; cur = 0;
    evEls.forEach((el, i) => {
      el.classList.toggle('on', i === idx);
      el.setAttribute('aria-pressed', String(i === idx));
    });
    if (idx < 0) { if (labelEl) labelEl.textContent = '此日此句'; if (backBtn) backBtn.hidden = true; if (descEl) { descEl.hidden = true; descEl.textContent = ''; } }
    else { const e = showEv[idx]; if (labelEl) labelEl.textContent = `为「${e.y}年·${e.t}」配的句子`; if (backBtn) backBtn.hidden = false; if (descEl) { if (e.d) { descEl.textContent = '　·　' + e.d; descEl.hidden = false; } else { descEl.hidden = true; descEl.textContent = ''; } } }
    paint();
  };
  // 事件行是原生 button：鼠标点击与 Enter/Space 均由 click 统一处理。
  const activateEv = ev => {
    const idx = Number(ev.getAttribute('data-ev'));
    if (showEv[idx] == null) return;
    setMode(mode === idx ? -1 : idx);
    if (mode >= 0 && labelEl) labelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  box.addEventListener('click', e => {
    const ev = e.target.closest('[data-ev]');
    if (ev) { activateEv(ev); return; }
    if (e.target.closest('[data-today-back]')) { setMode(-1); return; }
    if (e.target.closest('[data-today-next]')) {
      const pages = Math.max(1, Math.ceil(activeList().length / PAGE));
      cur = (cur + 1) % pages; paint();
    }
  });
  setMode(-1);
}

function paintHotChips(R, meta, theme, md, kidData) {
  const bar = document.querySelector('.hero-hot');
  if (!bar) return;
  const kidList = (kidData && kidData.list) || [];
  // 数据没拿到就保留服务端兜底的小朋友圈 chips，绝不回退到成人场景
  if (!kidList.length) return;
  const kidMap = Object.fromEntries(kidList.map(k => [k.id, k]));
  const picked = [];
  const push = id => { if (kidMap[id] && picked.indexOf(id) < 0 && picked.length < 10) picked.push(id); };
  if (theme && THEME_CHIPS[theme.n]) THEME_CHIPS[theme.n].forEach(push);
  CHIP_CAL.forEach(r => { if (r.f <= md && md <= r.t) r.ids.forEach(push); });
  ['kid-spring', 'kid-family', 'kid-pet', 'kid-happy', 'kid-moon'].forEach(push);
  if (picked.length < 3) return;
  const chipName = id => kidMap[id].chip || kidMap[id].name;
  const badge = (theme && theme.n) ? `<span class="hot-today" data-hot-today>今日·${_esc(shortName(theme.n))}</span>` : '';
  bar.innerHTML = '<b style="align-self:center;font-family:var(--round)">小朋友写话：</b>'
    + badge + picked.map(id => `<a href="${R}scenes/?id=${id}">${_esc(chipName(id))}</a>`).join('')
    + `<a href="${R}scenes/#kid">全部 29 个 ›</a>`
    + '<button class="hot-random" type="button" data-random>随便来一句</button>';
  const q = document.querySelector('.hero-search input[name="q"]');
  if (q) {
    const prefix = (theme && theme.n) ? '今日' + shortName(theme.n) + '，' : '';
    q.placeholder = prefix + '今天想写什么？' + picked.slice(0, 4).map(chipName).join('、') + '…';
  }
}
