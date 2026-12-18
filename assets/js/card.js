// 卡片渲染（新数据模型）。动态注入的卡片（随机/今日/附近/相关）与构建期烘焙卡片共用同一套样式。
// 场景/地点/作者名由 meta.js 提供，故先 setMeta 再渲染。
import { esc } from './util.js';
export { esc } from './util.js';   // 兼容旧引用（related.js 等），实现统一在 util.js
export function lengthTier(l) {
  l = l == null ? 0 : +l;
  return l <= 12 ? 'short' : l <= 28 ? 'mid' : 'long';
}
export const tierLabel = { short: '短', mid: '中等', long: '偏长' };

const _meta = { scenes: {}, places: {}, authors: {} };
export function setMeta(m) { if (m) Object.assign(_meta, m); }

export function renderCard(r, { R = '' } = {}) {
  if (!r) return '';
  const t = lengthTier(r.l);
  const src = [r.a, r.w ? `《${r.w}》` : ''].filter(Boolean).join(' ');
  const extra = [];
  if (r.s && r.s.length) {
    const links = r.s.map(id => {
      const s = _meta.scenes[id];
      return s ? `<a href="${R}scenes/?id=${id}">${esc(s.name)}</a>` : '';
    }).filter(Boolean);
    if (links.length) extra.push('适用场景：' + links.join('、'));
  }
  if (r.pl && r.pl.length) {
    const links = r.pl.map(id => {
      const p = _meta.places[id];
      return p ? `<a href="${R}places/?id=${id}">${esc(p.name)}</a>` : '';
    }).filter(Boolean);
    if (links.length) extra.push('地点：' + links.join('、'));
  }
  const copyFull = esc(r.t + (src ? ' —— ' + src : ''));
  const itemId = String(r._gid != null ? r._gid : (r.t || '').slice(0, 16));
  const learnObj = JSON.stringify({ type: 'quote', id: itemId, title: String(r.t || '').slice(0, 80), url: R + (r.s && r.s.length ? 'scenes/?id=' + r.s[0] : ''), sub: src || '积累馆好句' });
  const learnAttr = esc(learnObj);
  return `<article class="q"${r._gid != null ? ` data-gid="${r._gid}"` : ''} data-tier="${t}">`
    + `<blockquote class="q-text">${esc(r.t)}</blockquote>`
    + (r.o ? `<p class="q-o">${esc(r.o)}</p>` : '')
    + (r.x ? `<p class="q-x">${esc(r.x)}</p>` : '')
    + `<div class="q-meta"><span class="q-src">${esc(src || '佚名')}</span>`
    + (r.d ? `<span class="q-dyn">${esc(r.d)}</span>` : '')
    + `<span class="q-tier t-${t}">${tierLabel[t]}</span></div>`
    + (r.n ? `<p class="q-note"><span>怎么用</span>${esc(r.n)}</p>` : '')
    + (r.warn ? `<p class="q-warn"><span>别用错</span>${esc(r.warn)}</p>` : '')
    + (r.poem ? `<p class="q-ext"><span>出处延伸</span><a href="${esc(r.poem.url)}" target="_blank" rel="noopener">去学语文读原篇《${esc(r.poem.title)}》</a></p>` : '')
    + (extra.length ? `<p class="q-extra">${extra.join(' · ')}</p>` : '')
    + `<div class="q-act"><button class="btn-copy" data-copy="${esc(r.t)}" aria-label="复制这句">复制</button>`
    + `<button class="btn-copy alt" data-copy="${copyFull}" aria-label="带出处复制">带出处复制</button>`
    + `<button class="btn-copy alt dc-fav-btn" type="button" data-dc-fav="${learnAttr}" data-dc-fav-text aria-pressed="false">收藏</button>`
    + `<button class="btn-copy alt dc-fav-btn" type="button" data-dc-review="${learnAttr}" data-dc-review-text aria-pressed="false">要复习</button></div>`
    + `</article>`;
}
