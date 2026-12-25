// 阶段 4 · 积累馆新品类页面：歇后语 / 成语典故 / 名言警句 / 对联库 / 每日好句
// 只消费内容仓派生 JSON（data/xiehouyu.json 等），输出静态列表页 + 详情页。
import fs from 'node:fs';
import path from 'node:path';
import { layout } from './templates.mjs';
import { esc } from './util.mjs';
import { SITE } from './site.config.mjs';

export function loadCategories(contentRoot) {
  const rd = f => JSON.parse(fs.readFileSync(path.join(contentRoot, 'data', f), 'utf8'));
  return {
    xiehouyu: rd('xiehouyu.json'),
    chengyu: rd('chengyu.json'),
    mingyan: rd('mingyan.json'),
    duilian: rd('duilian.json'),
    yanyu: rd('yanyu.json'),
  };
}

const CAT_META = {
  xiehouyu: {
    name: '歇后语', title: '歇后语 1500 条', kicker: '积累馆 · 歇后语',
    sub: '谐音、人物、生活、寓意四类民间歇后语，前句设喻，后句点题；附简注，可当口语与写作素材。',
    icon: '歇', desc: '歇后语 1500 条：谐音、人物、生活、寓意，附简注与出处，积累馆说好句栏目。',
  },
  chengyu: {
    name: '成语典故', title: '成语典故 1000 个', kicker: '积累馆 · 成语典故',
    sub: '1000 个常用成语：公版出处原文、自述典故故事、现代用法与自造例句。',
    icon: '成', desc: '成语典故 1000 个：出处原文、典故故事、现代用法与例句，积累馆说好句栏目。',
  },
  mingyan: {
    name: '名言警句', title: '名言警句 1000 条', kicker: '积累馆 · 名言警句',
    sub: '10 大主题共 1000 条公版名言，配主题分类与自述白话释义，适合摘抄与仿写。',
    icon: '言', desc: '名言警句 1000 条：10 大主题，公版原文与白话释义，积累馆说好句栏目。',
  },
  duilian: {
    name: '对联库', title: '对联库 500 副', kicker: '积累馆 · 对联库',
    sub: '名联与经典诗文对句，按写景、读书、励志、咏物、生活、哲理、节日分类，附出处、难度与简注。',
    icon: '联', desc: '对联库 500 副：名联与经典对句，附出处、难度与简注。',
  },
  yanyu: {
    name: '谚语与惯用语', title: '谚语与惯用语 500 条', kicker: '积累馆 · 谚语与惯用语',
    sub: '300 条公版《增广贤文》谚语 + 200 条常用惯用语，配释义、例句与来源，适合日常积累与写作。',
    icon: '谚', desc: '谚语与惯用语 500 条：谚语 300 + 惯用语 200，释义、例句与来源齐备。',
  },
};

function catCard(kind, it) {
  if (kind === 'xiehouyu') {
    return `<a class="cat-card" data-cat="${esc(it.category)}" href="${esc(it.id)}/">
      <span class="cc-tag">${esc(it.category)}</span>
      <b>${esc(it.riddle)}</b>
      <strong>—— ${esc(it.answer)}</strong>
      <i>${esc(it.note)}</i>
    </a>`;
  }
  if (kind === 'chengyu') {
    return `<a class="cat-card" data-cat="${esc(it.word.length)}" href="${esc(it.id)}/">
      <span class="cc-tag">${esc(it.pinyin)}</span>
      <b>${esc(it.word)}</b>
      <i>${esc(it.usage)}</i>
    </a>`;
  }
  if (kind === 'mingyan') {
    return `<a class="cat-card" data-cat="${esc(it.theme)}" href="${esc(it.id)}/">
      <span class="cc-tag">${esc(it.theme)}</span>
      <b>${esc(it.quote)}</b>
      <i>${esc(it.source)} · ${esc(it.paraphrase)}</i>
    </a>`;
  }
  if (kind === 'yanyu') {
    return `<a class="cat-card" data-cat="${esc(it.kind)}" href="${esc(it.id)}/">
      <span class="cc-tag">${esc(it.kind)} · ${esc(it.theme)}</span>
      <b>${esc(it.text)}</b>
      <i>${esc(it.meaning)}</i>
    </a>`;
  }
  return `<a class="cat-card" data-cat="${esc(it.category)}" href="${esc(it.id)}/">
    <span class="cc-tag">${esc(it.category)} · ${esc(it.difficulty)}</span>
    <b>${esc(it.upper)}</b>
    <strong>${esc(it.lower)}</strong>
    <i>${esc(it.note)}</i>
  </a>`;
}

function filterOptions(kind, items) {
  const vals = [];
  if (kind === 'mingyan') {
    for (const it of items) if (!vals.includes(it.theme)) vals.push(it.theme);
  } else if (kind === 'yanyu') {
    for (const it of items) if (!vals.includes(it.kind)) vals.push(it.kind);
  } else if (kind === 'chengyu') {
    return '';
  } else {
    for (const it of items) if (!vals.includes(it.category)) vals.push(it.category);
  }
  return vals.map(v => `<button type="button" class="cf-btn" data-val="${esc(v)}">${esc(v)}</button>`).join('');
}

function renderList(kind, payload) {
  const meta = CAT_META[kind];
  const items = payload.items;
  const filters = filterOptions(kind, items);
  const hero = `<section class="hero cat-hero"><div class="wrap">
    <span class="hero-kicker">${esc(meta.kicker)}</span>
    <h1>${esc(meta.title)}</h1>
    <p class="hero-sub">${esc(meta.sub)}</p>
    <div class="hero-hot"><a href="../">回好词好句</a><a href="../scenes/">全部好词好句</a><a href="https://diuci.com/search/">全站搜索</a>${kind === 'chengyu' ? '<a href="https://k12.diuci.com/zibian/">学语文 · 字词辨析</a><a href="https://k12.diuci.com/mingju">名句主题</a><a href="https://k12.diuci.com/jieqi/">二十四节气</a>' : ''}</div>
  </div></section>`;
  const content = `<div class="wrap cat-wrap">
    <div class="cat-tools">
      ${filters ? `<div class="cat-filters" data-cat-filters><button type="button" class="cf-btn on" data-val="">全部</button>${filters}</div>` : ''}
      <input class="cat-search" type="search" data-cat-search placeholder="搜${esc(meta.name)}、读音或关键词…" aria-label="搜${esc(meta.name)}">
      <em class="cat-count" data-cat-count>${items.length} 条</em>
    </div>
    <div class="cat-grid" data-cat-grid>${items.map(it => catCard(kind, it)).join('')}</div>
    <p class="cat-empty" data-cat-empty hidden>没有找到，换个关键词试试。</p>
  </div>`;
  const script = `<script>
(function(){
  var grid=document.querySelector('[data-cat-grid]'); if(!grid) return;
  var cards=[].slice.call(grid.children), count=document.querySelector('[data-cat-count]'), empty=document.querySelector('[data-cat-empty]');
  var cat='', q='';
  function apply(){
    var n=0, qq=q.trim();
    cards.forEach(function(c){ var ok=(!cat||c.getAttribute('data-cat')===cat)&&(!qq||c.textContent.indexOf(qq)>=0); c.hidden=!ok; if(ok)n++; });
    if(count) count.textContent=n+' 条'; if(empty) empty.hidden=n>0;
  }
  document.querySelectorAll('[data-cat-filters] .cf-btn').forEach(function(b){
    b.addEventListener('click', function(){ document.querySelectorAll('[data-cat-filters] .cf-btn').forEach(function(x){x.classList.remove('on');}); b.classList.add('on'); cat=b.getAttribute('data-val')||''; apply(); });
  });
  var input=document.querySelector('[data-cat-search]');
  if(input) input.addEventListener('input', function(){ q=input.value; apply(); });
})();
</script>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: meta.title, description: meta.desc,
    url: SITE.origin + '/' + kind + '/', isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.origin + '/' } };
  return layout({ depth: 1, title: meta.title, desc: meta.desc, canonical: kind + '/', bodyClass: 'page-cat', hero, content: content + script, jsonld });
}

function renderStoryLinks(it, gushi) {
  const refs = gushi?.indices?.chengyuIndex?.[it.word];
  if (!Array.isArray(refs) || !refs.length) return '';
  const stories = new Map((gushi.stories || []).map(s => [s.slug, s]));
  const items = refs.map(r => {
    const s = stories.get(r.slug);
    if (!s) return '';
    const role = r.role === 'primary' ? '本篇核心成语' : '同段顺带认识';
    let siblings = '';
    if (r.role === 'primary') {
      const others = (s.chengyu || []).filter(c => c.word !== it.word && c.wordId);
      if (others.length) {
        siblings = `<p class="cd-story-sibling">同一段故事还留下：${others.map(c => `<a href="../${esc(c.wordId)}/">${esc(c.word)}</a>`).join('')}</p>`;
      }
    }
    return `<div class="cd-story-item">
      <a class="cd-story-main" href="../../gushi/${esc(r.slug)}/"><b>读故事版：《${esc(s.title)}》</b><span>${esc(role)} · 约 ${s.readingMinutes} 分钟</span></a>
      <p class="cd-story-hook">${esc(s.hook)}</p>
      ${siblings}
    </div>`;
  }).filter(Boolean);
  if (!items.length) return '';
  return `<section class="cd-story-link"><h2>故事馆联动</h2>${items.join('')}</section>`;
}

function renderDetail(kind, it, idx, items, gushi) {
  const meta = CAT_META[kind];
  const prev = items[idx - 1], next = items[idx + 1];
  const kicker = `<span class="dc-kicker">${esc(meta.kicker)}</span>`;
  let head = '', body = '';
  if (kind === 'xiehouyu') {
    head = `${kicker}<h1 class="cd-title">${esc(it.riddle)}</h1><p class="cd-sub"><strong>—— ${esc(it.answer)}</strong></p>`;
    body = `<dl class="cd-meta"><dt>类别</dt><dd>${esc(it.category)}</dd><dt>简注</dt><dd>${esc(it.note)}</dd><dt>来源</dt><dd>${esc(it.source)}</dd></dl>`;
  } else if (kind === 'chengyu') {
    const storyLinks = renderStoryLinks(it, gushi);
    head = `${kicker}<h1 class="cd-title">${esc(it.word)}</h1><p class="cd-pinyin"><em>${esc(it.pinyin)}</em></p>`;
    body = `<h2>出处原文</h2><blockquote class="dc-quote">${esc(it.sourceQuote)}<cite>——${esc(it.source)}</cite></blockquote>
      <h2>典故故事</h2><p>${esc(it.story)}</p>
      <h2>现代用法</h2><p>${esc(it.usage)}</p>
      <h2>例句</h2><p class="cd-example">${esc(it.example)}</p>
      ${storyLinks}
      <section class="cd-related"><h2>接着学</h2><ul>
        <li><a href="https://k12.diuci.com/zibian/">学语文 · 字词辨析</a>：辨清形近字、多音字与易错字，成语不写错别字</li>
        <li><a href="https://k12.diuci.com/mingju">学语文 · 名句主题</a>：按 37 个主题找诗文名句，写作时和成语互相映照</li>
        <li><a href="https://k12.diuci.com/jieqi/">学语文 · 二十四节气</a>：按四季看三候、习俗与库内诗词</li>
        <li><a href="https://play.diuci.com/chengyu/">游戏乐园 · 成语接龙</a>：用 1000 个成语典故的成语库玩一局</li>
        <li><a href="https://diuci.com/search/?q=${encodeURIComponent(it.word)}">全站搜索「${esc(it.word)}」</a>：在八个分站里找相关诗文与内容</li>
      </ul></section>`;
  } else if (kind === 'mingyan') {
    head = `${kicker}<h1 class="cd-title cd-quote-h1">${esc(it.quote)}<cite>——${esc(it.source)}</cite></h1>`;
    body = `<h2>主题</h2><p>${esc(it.theme)}</p>
      <h2>白话释义</h2><p>${esc(it.paraphrase)}</p>`;
  } else if (kind === 'yanyu') {
    head = `${kicker}<h1 class="cd-title">${esc(it.text)}</h1><p class="cd-pinyin"><em>${esc(it.kind)} · ${esc(it.theme)}</em></p>`;
    body = `<h2>释义</h2><p>${esc(it.meaning)}</p>
      <h2>例句</h2><p class="cd-example">${esc(it.example)}</p>
      <dl class="cd-meta"><dt>类别</dt><dd>${esc(it.kind)}</dd><dt>主题</dt><dd>${esc(it.theme)}</dd><dt>来源</dt><dd>${esc(it.source)}</dd></dl>`;
  } else {
    head = `${kicker}<h1 class="sr-only">${esc(it.upper)} ${esc(it.lower)}</h1>`;
    body = `<div class="cd-couplet"><p><span>上联</span><b>${esc(it.upper)}</b></p><p><span>下联</span><b>${esc(it.lower)}</b></p></div>
      <dl class="cd-meta"><dt>类别</dt><dd>${esc(it.category)}</dd><dt>难度</dt><dd>${esc(it.difficulty)}</dd><dt>出处</dt><dd>${esc(it.source)}</dd><dt>简注</dt><dd>${esc(it.note)}</dd></dl>`;
  }
  const label = (x) => kind === 'chengyu' ? x.word : kind === 'xiehouyu' ? x.riddle : kind === 'mingyan' ? x.quote : kind === 'yanyu' ? x.text : x.upper;
  const short = (x) => label(x).slice(0, 14);
  const nav = `<nav class="cd-nav" aria-label="上一篇与下一篇">${prev ? `<a href="../${esc(prev.id)}/" title="${esc(label(prev))}">← ${esc(short(prev))}</a>` : '<span></span>'}${next ? `<a href="../${esc(next.id)}/" title="${esc(label(next))}">${esc(short(next))} →</a>` : '<span></span>'}</nav>`;
  const content = `<div class="wrap cat-detail-wrap">
    <nav class="crumb" aria-label="面包屑"><a href="../">${esc(meta.name)}</a> <span aria-hidden="true">›</span> <span>正文</span></nav>
    <article class="cat-detail dc-prose" data-kind="${esc(kind)}">
      <header class="dc-content-head cd-head">${head}</header>
      <div class="cd-body">${body}</div>
    </article>
    ${nav}
    <p class="cd-back"><a href="../">← 返回${esc(meta.name)}列表</a></p>
    <p class="cd-rights">来源与许可：${esc(it.license)} · ${esc(it.source || '本站自创')}</p>
  </div>`;
  const title = kind === 'xiehouyu' ? `${it.riddle}——${it.answer}` : kind === 'chengyu' ? it.word : kind === 'mingyan' ? it.quote : kind === 'yanyu' ? it.text : `${it.upper} ${it.lower}`;
  const desc = kind === 'xiehouyu' ? it.note : kind === 'chengyu' ? it.usage : kind === 'mingyan' ? it.paraphrase : kind === 'yanyu' ? it.meaning : it.note;
  const jsonld = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, url: SITE.origin + '/' + kind + '/' + it.id + '/' };
  return layout({ depth: 2, title: title.slice(0, 46), desc: desc.slice(0, 120), canonical: kind + '/' + it.id + '/', bodyClass: 'page-cat page-cat-detail', content, jsonld });
}
export function buildCategories(cats, gushi) {
  const pages = [];
  for (const kind of ['xiehouyu', 'chengyu', 'mingyan', 'duilian', 'yanyu']) {
    const data = cats[kind];
    pages.push({ rel: kind + '/index.html', html: renderList(kind, data) });
    data.items.forEach((it, i) => pages.push({ rel: kind + '/' + it.id + '/index.html', html: renderDetail(kind, it, i, data.items, gushi) }));
  }
  return pages;
}

export function dailyPage(D) {
  const pub = D.pieces.filter(p => String(p.id || '').startsWith('pub-')).map(p => ({
    t: p.t, a: p.a, w: p.w, d: p.d, x: p.x || '', n: p.n || ''
  }));
  const safeJSON = JSON.stringify(pub).replace(/</g, '\\u003c');
  const content = `<div class="wrap daily-wrap">
    <header class="daily-head">
      <span class="dc-kicker">积累馆 · 每日好句</span>
      <h1 class="daily-title">今天的好句</h1>
      <p class="daily-sub">每天一句公版好句：先读一遍，再照着句式写一句自己的。</p>
    </header>
    <section class="daily-card" data-daily>
      <blockquote id="daily-quote">正在取今日好句…</blockquote>
      <p id="daily-src" class="daily-src"></p>
      <p id="daily-note" class="daily-note"></p>
      <div class="daily-actions">
        <button type="button" id="daily-copy">复制这一句</button>
        <button type="button" id="daily-next">换一句</button>
        <button type="button" id="daily-clear-local" class="ghost">清空本地小练</button>
      </div>
    </section>
    <section class="daily-practice dc-prose">
      <h2>仿写小练</h2>
      <p class="daily-prompt">照着今日好句的句式，写一句属于你的话。内容只保存在本机浏览器。</p>
      <textarea id="daily-input" rows="4" placeholder="写下你的仿写…" aria-label="仿写输入框"></textarea>
      <div class="daily-actions">
        <button type="button" id="daily-save">保存到本地</button>
        <button type="button" id="daily-copy-draft">复制草稿</button>
        <span id="daily-status" role="status"></span>
      </div>
      <h3>我的仿写</h3>
      <ul id="daily-list" class="daily-list"></ul>
    </section>
  </div>`;
  const script = `<script>
(function(){
  var Q=${safeJSON};
  var qEl=document.getElementById('daily-quote'), srcEl=document.getElementById('daily-src'), noteEl=document.getElementById('daily-note');
  var input=document.getElementById('daily-input'), listEl=document.getElementById('daily-list'), statusEl=document.getElementById('daily-status');
  var KEY='ciju.daily.practice.v1';
  if(!Q.length){qEl.textContent='今日好句准备中。';return;}
  var now=new Date(); var seed=Number(String(now.getFullYear())+String(now.getMonth()+1).padStart(2,'0')+String(now.getDate()).padStart(2,'0'));
  var idx=seed%Q.length;
  function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function show(){var q=Q[idx]; qEl.textContent='“'+q.t+'”'; srcEl.textContent='——'+(q.a||'佚名')+(q.d?' · '+q.d:'')+(q.w?'《'+q.w+'》':''); noteEl.textContent=q.x||q.n||'';}
  function read(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return []}}
  function render(){var a=read(); listEl.innerHTML=a.length?a.map(function(x,i){return '<li><span>'+esc(x.text)+'</span><small>'+esc(x.time)+'</small><button type="button" data-del="'+i+'" aria-label="删除">×</button></li>'}).join(''):'<li class="empty">还没有保存的仿写。</li>';}
  function copy(text,msg){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(function(){statusEl.textContent=msg||'已复制';setTimeout(function(){statusEl.textContent=''},1600);});}else{statusEl.textContent='请手动复制';}}
  document.getElementById('daily-copy').onclick=function(){var q=Q[idx]; copy('“'+q.t+'” ——'+(q.a||'佚名')+(q.w?'《'+q.w+'》':''),'已复制今日好句');};
  document.getElementById('daily-next').onclick=function(){idx=(idx+1)%Q.length; show();};
  document.getElementById('daily-save').onclick=function(){var t=input.value.trim();if(!t){statusEl.textContent='先写一句再保存';return;}var a=read();a.unshift({text:t,time:new Date().toLocaleString()});try{localStorage.setItem(KEY,JSON.stringify(a.slice(0,50)));statusEl.textContent='已保存到本地';input.value='';render();}catch(e){statusEl.textContent='本地保存失败';}};
  document.getElementById('daily-copy-draft').onclick=function(){copy(input.value,'已复制草稿');};
  document.getElementById('daily-clear-local').onclick=function(){try{localStorage.removeItem(KEY);render();statusEl.textContent='已清空本地小练';}catch(e){}};
  listEl.addEventListener('click',function(e){var b=e.target.closest('[data-del]');if(!b)return;var a=read();a.splice(Number(b.getAttribute('data-del')),1);try{localStorage.setItem(KEY,JSON.stringify(a));render();}catch(e){}});
  var saved=input.value;try{var live=localStorage.getItem(KEY+'.draft');if(live)input.value=live;}catch(e){}
  input.addEventListener('input',function(){try{localStorage.setItem(KEY+'.draft',input.value)}catch(e){}});
  show(); render();
})();
</script>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'WebPage', name: '每日好句与仿写小练', description: '每天一句公版好句，附出处、白话与仿写小练，本地保存，可复制。', url: SITE.origin + '/daily/' };
  return layout({ depth: 1, title: '每日好句 · 仿写小练', desc: '每天一句公版好句，照着句式写一句；支持本地保存与一键复制。', canonical: 'daily/', bodyClass: 'page-daily', content: content + script, jsonld });
}