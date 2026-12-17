// 故事馆：成语故事、历史典故、神话寓言的关系网阅读页。
// 只消费内容仓快照 data/gushi.json；全部静态生成，无外部脚本、无第三方请求。
// 阅读进度与已读标记只写入本机 localStorage，不上传。
import fs from 'node:fs';
import path from 'node:path';
import { layout } from './templates.mjs';
import { esc, rel } from './util.mjs';
import { SITE } from './site.config.mjs';

const KIND_META = {
  '史书记载': { cls: 'history', desc: '《史记》《三国志》等史书里的真实人物与事件；《三国志》裴松之注引材料会单独注明。' },
  '笔记小说': { cls: 'note', desc: '《世说新语》里的魏晋人物片段，短小有趣，带一点轶事色彩，读时可与严格史传区分。' },
  '神话传说': { cls: 'myth', desc: '古人对天地自然的想象：盘古开天、女娲补天、精卫填海、夸父逐日。它们是神话，不是历史。' },
  '诸子寓言': { cls: 'fable', desc: '先秦诸子用短故事讲大道理，后来很多都变成了成语。读寓言，先想故事里的荒唐处。' },
  '诗文文章': { cls: 'prose', desc: '在苏轼、孟郊、王勃、欧阳修的名篇里认识成语，读原句、记用法。' },
  '古典小说改编': { cls: 'novel', desc: '《三国演义》《西游记》里的精彩情节；小说不等于史书，读时要和正史对照。' },
};
const KIND_ORDER = Object.keys(KIND_META);
const REL_LABELS = {
  event_next: '下一站', event_prev: '前一站', same_chapter: '同篇异事',
  same_person: '同一人物', same_book: '同一部书', theme: '主题相关', truth_contrast: '真假对照',
};
const FIGURE_TYPE = { historical: '史书人物', legend: '神话传说人物', fiction: '小说/寓言人物' };
const ERA_ORDER = ['上古', '先秦', '战国', '秦末', '秦末汉初', '汉末魏晋', '三国', '西晋', '东晋', '唐', '北宋', '神话小说'];
const ERA_DESC = {
  '上古': '神话与传说里的天地、灾难和执着身影。',
  '先秦': '诸子寓言，用一个小故事讲清一个道理。',
  '战国': '秦国与赵国之间的外交、谋略与将相和。',
  '秦末': '秦朝灭亡前后的战场与民心。',
  '秦末汉初': '楚汉相争的五个关键瞬间。',
  '汉末魏晋': '《世说新语》里的名士与少年。',
  '三国': '同一段三国，史书和演义两种读法。',
  '西晋': '清谈与学问，谈吐如悬河。',
  '东晋': '一场雪，一句比喻，一位才女。',
  '唐': '名篇与科举，诗里的春风与才华。',
  '北宋': '古文名篇里的画竹、山水与成语。',
  '神话小说': '文学作品里的幻想世界，不是历史时代。',
};
const READ_KEY = 'ciju.gushi.read.v1';

export function loadGushi(contentRoot) {
  const file = path.join(contentRoot, 'data', 'gushi.json');
  if (!fs.existsSync(file)) throw new Error('缺少故事快照 data/gushi.json，请先运行 python tools/gushi.py --build');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function kindCls(kind) { return (KIND_META[kind] || {}).cls || 'history'; }
function kindBadge(kind) { return `<span class="gs-kind gs-kind-${kindCls(kind)}">${esc(kind)}</span>`; }
function srcLabel(story) {
  const wt = story.source.workTitle || '';
  const chap = String(story.source.chapter || '').replace(/[《》]/g, '');
  return chap.startsWith(wt) ? chap : `${wt} · ${chap}`;
}
function minutesOf(stories) { return stories.reduce((n, s) => n + (s.readingMinutes || 0), 0); }
function storyBySlugMap(g) { return new Map(g.stories.map(s => [s.slug, s])); }

function pageMeta(title, desc, canonical, depth, bodyClass, hero, content, jsonld, script = '') {
  return layout({
    depth, title, desc, canonical, bodyClass, jsonld,
    hero, content: content + (script ? `\n${script}` : ''),
  });
}

/* ───────────────────────── 首页 /gushi/ ───────────────────────── */
function homePage(g) {
  const R = rel(1);
  const c = g.counts;
  const featured = ['mao-sui-zi-jian', 'wang-rong-bu-qu-dao-bang-li', 'mei-hou-wang-chu-shi']
    .map(slug => g.stories.find(s => s.slug === slug)).filter(Boolean);
  const hero = `<section class="hero gs-hero"><div class="wrap gs-wrap">
  <span class="hero-kicker">积累馆 · 故事馆</span>
  <h1>读一个故事，认识一个成语</h1>
  <p class="hero-sub">${c.stories} 篇成语故事、历史典故、神话寓言与古典小说片段，用人物、典籍、时代和路线串成一张故事关系网。一个故事只有一篇正文，顺着“接着读”一直走下去。</p>
  <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/lu/">阅读路线</a><a href="${R}gushi/renwu/">人物档案</a><a href="${R}gushi/shu/">典籍书架</a><a href="${R}gushi/shidai/">时代地图</a></div>
</div></section>`;

  const dates = JSON.stringify(g.stories.map(s => ({
    slug: s.slug, title: s.title, hook: s.hook, kind: s.kind, kcls: kindCls(s.kind), era: s.era, m: s.readingMinutes,
  }))).replace(/</g, '\\u003c');
  const todayDefault = g.stories[0];
  const todayBlock = `<section class="g-block gs-block">
  <h2 class="g-title"><span>今天读什么</span><span>按你设备上的日期轮换，每天一篇</span></h2>
  <a class="gs-today" id="gsToday" href="${R}gushi/${esc(todayDefault.slug)}/">
    ${kindBadge(todayDefault.kind)}
    <b id="gsTodayTitle">${esc(todayDefault.title)}</b>
    <p id="gsTodayHook">${esc(todayDefault.hook)}</p>
    <em id="gsTodayMeta">${esc(todayDefault.era)} · 约 ${todayDefault.readingMinutes} 分钟 · 点开读今天这篇 ›</em>
  </a>
</section>`;

  const trailCards = g.trails.map((t, i) => `<a class="gs-trail-card" href="${R}gushi/lu/${esc(t.id)}/">
    <span class="gs-trail-no">${String(i + 1).padStart(2, '0')}</span>
    <b>${esc(t.title)}</b>
    <i>${esc(t.subtitle)}</i>
    <div class="gs-trail-steps">${t.stepsResolved.map((st, k) => `<span>${k + 1}. ${esc(st.title)}</span>`).join('')}</div>
    <em>${t.steps.length} 站 · 约 ${minutesOf(t.stepsResolved.map(st => storyBySlugMap(g).get(st.slug)).filter(Boolean))} 分钟 · 走这条路线 ›</em>
  </a>`).join('');
  const trailsBlock = `<section class="g-block gs-block">
  <h2 class="g-title"><span>沿着路线读</span><span>不知道从哪里开始？选一条路线，按顺序一篇篇读下去</span></h2>
  <div class="gs-trail-grid">${trailCards}</div>
</section>`;

  const kindsBlock = `<section class="g-block gs-block" id="kinds">
  <h2 class="g-title"><span>按来源找</span><span>先看这是史书、神话、寓言，还是小说</span></h2>
  <div class="gs-kind-grid">${KIND_ORDER.map(k => {
    const n = g.stories.filter(s => s.kind === k).length;
    return `<a class="gs-kind-card gs-kind-${KIND_META[k].cls}" href="${R}gushi/quanbu/?kind=${encodeURIComponent(k)}">
      <span class="gs-kind-pill">${esc(k)}</span><b>${n} 篇故事</b><i>${esc(KIND_META[k].desc)}</i><em>看这一类 ›</em></a>`;
  }).join('')}</div>
</section>`;

  const themesBlock = `<section class="g-block gs-block" id="themes">
  <h2 class="g-title"><span>按主题换入口找</span><span>勇气、读书、观察、想象……总有一个主题合你现在的心境</span></h2>
  <div class="gs-theme-cloud">${g.themes.map(t => `<a class="gs-theme-chip" href="${R}gushi/quanbu/?theme=${encodeURIComponent(t.id)}" title="${esc(t.desc)}">${esc(t.name)}<span>${t.storyCount}</span></a>`).join('')}</div>
  <p class="gs-tip">也可以直接<a href="${R}gushi/quanbu/">翻全部 ${c.stories} 篇故事</a>，按来源、时代、主题一起筛。</p>
</section>`;

  const featuredBlock = `<section class="g-block gs-block">
  <h2 class="g-title"><span>第一次来？先试这三篇</span><span>短的先读，读完再顺着“接着读”往外走</span></h2>
  <div class="gs-story-grid gs-story-grid-3">${featured.map(s => storyCard(s, R)).join('')}</div>
</section>`;

  const noteBlock = `<section class="g-block gs-block">
  <div class="gs-note-box">
    <h2>读之前，先分清“真假”</h2>
    <p>故事馆里的每一篇都标明来源类型：<b>史书记载</b>与<b>笔记小说</b>有人物和文献依据；<b>神话传说</b>是古人对世界的想象；<b>诸子寓言</b>是用故事讲道理；<b>诗文文章</b>来自名篇；<b>古典小说改编</b>是文学创作。像《三国演义》里的草船借箭，读得精彩，也要知道它不是《三国志》的记载。</p>
    <p>每篇故事后面都有“这是真的吗？”卡片和出处原文，方便对照原文、独立判断。</p>
  </div>
</section>`;

  const content = `<div class="wrap gs-wrap gs-home">${todayBlock}${trailsBlock}${kindsBlock}${themesBlock}${featuredBlock}${noteBlock}</div>`;
  const script = `<script>
(function(){
  var S=${dates};
  try{
    var d=new Date(); var seed=Number(String(d.getFullYear())+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'));
    var it=S[seed%S.length]; var a=document.getElementById('gsToday'); if(!a||!it) return;
    a.setAttribute('href','${R}gushi/'+it.slug+'/');
    document.getElementById('gsTodayTitle').textContent=it.title;
    document.getElementById('gsTodayHook').textContent=it.hook;
    document.getElementById('gsTodayMeta').textContent=it.era+' · 约 '+it.m+' 分钟 · 点开读今天这篇 ›';
    var k=a.querySelector('.gs-kind'); if(k){ k.className='gs-kind gs-kind-'+it.kcls; k.textContent=it.kind; }
  }catch(e){}
})();
</script>`;
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'CollectionPage',
    name: '故事馆：读故事，认成语', description: `积累馆故事馆：${c.stories} 篇成语故事、历史典故、神话寓言与古典小说片段，${c.trails} 条阅读路线。`,
    url: SITE.origin + '/gushi/', isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.origin + '/' },
    hasPart: g.trails.map(t => ({ '@type': 'ItemList', name: t.title, url: SITE.origin + '/gushi/lu/' + t.id + '/' })),
  };
  return pageMeta('故事馆：读故事，认成语', `故事馆收录 ${c.stories} 篇成语故事、历史典故、神话寓言与古典小说片段，配出处原文、小问答与 ${c.trails} 条阅读路线，适合 7–12 岁孩子自主阅读。`, 'gushi/', 1, 'page-gushi page-gushi-home', hero, content, jsonld, script);
}

/* ───────────────────────── 故事卡片 / 列表页 ───────────────────────── */
function storyCard(s, R) {
  const first = (s.chengyu || []).find(c => c.role === 'primary');
  return `<a class="gs-story-card" href="${R}gushi/${esc(s.slug)}/" data-kind="${esc(s.kind)}" data-era="${esc(s.era)}" data-themes="${esc((s.themes || []).join(' '))}" data-text="${esc([s.title, s.hook, s.kind, s.era, s.source.workTitle, ...(s.figureRefs || []).map(f => f.name), ...(s.chengyu || []).map(c => c.word)].join(' ').toLowerCase())}">
    <div class="gs-card-top">${kindBadge(s.kind)}<span class="gs-dot">·</span><span>${esc(s.era)}</span>${s.trail ? '<span class="gs-on-trail">路线</span>' : ''}</div>
    <b>${esc(s.title)}</b>
    <p>${esc(s.hook)}</p>
    <div class="gs-card-foot">${first ? `<span class="gs-cy-tag">${esc(first.word)}</span>` : ''}<em>约 ${s.readingMinutes} 分钟</em></div>
  </a>`;
}

function allStoriesPage(g) {
  const R = rel(2);
  const c = g.counts;
  const kindBtns = KIND_ORDER.map(k => `<button type="button" class="cf-btn gs-fbtn" data-gs-kind="${esc(k)}">${esc(k)}<span>${g.stories.filter(s => s.kind === k).length}</span></button>`).join('');
  const eras = [...new Set(g.stories.map(s => s.era))].sort((a, b) => {
    const ia = ERA_ORDER.indexOf(a), ib = ERA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'zh');
  });
  const eraOpts = eras.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
  const themeOpts = g.themes.map(t => `<option value="${esc(t.id)}">${esc(t.name)}（${t.storyCount}）</option>`).join('');
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>全部故事</span></nav>
    <span class="hero-kicker">故事馆 · 全部故事</span>
    <h1>全部 ${c.stories} 篇故事</h1>
    <p class="hero-sub">按来源、时代、主题筛选，或者直接搜故事名、人物、成语、典籍。</p>
    <div class="hero-hot"><a href="${R}gushi/lu/">按路线读</a><a href="${R}gushi/renwu/">人物档案</a><a href="${R}gushi/shu/">典籍书架</a><a href="${R}gushi/shidai/">时代地图</a></div>
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-all">
    <div class="gs-tools">
      <div class="gs-filter-row"><span class="gs-filter-label">来源</span><div class="cat-filters gs-kind-filter"><button type="button" class="cf-btn gs-fbtn on" data-gs-kind="">全部</button>${kindBtns}</div></div>
      <div class="gs-filter-row gs-filter-selects">
        <label>时代 <select id="gsEra"><option value="">全部时代</option>${eraOpts}</select></label>
        <label>主题 <select id="gsTheme"><option value="">全部主题</option>${themeOpts}</select></label>
        <input id="gsSearch" class="cat-search" type="search" placeholder="搜故事、人物、成语、典籍…" aria-label="搜故事">
        <button type="button" id="gsClear" class="cf-btn gs-clear">清空筛选</button>
        <em class="cat-count" id="gsCount">共 ${c.stories} 篇</em>
      </div>
    </div>
    <div class="gs-story-grid" id="gsGrid">${g.stories.map(s => storyCard(s, R)).join('')}</div>
    <p class="cat-empty" id="gsEmpty" hidden>没有找到，换个关键词或清空筛选试试。</p>
    <p class="gs-tip">想看完整的关系网？可以顺着每篇故事底部的“接着读”，或者从<a href="${R}gushi/shidai/">时代地图</a>进入。已读进度只保存在当前设备的浏览器里。</p>
  </div>`;
  const script = `<script>
(function(){
  var grid=document.getElementById('gsGrid'); if(!grid) return;
  var cards=[].slice.call(grid.querySelectorAll('.gs-story-card'));
  var kindBtns=[].slice.call(document.querySelectorAll('[data-gs-kind]'));
  var eraSel=document.getElementById('gsEra'), themeSel=document.getElementById('gsTheme'), qInput=document.getElementById('gsSearch');
  var countEl=document.getElementById('gsCount'), emptyEl=document.getElementById('gsEmpty'), clearBtn=document.getElementById('gsClear');
  var state={kind:'',era:'',theme:'',q:''};
  try{var sp=new URLSearchParams(location.search); state.kind=sp.get('kind')||''; state.theme=sp.get('theme')||''; state.era=sp.get('era')||''; state.q=sp.get('q')||'';}catch(e){}
  if(state.kind && !kindBtns.some(function(b){return b.getAttribute('data-gs-kind')===state.kind;})) state.kind='';
  kindBtns.forEach(function(b){ b.classList.toggle('on', (b.getAttribute('data-gs-kind')||'')===state.kind); });
  if(eraSel) eraSel.value=state.era; if(themeSel) themeSel.value=state.theme; if(qInput) qInput.value=state.q;
  function apply(){
    var q=state.q.trim().toLowerCase(), n=0;
    cards.forEach(function(c){
      var ok=(!state.kind||c.getAttribute('data-kind')===state.kind)&&(!state.era||c.getAttribute('data-era')===state.era)&&(!state.theme||(' '+c.getAttribute('data-themes')+' ').indexOf(' '+state.theme+' ')>=0)&&(!q||c.getAttribute('data-text').indexOf(q)>=0);
      c.hidden=!ok; if(ok)n++;
    });
    if(countEl) countEl.textContent='显示 '+n+' / '+cards.length+' 篇';
    if(emptyEl) emptyEl.hidden=n>0;
  }
  kindBtns.forEach(function(b){ b.addEventListener('click',function(){ state.kind=b.getAttribute('data-gs-kind')||''; kindBtns.forEach(function(x){x.classList.toggle('on', x===b);}); apply(); }); });
  if(eraSel) eraSel.addEventListener('change',function(){ state.era=eraSel.value; apply(); });
  if(themeSel) themeSel.addEventListener('change',function(){ state.theme=themeSel.value; apply(); });
  if(qInput) qInput.addEventListener('input',function(){ state.q=qInput.value; apply(); });
  if(clearBtn) clearBtn.addEventListener('click',function(){ state={kind:'',era:'',theme:'',q:''}; kindBtns.forEach(function(x){x.classList.toggle('on', !x.getAttribute('data-gs-kind'));}); if(eraSel)eraSel.value=''; if(themeSel)themeSel.value=''; if(qInput)qInput.value=''; apply(); });
  apply();
})();
</script>`;
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 全部故事',
    description: `${c.stories} 篇成语故事、历史典故、神话寓言与古典小说片段。`,
    url: SITE.origin + '/gushi/quanbu/', isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.origin + '/' },
    mainEntity: { '@type': 'ItemList', numberOfItems: c.stories, itemListElement: g.stories.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.title, url: SITE.origin + '/gushi/' + s.slug + '/' })) },
  };
  return pageMeta(`全部故事（${c.stories} 篇）`, `浏览故事馆全部 ${c.stories} 篇故事，按来源、时代、主题筛选，每篇配出处原文、小问答与接着读。`, 'gushi/quanbu/', 2, 'page-gushi page-gushi-list', hero, content, jsonld, script);
}

/* ───────────────────────── 故事详情页 ───────────────────────── */
function recommendationsFor(s, g) {
  const bySlug = storyBySlugMap(g);
  const recs = [], used = new Set();
  if (s.trail) {
    const tr = g.trails.find(t => t.id === s.trail.id);
    if (tr) {
      const i = tr.stepSlugs.indexOf(s.slug);
      if (i >= 0 && i < tr.stepSlugs.length - 1) {
        const next = tr.stepsResolved[i + 1], ns = bySlug.get(next.slug);
        if (ns) {
          recs.push({ href: `${ns.slug}/`, badge: '路线下一站', title: ns.title, note: `为什么读这篇：${next.why}` });
          used.add(ns.slug);
        }
      } else if (i === tr.stepSlugs.length - 1) {
        recs.push({ href: `lu/${tr.id}/`, badge: '路线收束', title: `回看《${tr.title}》`, note: `走完最后一站，回到路线页看看回顾与思考题。` });
      }
    }
  }
  for (const r of s.relations || []) {
    if (recs.length >= 3) break;
    if (used.has(r.target)) continue;
    const t = bySlug.get(r.target);
    if (!t) continue;
    recs.push({ href: `${t.slug}/`, badge: REL_LABELS[r.type] || '接着读', title: t.title, note: `${r.label}：${r.reason}` });
    used.add(r.target);
  }
  return recs.slice(0, 3);
}

function storyDetailPage(s, g, idx) {
  const R = rel(2);
  const bySlug = storyBySlugMap(g);
  const prev = g.stories[idx - 1], next = g.stories[idx + 1];
  const trail = s.trail ? g.trails.find(t => t.id === s.trail.id) : null;
  const trailNote = trail
    ? `<p class="gs-route-note">本文属于阅读路线 <a href="${R}gushi/lu/${esc(trail.id)}/">《${esc(trail.title)}》</a> · 第 ${s.trail.order + 1} 站 / 共 ${trail.steps.length} 站</p>`
    : '';
  const hero = `<section class="gs-hero gs-hero-story"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/quanbu/">全部故事</a> › <span>${esc(s.title)}</span></nav>
    <div class="gs-card-top">${kindBadge(s.kind)}<span class="gs-dot">·</span><span>${esc(s.era)}</span><span class="gs-dot">·</span><span>约 ${s.readingMinutes} 分钟</span><span class="gs-dot">·</span><span>${esc(s.ageRange)}</span></div>
    <h1>${esc(s.title)}</h1>
    <p class="gs-hook">${esc(s.hook)}</p>
    ${trailNote}
  </div></section>`;

  const scenesHtml = s.scenes.map((sc, i) => `<section class="gs-scene">
    <h2><span class="gs-scene-no">${i + 1}</span>${esc(sc.title)}</h2>
    <p>${esc(sc.text)}</p>
  </section>`).join('');

  const source = s.source;
  const extra = (source.extraQuotes || []).map(q => `<blockquote class="gs-quote-extra">${esc(q)}</blockquote>`).join('');
  const srcBlock = `<section class="gs-card gs-source">
    <h2>出处原文</h2>
    <blockquote class="gs-quote-main">${esc(source.quote)}<cite>——${esc(srcLabel(s))}</cite></blockquote>
    ${extra}
    <p class="gs-note">${esc(source.note)}</p>
    <p class="gs-src-line">出自：<b>${esc(source.workTitle || '')}</b> · ${esc(source.chapter)}${source.url ? ` · <a href="${esc(source.url)}" target="_blank" rel="noopener">查看公版原文</a>` : ''}</p>
  </section>`;

  const variants = (s.sourceVariants || []).length
    ? `<details class="gs-variants"><summary>多知道一点（不同记载与流传）</summary><ul>${s.sourceVariants.map(v => `<li>${esc(v)}</li>`).join('')}</ul></details>` : '';
  const truthBlock = `<section class="gs-card gs-truth">
    <h2>这是真的吗？</h2>
    <p><b>先说结论：</b>${esc(s.truthNote)}</p>
    <p><b>再辨一辨：</b>${esc(s.compareNote)}</p>
    ${variants}
  </section>`;

  const cyBlock = (s.chengyu || []).length ? `<section class="gs-card gs-chengyu">
    <h2>故事里的成语</h2>
    <div class="gs-cy-list">${[...s.chengyu].sort((a, b) => (a.role === 'primary' ? -1 : 0) - (b.role === 'primary' ? -1 : 0)).map(c => `<div class="gs-cy ${c.role === 'primary' ? 'is-primary' : ''}">
      <div class="gs-cy-head"><a href="${R}chengyu/${esc(c.wordId)}/">${esc(c.word)}</a><em>${esc(c.pinyin || '')}</em><span class="gs-role">${c.role === 'primary' ? '本篇核心成语' : '同段顺带认识'}</span></div>
      <blockquote>${esc(c.quote)}</blockquote>
      <p>${esc(c.note)}</p>
    </div>`).join('')}</div>
  </section>` : '';

  const figBlock = (s.figureIds || []).length ? `<section class="gs-card gs-figures">
    <h2>故事里的人物</h2>
    <div class="gs-figure-grid">${s.figureIds.map(fid => {
      const f = g.figures.find(x => x.id === fid);
      if (!f) return '';
      const inner = `<span class="gs-figure-type">${esc(FIGURE_TYPE[f.figureType] || '人物')}</span><b>${esc(f.name)}</b><i>${esc(f.oneLine)}</i><em>${f.storyCount >= g.pageThreshold ? '看人物档案 ›' : '收录在 1 篇故事'}</em>`;
      return f.storyCount >= g.pageThreshold
        ? `<a class="gs-figure" href="${R}gushi/renwu/${esc(f.id)}/">${inner}</a>`
        : `<div class="gs-figure is-single">${inner}</div>`;
    }).join('')}</div>
  </section>` : '';

  const quizBlock = (s.quiz || []).length ? `<section class="gs-card gs-quiz">
    <h2>小问答 · 你读懂了吗</h2>
    <p class="gs-quiz-lead">点一个答案试试，答对了会看到解析。</p>
    ${s.quiz.map((q, qi) => `<div class="gs-quiz-item" data-gs-quiz data-answer="${q.answer}">
      <p class="gs-quiz-q"><b>${qi + 1}.</b> ${esc(q.q)}</p>
      <div class="gs-quiz-opts">${q.options.map((o, oi) => `<button type="button" class="gs-opt" data-opt="${oi}">${esc(o)}</button>`).join('')}</div>
      <p class="gs-quiz-feedback" aria-live="polite"></p>
      <p class="gs-quiz-explain" hidden><b>解析：</b>${esc(q.explain)}</p>
    </div>`).join('')}
  </section>` : '';

  const recs = recommendationsFor(s, g);
  const recBlock = `<section class="gs-recs">
    <h2>接着往下读</h2>
    <div class="gs-rec-grid">${recs.map(r => `<a class="gs-rec" href="${R}gushi/${esc(r.href)}">
      <span class="gs-rec-badge">${esc(r.badge)}</span><b>${esc(r.title)}</b><p>${esc(r.note)}</p><em>接着读 ›</em>
    </a>`).join('')}</div>
  </section>`;

  const extSeen = new Set();
  const extLinks = [];
  for (const wid of s.workIds || []) {
    const w = (g.works || []).find(x => x.id === wid);
    if (!w) continue;
    if (w.classicsGuideId && !extSeen.has('c:' + w.classicsGuideId)) {
      extSeen.add('c:' + w.classicsGuideId);
      extLinks.push({ href: `https://k12.diuci.com/classics/${w.classicsGuideId}.html`, label: `名著导读《${w.title}》` });
    }
    for (const nid of w.literatureNodeIds || []) {
      if (extSeen.has('l:' + nid)) continue;
      extSeen.add('l:' + nid);
      extLinks.push({ href: `https://k12.diuci.com/literature/${nid}.html`, label: `文学史里的《${w.title}》` });
    }
  }
  const extBlock = extLinks.length ? `<section class="gs-card gs-ext">
    <h2>想读得更深？</h2>
    <p>这篇故事在学语文里还有延伸阅读：</p>
    <div class="gs-ext-links">${extLinks.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} →</a>`).join('')}</div>
  </section>` : '';

  const content = `<div class="wrap gs-wrap gs-wrap-narrow">
    <article class="gs-article">
      <div class="gs-story">${scenesHtml}</div>
      ${srcBlock}
      ${truthBlock}
      ${cyBlock}
      ${figBlock}
      ${quizBlock}
      ${recBlock}
      ${extBlock}
      <p class="gs-rights">来源与许可：${esc(s.license)} · 原文属公版；白话故事、导读与问答为本站原创（CC BY 4.0）。最后审校：${esc(s.reviewedAt)}。阅读进度与已读标记只保存在当前设备的浏览器里。</p>
    </article>
    <nav class="cd-nav gs-prevnext">${prev ? `<a href="${R}gushi/${esc(prev.slug)}/" title="${esc(prev.title)}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="${R}gushi/${esc(next.slug)}/" title="${esc(next.title)}">${esc(next.title)} →</a>` : '<span></span>'}</nav>
    <p class="cd-back"><a href="${R}gushi/quanbu/">← 返回全部故事</a> · <a href="${R}gushi/">回故事馆首页</a></p>
  </div>`;

  const script = `<script>
(function(){
  document.querySelectorAll('[data-gs-quiz]').forEach(function(item){
    var ans=Number(item.getAttribute('data-answer'));
    var btns=[].slice.call(item.querySelectorAll('[data-opt]'));
    var ex=item.querySelector('.gs-quiz-explain'), fb=item.querySelector('.gs-quiz-feedback');
    btns.forEach(function(b){ b.addEventListener('click',function(){
      if(item.classList.contains('done')) return;
      var i=Number(b.getAttribute('data-opt'));
      if(i===ans){ item.classList.add('done'); b.classList.add('is-ok'); btns.forEach(function(x){x.disabled=true;}); if(fb) fb.textContent='答对了！'; if(ex) ex.hidden=false; }
      else { b.classList.add('is-bad'); b.disabled=true; if(fb) fb.textContent='再想一想，换一个试试。'; }
    }); });
  });
  try{var k='${READ_KEY}',a=JSON.parse(localStorage.getItem(k)||'[]'); if(!Array.isArray(a))a=[]; if(a.indexOf(${JSON.stringify(s.slug)})<0){a.push(${JSON.stringify(s.slug)}); localStorage.setItem(k,JSON.stringify(a.slice(-300)));}}catch(e){}
})();
</script>`;
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'LearningResource',
    name: s.title, description: s.hook, inLanguage: 'zh-CN', educationalLevel: s.ageRange,
    url: SITE.origin + '/gushi/' + s.slug + '/',
    isPartOf: { '@type': 'CollectionPage', name: '故事馆', url: SITE.origin + '/gushi/' },
    about: s.topics, citation: srcLabel(s),
    learningResourceType: '故事阅读', typicalAgeRange: s.ageRange,
  };
  return pageMeta(`${s.title}`, `${s.hook} 出处：${srcLabel(s)}。${s.kind}，附原文、真假提示与小问答。`, `gushi/${s.slug}/`, 2, 'page-gushi page-gushi-detail', hero, content, jsonld, script);
}

/* ───────────────────────── 路线页 ───────────────────────── */
function trailCard(t, g, R) {
  const bySlug = storyBySlugMap(g);
  const steps = t.stepsResolved.map((st, i) => storyBySlugMap(g).get(st.slug)).filter(Boolean);
  return `<a class="gs-trail-card" href="${R}gushi/lu/${esc(t.id)}/">
    <b>${esc(t.title)}</b><i>${esc(t.subtitle)}</i>
    <div class="gs-trail-steps">${t.stepsResolved.map((st, k) => `<span>${k + 1}. ${esc(st.title)}</span>`).join('')}</div>
    <em>${t.steps.length} 站 · 约 ${minutesOf(steps)} 分钟 · 走这条路线 ›</em>
  </a>`;
}

function trailsIndexPage(g) {
  const R = rel(2);
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>阅读路线</span></nav>
    <span class="hero-kicker">故事馆 · 阅读路线</span>
    <h1>顺着路线读</h1>
    <p class="hero-sub">${g.trails.length} 条路线，把同一段历史、同一部书、同一种主题的故事串起来。按顺序读，每一站都有“为什么读这篇”。</p>
    <div class="hero-hot"><a href="${R}gushi/">故事馆首页</a><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/shidai/">时代地图</a></div>
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-all">
    <div class="gs-trail-grid gs-trail-grid-all">${g.trails.map(t => trailCard(t, g, R)).join('')}</div>
    <p class="gs-tip">路线进度只记录在本机浏览器里，换一台设备不会同步。每读完一篇故事，会自动记在当前设备上。</p>
  </div>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 阅读路线', url: SITE.origin + '/gushi/lu/' };
  return pageMeta('阅读路线', `故事馆 ${g.trails.length} 条主题阅读路线：战国风云、楚汉相争、三国史书与演义、世说新语、古文名篇、上古神话与诸子寓言。`, 'gushi/lu/', 2, 'page-gushi page-gushi-list', hero, content, jsonld);
}

function trailDetailPage(t, g) {
  const R = rel(3);
  const bySlug = storyBySlugMap(g);
  const steps = t.stepsResolved.map(st => ({ ...st, story: bySlug.get(st.slug) })).filter(x => x.story);
  const totalMin = minutesOf(steps.map(x => x.story));
  const hero = `<section class="gs-hero gs-hero-story"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/lu/">阅读路线</a> › <span>${esc(t.title)}</span></nav>
    <span class="hero-kicker">阅读路线 · ${steps.length} 站</span>
    <h1>${esc(t.title)}</h1>
    <p class="gs-hook">${esc(t.subtitle)}</p>
    <p class="gs-trail-intro">${esc(t.intro)}</p>
    <p class="gs-meta-line">共 ${steps.length} 站 · 约 ${totalMin} 分钟 · 按顺序读效果最好</p>
  </div></section>`;
  const stepHtml = steps.map((x, i) => {
    const s = x.story;
    return `<li class="gs-trail-step" data-step="${esc(s.slug)}">
      <div class="gs-step-no" aria-hidden="true">${i + 1}</div>
      <div class="gs-step-body">
        <div class="gs-card-top">${kindBadge(s.kind)}<span class="gs-dot">·</span><span>${esc(s.era)}</span><span class="gs-dot">·</span><span>约 ${s.readingMinutes} 分钟</span><span class="gs-step-read" hidden>本机已读</span></div>
        <h2><a href="${R}gushi/${esc(s.slug)}/">${esc(s.title)}</a></h2>
        <p class="gs-step-hook">${esc(s.hook)}</p>
        <p class="gs-step-why"><b>为什么读这篇：</b>${esc(x.why)}</p>
        <a class="gs-step-go" href="${R}gushi/${esc(s.slug)}/">读这一篇 ›</a>
      </div>
    </li>`;
  }).join('');
  const content = `<div class="wrap gs-wrap gs-wrap-narrow">
    <section class="gs-progress" aria-label="本机阅读进度">
      <div class="gs-progress-head"><b>本机阅读进度</b><span id="gsProgressText">已读 0 / ${steps.length} 站</span></div>
      <div class="gs-progress-bar"><span id="gsProgressBar" style="width:0%"></span></div>
      <p class="gs-progress-note">进度只保存在这台设备的浏览器里，不上传、不需要登录。<button type="button" id="gsProgressClear" class="gs-linkbtn">清空本机进度</button></p>
    </section>
    <ol class="gs-trail-steps-list">${stepHtml}</ol>
    <section class="gs-closing">
      <h2>读完整条路线，停下来想一想</h2>
      <ul>${t.closing.recap.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="gs-closing-q"><b>想一想：</b>${esc(t.closing.question)}</p>
      <p class="gs-closing-tip">可以把答案写在纸上，或者讲给家人听；不用提交到任何地方。</p>
    </section>
    <nav class="cd-nav gs-prevnext"><a href="${R}gushi/lu/">← 全部路线</a><a href="${R}gushi/quanbu/">去全部故事 →</a></nav>
  </div>`;
  const script = `<script>
(function(){
  var KEY='${READ_KEY}', STEP=${JSON.stringify(steps.map(x => x.story.slug)).replace(/</g, '\\u003c')};
  var read=[]; try{read=JSON.parse(localStorage.getItem(KEY)||'[]'); if(!Array.isArray(read))read=[];}catch(e){read=[];}
  var items=[].slice.call(document.querySelectorAll('.gs-trail-step'));
  function render(){
    var n=0;
    items.forEach(function(li){ var slug=li.getAttribute('data-step'), ok=read.indexOf(slug)>=0; li.classList.toggle('is-read', ok); var m=li.querySelector('.gs-step-read'); if(m) m.hidden=!ok; if(ok)n++; });
    var tx=document.getElementById('gsProgressText'), bar=document.getElementById('gsProgressBar');
    if(tx) tx.textContent='已读 '+n+' / '+items.length+' 站'; if(bar) bar.style.width=(items.length?Math.round(n*100/items.length):0)+'%';
  }
  var clear=document.getElementById('gsProgressClear');
  if(clear) clear.addEventListener('click',function(){ try{ localStorage.removeItem(KEY); }catch(e){} read=[]; render(); });
  render();
})();
</script>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'ItemList', name: t.title, description: t.intro, numberOfItems: steps.length, url: SITE.origin + '/gushi/lu/' + t.id + '/', itemListElement: steps.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.story.title, url: SITE.origin + '/gushi/' + x.story.slug + '/' })) };
  return pageMeta(`阅读路线：${t.title}`, `${t.subtitle}。${t.intro}`, `gushi/lu/${t.id}/`, 3, 'page-gushi page-gushi-trail', hero, content, jsonld, script);
}

/* ───────────────────────── 人物 / 典籍 / 时代 ───────────────────────── */
function peopleIndexPage(g) {
  const R = rel(2);
  const bySlug = storyBySlugMap(g);
  const sorted = [...g.figures].sort((a, b) => b.storyCount - a.storyCount || a.name.localeCompare(b.name, 'zh'));
  const cards = sorted.map(f => {
    const hasPage = f.storyCount >= g.pageThreshold;
    const inner = `<div class="gs-card-top"><span class="gs-kind gs-kind-${f.figureType === 'historical' ? 'history' : f.figureType === 'legend' ? 'myth' : 'novel'}">${esc(FIGURE_TYPE[f.figureType] || '人物')}</span><span class="gs-dot">·</span><span>${esc(f.era)}</span></div>
      <b>${esc(f.name)}</b><p>${esc(f.oneLine)}</p><em>${hasPage ? `出现在 ${f.storyCount} 篇故事里 · 看人物档案 ›` : `收录在《${esc(bySlug.get(f.storySlugs[0])?.title || '')}》`}</em>`;
    return hasPage ? `<a class="gs-figure gs-figure-card" href="${R}gushi/renwu/${esc(f.id)}/">${inner}</a>` : `<div class="gs-figure gs-figure-card is-single">${inner}</div>`;
  }).join('');
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>人物档案</span></nav>
    <span class="hero-kicker">故事馆 · 人物档案</span>
    <h1>故事里的人物</h1>
    <p class="hero-sub">${g.figures.length} 位人物，其中 ${g.figures.filter(f => f.storyCount >= g.pageThreshold).length} 位出现在 2 篇以上故事里，单独成页，方便顺着同一个人物读下去。</p>
    <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/shu/">典籍书架</a><a href="${R}gushi/shidai/">时代地图</a></div>
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-all"><div class="gs-figure-grid gs-figure-grid-all">${cards}</div></div>`;
  return pageMeta('人物档案', `故事馆 ${g.figures.length} 位人物：蔺相如、项羽、刘邦、刘备、诸葛亮、曹操等，按人物串起相关故事。`, 'gushi/renwu/', 2, 'page-gushi page-gushi-list', hero, content, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 人物档案', url: SITE.origin + '/gushi/renwu/' });
}

function figureDetailPage(f, g) {
  const R = rel(3);
  const bySlug = storyBySlugMap(g);
  const stories = f.storySlugs.map(slug => bySlug.get(slug)).filter(Boolean);
  const co = new Map();
  for (const s of stories) for (const fid of s.figureIds || []) if (fid !== f.id) co.set(fid, (co.get(fid) || 0) + 1);
  const coFigs = [...co.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => g.figures.find(x => x.id === id)).filter(x => x && x.storyCount >= g.pageThreshold);
  const hero = `<section class="gs-hero gs-hero-story"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/renwu/">人物档案</a> › <span>${esc(f.name)}</span></nav>
    <span class="hero-kicker">${esc(FIGURE_TYPE[f.figureType] || '人物')} · ${esc(f.era)}</span>
    <h1>${esc(f.name)}</h1>
    <p class="gs-hook">${esc(f.oneLine)}</p>
    ${(f.aliases || []).length ? `<p class="gs-meta-line">又称：${esc(f.aliases.join('、'))}</p>` : ''}
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-wrap-narrow">
    <section class="gs-card"><h2>人物小档案</h2><dl class="gs-dl"><dt>身份</dt><dd>${esc(FIGURE_TYPE[f.figureType] || '人物')}</dd><dt>时代</dt><dd>${esc(f.era)}</dd><dt>文献依据</dt><dd>${esc(f.sourceNote)}</dd></dl><p>${esc(f.oneLine)}</p></section>
    <section class="gs-recs"><h2>出现在这些故事里</h2><div class="gs-story-grid gs-story-grid-2">${stories.map(s => storyCard(s, R)).join('')}</div></section>
    ${coFigs.length ? `<section class="gs-card"><h2>同场人物</h2><div class="gs-theme-cloud">${coFigs.map(x => `<a class="gs-theme-chip" href="${R}gushi/renwu/${esc(x.id)}/">${esc(x.name)}<span>${x.storyCount}</span></a>`).join('')}</div></section>` : ''}
    <p class="gs-rights">说明：人物身份区分史书人物、神话传说人物与小说/寓言人物；神话与小说人物不是历史人物。阅读顺序可参考相关故事中的“接着读”。</p>
    <nav class="cd-nav gs-prevnext"><a href="${R}gushi/renwu/">← 全部人物</a><a href="${R}gushi/quanbu/">去全部故事 →</a></nav>
  </div>`;
  return pageMeta(`${f.name} · 人物档案`, `${f.name}，${FIGURE_TYPE[f.figureType] || '人物'}，${f.era}。${f.oneLine} 出现在 ${f.storyCount} 篇故事中。`, `gushi/renwu/${f.id}/`, 3, 'page-gushi page-gushi-profile', hero, content, { '@context': 'https://schema.org', '@type': 'ProfilePage', name: f.name, description: f.oneLine, url: SITE.origin + '/gushi/renwu/' + f.id + '/' });
}

function worksIndexPage(g) {
  const R = rel(2);
  const bySlug = storyBySlugMap(g);
  const sorted = [...g.works].sort((a, b) => b.storyCount - a.storyCount || a.title.localeCompare(b.title, 'zh'));
  const cards = sorted.map(w => {
    const hasPage = w.storyCount >= g.pageThreshold;
    const inner = `<div class="gs-card-top"><span class="gs-kind gs-kind-${w.workType === '史书' ? 'history' : w.workType === '诸子' ? 'fable' : w.workType === '笔记小说' ? 'note' : w.workType === '古典小说' ? 'novel' : w.workType === '诗文' ? 'prose' : 'myth'}">${esc(w.workType)}</span><span class="gs-dot">·</span><span>${esc(w.era)}</span></div>
      <b>${esc(w.title)}</b><p>${esc(w.oneLine)}</p><em>${hasPage ? `关联 ${w.storyCount} 篇故事 · 打开典籍档案 ›` : `收录在《${esc(bySlug.get(w.storySlugs[0])?.title || '')}》`}</em>`;
    return hasPage ? `<a class="gs-figure gs-figure-card" href="${R}gushi/shu/${esc(w.id)}/">${inner}</a>` : `<div class="gs-figure gs-figure-card is-single">${inner}</div>`;
  }).join('');
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>典籍书架</span></nav>
    <span class="hero-kicker">故事馆 · 典籍书架</span>
    <h1>故事出自哪些书</h1>
    <p class="hero-sub">${g.works.length} 部典籍与诗文别集。${g.works.filter(w => w.storyCount >= g.pageThreshold).length} 部关联 2 篇以上故事，单独成页；其余在故事页的“出处原文”里出现。</p>
    <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/renwu/">人物档案</a><a href="${R}gushi/shidai/">时代地图</a></div>
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-all"><div class="gs-figure-grid gs-figure-grid-all">${cards}</div></div>`;
  return pageMeta('典籍书架', `故事馆 ${g.works.length} 部典籍：《史记》《世说新语》《三国志》《山海经》《列子》《吕氏春秋》等，附作者、时代与关联故事。`, 'gushi/shu/', 2, 'page-gushi page-gushi-list', hero, content, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 典籍书架', url: SITE.origin + '/gushi/shu/' });
}

function workDetailPage(w, g) {
  const R = rel(3);
  const bySlug = storyBySlugMap(g);
  const stories = w.storySlugs.map(slug => bySlug.get(slug)).filter(Boolean);
  const hero = `<section class="gs-hero gs-hero-story"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/shu/">典籍书架</a> › <span>${esc(w.title)}</span></nav>
    <span class="hero-kicker">${esc(w.workType)} · ${esc(w.era)}</span>
    <h1>${esc(w.title)}</h1>
    <p class="gs-hook">${esc(w.oneLine)}</p>
    <p class="gs-meta-line">${esc(w.author)} · ${esc(w.era)} · 关联 ${w.storyCount} 篇故事</p>
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-wrap-narrow">
    <section class="gs-card"><h2>典籍小档案</h2><dl class="gs-dl"><dt>书名</dt><dd>${esc(w.title)}</dd><dt>类别</dt><dd>${esc(w.workType)}</dd><dt>作者</dt><dd>${esc(w.author)}</dd><dt>时代</dt><dd>${esc(w.era)}</dd></dl><p>${esc(w.oneLine)}</p>${w.sourceUrl ? `<p class="gs-src-line"><a href="${esc(w.sourceUrl)}" target="_blank" rel="noopener">查看公版原文（维基文库）</a></p>` : ''}</section>
    <section class="gs-recs"><h2>出自这部书的（或在书中留名）故事</h2><div class="gs-story-grid gs-story-grid-2">${stories.map(s => storyCard(s, R)).join('')}</div></section>
    <p class="gs-rights">说明：古籍原文属公版；白话故事、导读与问答为本站原创。读史书时请留意原文正文与后代注引材料的区别（如《三国志》裴松之注）。</p>
    <nav class="cd-nav gs-prevnext"><a href="${R}gushi/shu/">← 全部典籍</a><a href="${R}gushi/quanbu/">去全部故事 →</a></nav>
  </div>`;
  return pageMeta(`${w.title} · 典籍档案`, `${w.title}，${w.author}，${w.era}。${w.oneLine} 关联 ${w.storyCount} 篇故事。`, `gushi/shu/${w.id}/`, 3, 'page-gushi page-gushi-profile', hero, content, { '@context': 'https://schema.org', '@type': 'WebPage', name: `${w.title} · 典籍档案`, description: w.oneLine, url: SITE.origin + '/gushi/shu/' + w.id + '/' });
}

function eraPage(g) {
  const R = rel(2);
  const groups = new Map();
  for (const s of g.stories) {
    if (!groups.has(s.era)) groups.set(s.era, []);
    groups.get(s.era).push(s);
  }
  const eras = [...groups.keys()].sort((a, b) => {
    const ia = ERA_ORDER.indexOf(a), ib = ERA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'zh');
  });
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>时代地图</span></nav>
    <span class="hero-kicker">故事馆 · 时代地图</span>
    <h1>沿着时代读故事</h1>
    <p class="hero-sub">从上古神话到北宋古文，按故事的时代标签排成一张地图。时代是故事主要背景的粗略标注，神话小说不等于历史时代。</p>
    <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/lu/">阅读路线</a><a href="${R}gushi/shu/">典籍书架</a></div>
  </div></section>`;
  const blocks = eras.map(era => `<section class="gs-era">
    <div class="gs-era-head"><span class="gs-era-dot"></span><h2>${esc(era)}<small>${groups.get(era).length} 篇</small></h2><p>${esc(ERA_DESC[era] || '相关故事。')}</p></div>
    <div class="gs-story-grid gs-story-grid-3">${groups.get(era).map(s => storyCard(s, R)).join('')}</div>
  </section>`).join('');
  const content = `<div class="wrap gs-wrap gs-all"><div class="gs-era-line">${blocks}</div></div>`;
  return pageMeta('时代地图', `故事馆时代地图：从上古、先秦、战国、秦末汉初、三国到唐、北宋，按时代标签浏览全部故事。`, 'gushi/shidai/', 2, 'page-gushi page-gushi-list', hero, content, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 时代地图', url: SITE.origin + '/gushi/shidai/' });
}

/* ───────────────────────── 汇总输出 ───────────────────────── */
export function buildGushi(g) {
  const pages = [];
  const add = (relPath, html) => pages.push({ rel: relPath, html });
  add('gushi/index.html', homePage(g));
  add('gushi/quanbu/index.html', allStoriesPage(g));
  g.stories.forEach((s, i) => add(`gushi/${s.slug}/index.html`, storyDetailPage(s, g, i)));
  add('gushi/lu/index.html', trailsIndexPage(g));
  g.trails.forEach(t => add(`gushi/lu/${t.id}/index.html`, trailDetailPage(t, g)));
  add('gushi/renwu/index.html', peopleIndexPage(g));
  g.figures.filter(f => f.storyCount >= g.pageThreshold).forEach(f => add(`gushi/renwu/${f.id}/index.html`, figureDetailPage(f, g)));
  add('gushi/shu/index.html', worksIndexPage(g));
  g.works.filter(w => w.storyCount >= g.pageThreshold).forEach(w => add(`gushi/shu/${w.id}/index.html`, workDetailPage(w, g)));
  add('gushi/shidai/index.html', eraPage(g));
  return pages;
}

export function gushiPageRels(g) {
  return buildGushi(g).map(p => p.rel);
}