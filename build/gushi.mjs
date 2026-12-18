// 故事馆：成语故事、历史典故、神话寓言的关系网阅读页。
// 只消费内容仓快照 data/gushi.json；全部静态生成，无外部脚本、无第三方请求。
// 阅读进度与已读标记只写入本机 localStorage，不上传。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  '秦末汉初': '楚汉相争的六个关键瞬间。',
  '汉末魏晋': '《世说新语》里的名士与少年。',
  '三国': '同一段三国，史书和演义两种读法。',
  '西晋': '清谈与学问，谈吐如悬河。',
  '东晋': '一场雪，一句比喻，一位才女。',
  '唐': '名篇与科举，诗里的春风与才华。',
  '北宋': '古文名篇里的画竹、山水与成语。',
  '神话小说': '文学作品里的幻想世界，不是历史时代。',
};
const READ_KEY = 'ciju.gushi.read.v1';
const JIAGU_CHARS = { ri: '日', shan: '山', shui: '水', mu4: '木', niao: '鸟', yu3: '玉', shi4: '石', jing: '井', bi2: '璧' };
// 故事 ↔ 学语文诗文：只收有明确作者、出处或主题关联的条目（人工核定，避免硬凑）。
export const STORY_POEMS = {
  'yong-xue': [{ title: '咏雪', author: '刘义庆', path: 'poems/初中/七年级上册/咏雪', reason: '故事原文就出自《世说新语·言语》这一则。' }],
  'yu-gong-yi-shan': [{ title: '愚公移山', author: '佚名（《列子》）', path: 'poems/初中/八年级上册/愚公移山', reason: '课文原文与故事同出一源，可对照文言与白话。' }],
  'qi-ren-you-tian': [{ title: '杞人忧天', author: '佚名（《列子》）', path: 'poems/初中/七年级上册/杞人忧天', reason: '课文原文与故事同出一源，可对照文言与白话。' }],
  'lv-meng-du-shu': [{ title: '孙权劝学', author: '司马光', path: 'poems/初中/七年级下册/孙权劝学', reason: '《资治通鉴》里的同一段往事，可与《三国志》记载对读。' }],
  'san-gu-mao-lu': [
    { title: '出师表', author: '诸葛亮', path: 'poems/初中/九年级下册/出师表', reason: '诸葛亮自己的文章里，回望了先帝三顾与托付。' },
    { title: '诫子书', author: '诸葛亮', path: 'poems/初中/七年级上册/诫子书', reason: '同是诸葛亮写给后人的话，一为家书，一为奏表。' },
  ],
  'xiong-you-cheng-zhu': [
    { title: '记承天寺夜游', author: '苏轼', path: 'poems/初中/八年级上册/记承天寺夜游', reason: '苏轼贬居黄州时的名篇，和画竹的东坡是同一个诗人。' },
    { title: '水调歌头', author: '苏轼', path: 'poems/初中/九年级上册/水调歌头', reason: '读一首苏轼的词，感受他面对月亮与离别时的胸怀。' },
    { title: '赤壁赋', author: '苏轼', path: 'poems/高中/必修上册/赤壁赋', reason: '苏轼在黄州写下的名赋，可与画竹故事互读。' },
  ],
  'shui-luo-shi-chu': [{ title: '醉翁亭记', author: '欧阳修', path: 'poems/初中/九年级上册/醉翁亭记', reason: '成语出自欧阳修的诗文；《醉翁亭记》是他最著名的散文。' }],
  'ren-jie-di-ling': [
    { title: '滕王阁序', author: '王勃', path: 'poems/高中/选修（2026起默写）/滕王阁序', reason: '“人杰地灵”出自这篇名序，可读原文看全貌。' },
    { title: '送杜少府之任蜀州', author: '王勃', path: 'poems/初中/八年级下册课外诵读/送杜少府之任蜀州', reason: '王勃最广为人知的送别诗，与《滕王阁序》同一作者。' },
  ],
  'chi-bi-zhi-zhan': [
    { title: '念奴娇·赤壁怀古', author: '苏轼', path: 'poems/高中/必修上册/念奴娇·赤壁怀古', reason: '苏轼怀想赤壁之战的词，可看后人怎样写同一处江岸。' },
    { title: '赤壁赋', author: '苏轼', path: 'poems/高中/必修上册/赤壁赋', reason: '同一处赤壁，苏轼写出了另一种旷达的想象。' },
  ],
  'si-mian-chu-ge': [{ title: '夏日绝句', author: '李清照', path: 'poems/小学/四年级上册/夏日绝句', reason: '“至今思项羽，不肯过江东”写的正是楚霸王兵败后的选择。' }],
  'wang-mei-zhi-ke': [{ title: '观沧海', author: '曹操', path: 'poems/初中/七年级上册/观沧海', reason: '故事的主角曹操，也是这首《观沧海》的作者。' }],
  'chen-tai-qiu-yu-you-qi-xing': [{ title: '陈太丘与友期行', author: '刘义庆', path: 'poems/初中/七年级上册/陈太丘与友期行', reason: '故事原文与课文同出《世说新语·方正》一则，可对照文言与白话。' }],
  'yue-yang-lou-ji': [{ title: '岳阳楼记', author: '范仲淹', path: 'poems/初中/九年级上册/岳阳楼记', reason: '“心旷神怡”和“先忧后乐”都出自这篇名记，可读原文看全貌。' }],
};

// 全故事馆共享的已读状态脚本：故事卡、路线卡、人物/典籍卡、首页「接着读」全部读取同一个本机 key。
const READ_BOOT = `<script>
(function(){
  var KEY='${READ_KEY}';
  function read(){ try{ var a=JSON.parse(localStorage.getItem(KEY)||'[]'); return Array.isArray(a)?a.filter(function(x){return typeof x==='string';}):[]; }catch(e){ return []; } }
  function refresh(){
    var readSlugs=read(), set={}; readSlugs.forEach(function(s){set[s]=true;});
    [].forEach.call(document.querySelectorAll('[data-gs-slug]'),function(el){
      var ok=!!set[el.getAttribute('data-gs-slug')]; el.classList.toggle('is-read',ok);
      var m=el.querySelector('[data-gs-read]'); if(m) m.hidden=!ok;
    });
    [].forEach.call(document.querySelectorAll('[data-gs-slug-list]'),function(el){
      var list=[]; try{ list=JSON.parse(el.getAttribute('data-gs-slug-list')||'[]'); }catch(e){}
      var n=list.filter(function(s){return set[s];}).length;
      var m=el.querySelector('[data-gs-read-count]'); if(m){ m.textContent=n?('已读 '+n+' / '+list.length+' 篇'):''; m.hidden=!n; }
      el.classList.toggle('is-read',list.length>0&&n===list.length);
    });
    [].forEach.call(document.querySelectorAll('[data-gs-trail-slugs]'),function(el){
      var slugs=[]; try{ slugs=JSON.parse(el.getAttribute('data-gs-trail-slugs')||'[]'); }catch(e){}
      var n=slugs.filter(function(s){return set[s];}).length, m=el.querySelector('[data-gs-trail-progress]');
      if(m){ m.textContent=n?('已读 '+n+' / '+slugs.length+' 站'):''; m.hidden=!n; }
      el.classList.toggle('is-read-trail',slugs.length>0&&n===slugs.length);
    });
    var box=document.getElementById('gsContinueCard');
    if(box){
      var data=[]; try{ data=JSON.parse(document.getElementById('gsContinueData').textContent||'[]'); }catch(e){}
      var next=null; for(var i=0;i<data.length;i++){ if(!set[data[i].slug]){ next=data[i]; break; } }
      var a=document.getElementById('gsContinue'), t=document.getElementById('gsContinueTitle'), h=document.getElementById('gsContinueHook'), m=document.getElementById('gsContinueMeta'), all=document.getElementById('gsContinueAll');
      if(a&&t&&h&&m){
        if(next){ a.href=next.url; t.textContent=next.title; h.textContent=next.hook; m.textContent=next.kind+' · '+next.era+' · 约 '+next.m+' 分钟'; if(all) all.hidden=true; }
        else { a.href='../gushi/quanbu/'; t.textContent=(data.length||40)+' 篇已经读完'; h.textContent='真厉害！可以挑一条路线回看，或者去全部故事里再翻翻。'; m.textContent='本机已记录全部已读'; if(all) all.hidden=false; }
      }
      var cur=document.getElementById('gsContinueCount'); if(cur) cur.textContent=readSlugs.length?('本机已读 '+readSlugs.length+' 篇'):'本机还没有已读记录';
      var clr=document.getElementById('gsContinueClear'); if(clr) clr.hidden=!readSlugs.length;
    }
    [].forEach.call(document.querySelectorAll('[data-gs-clear]'),function(b){ b.hidden=!readSlugs.length; });
  }
  function clear(){ try{ localStorage.removeItem(KEY); }catch(e){} refresh(); }
  document.addEventListener('click',function(e){ var t=e.target.closest&&e.target.closest('[data-gs-clear]'); if(t){ clear(); } });
  window.addEventListener('storage',function(e){ if(e.key===KEY) refresh(); });
  window.addEventListener('gs-read-change',refresh);
  window.DiuciGushiRead={refresh:refresh,clear:clear,get:read};
  refresh();
})();
</script>`;

export function loadGushi(contentRoot) {
  const file = path.join(contentRoot, 'data', 'gushi.json');
  if (!fs.existsSync(file)) throw new Error('缺少故事快照 data/gushi.json，请先运行 python tools/gushi.py --build');
  const g = JSON.parse(fs.readFileSync(file, 'utf8'));
  // 故事馆配图（CC0 馆藏作品，来源台账见项目根 image-ledger.json）
  const imgFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gushi-images.json');
  if (fs.existsSync(imgFile)) {
    try {
      g.images = JSON.parse(fs.readFileSync(imgFile, 'utf8'));
      (g.stories || []).forEach(s => { if (g.images['story-' + s.slug]) s.image = g.images['story-' + s.slug]; });
      (g.trails || []).forEach(t => { if (g.images['trail-' + t.id]) t.image = g.images['trail-' + t.id]; });
    } catch (e) { g.images = {}; }
  }
  // T-04 主题学习包 ↔ 故事路线反向入口（canonical 清单在内容仓，缺失时不影响旧构建）
  const mapFile = path.join(contentRoot, 'data', 'topic-trails.json');
  if (fs.existsSync(mapFile)) {
    let edges = [];
    try { edges = JSON.parse(fs.readFileSync(mapFile, 'utf8')).edges || []; } catch (e) { edges = []; }
    (g.trails || []).forEach(t => {
      t.topicLinks = edges.filter(e => e.trail === t.id).map(e => ({ slug: e.topic, title: e.topicTitle || e.topic, reason: e.reason })).slice(0, 8);
    });
  }
  return g;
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
    hero, content: content + (script ? `\n${script}` : '') + `\n${READ_BOOT}`,
  });
}

/* ───────────────────────── 首页 /gushi/ ───────────────────────── */
function artFigure(img, cls = '') {
  if (!img) return '';
  return `<figure class="gs-artwork ${cls}">
    <div class="gs-artwork-frame"><img src="${esc(img.src)}" alt="${esc(img.alt)}" width="1400" height="900" loading="${cls.includes('home') ? 'eager' : 'lazy'}" decoding="async"></div>
    <figcaption><b>${esc(img.caption)}</b><span>${esc(img.credit)}</span></figcaption>
  </figure>`;
}

/* ───────────────────────── 关系网 2.0（故事 / 成语 / 人物 / 典籍 / 字源 / 诗文 / 路线 / 主题） ───────────────────────── */
const REL_TYPE_ORDER = ['story', 'idiom', 'poem', 'person', 'work', 'glyph', 'trail', 'topic'];
const REL_TYPE_LABEL = { story: '故事', idiom: '成语', poem: '诗文', person: '人物', work: '典籍', glyph: '字源', trail: '路线', topic: '主题' };

export function buildRelationGraph(g) {
  const entities = new Map();
  const edges = [];
  const seen = new Set();
  const addEntity = (e) => { if (!entities.has(e.id)) entities.set(e.id, e); return entities.get(e.id); };
  const addEdge = (from, to, type, label, backLabel, reason = '') => {
    if (!entities.has(from) || !entities.has(to) || from === to) return;
    const k = `${from}|${to}|${type}`;
    if (seen.has(k)) return;
    seen.add(k);
    edges.push({ from, to, type, label, backLabel, reason });
  };
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const bySlug = new Map(g.stories.map(s => [s.slug, s]));

  for (const s of g.stories) {
    addEntity({
      id: `story:${s.slug}`, type: 'story', title: s.title,
      meta: `${s.kind} · ${s.era} · 约 ${s.readingMinutes} 分钟`,
      summary: s.hook, path: `gushi/${s.slug}/`,
      eras: [s.era], themes: uniq(s.themes || []),
    });
  }

  // 成语：从每篇故事的 chengyu 双向归并
  const idioms = new Map();
  for (const s of g.stories) {
    for (const c of s.chengyu || []) {
      if (!c.wordId) continue;
      if (!idioms.has(c.wordId)) idioms.set(c.wordId, { word: c.word, pinyin: c.pinyin || '', stories: [], primary: 0, eras: [], themes: [] });
      const it = idioms.get(c.wordId);
      it.stories.push(s.slug);
      if (c.role === 'primary') it.primary += 1;
      it.eras.push(s.era); it.themes.push(...(s.themes || []));
    }
  }
  for (const [wordId, it] of idioms) {
    addEntity({
      id: `idiom:${wordId}`, type: 'idiom', title: it.word,
      meta: `成语${it.pinyin ? ' · ' + it.pinyin : ''} · 出现在 ${uniq(it.stories).length} 篇故事`,
      summary: '点开看释义、出处与用法，再回到故事里读原句。',
      path: `chengyu/${wordId}/`, eras: uniq(it.eras), themes: uniq(it.themes),
    });
  }

  // 人物（有独立档案页的链到档案；不足阈值的链到人物索引，不造空壳页）
  for (const f of g.figures || []) {
    const stories = (f.storySlugs || []).map(sl => bySlug.get(sl)).filter(Boolean);
    addEntity({
      id: `person:${f.id}`, type: 'person', title: f.name,
      meta: `${FIGURE_TYPE[f.figureType] || '人物'} · ${f.era || '传说'} · ${f.storyCount || stories.length} 篇故事`,
      summary: f.oneLine || '',
      path: (f.storyCount >= g.pageThreshold) ? `gushi/renwu/${f.id}/` : 'gushi/renwu/',
      eras: uniq([f.era, ...stories.map(s => s.era)]), themes: uniq(stories.flatMap(s => s.themes || [])),
    });
  }

  // 典籍（同上，有独立页的链到典籍页）
  for (const w of g.works || []) {
    const stories = (w.storySlugs || []).map(sl => bySlug.get(sl)).filter(Boolean);
    addEntity({
      id: `work:${w.id}`, type: 'work', title: w.title,
      meta: `${w.workType || '典籍'} · ${w.author || '佚名'} · ${w.era || ''} · ${w.storyCount || stories.length} 篇故事`,
      summary: w.oneLine || '',
      path: (w.storyCount >= g.pageThreshold) ? `gushi/shu/${w.id}/` : 'gushi/shu/',
      eras: uniq([w.era, ...stories.map(s => s.era)]), themes: uniq(stories.flatMap(s => s.themes || [])),
    });
  }

  // 甲骨字源（链到懂汉字的字源故事）
  const glyphs = new Map();
  for (const s of g.stories) {
    for (const gid of s.jiaguCharIds || []) {
      if (!JIAGU_CHARS[gid]) continue;
      if (!glyphs.has(gid)) glyphs.set(gid, { id: gid, char: JIAGU_CHARS[gid], stories: [], eras: [], themes: [] });
      const x = glyphs.get(gid);
      x.stories.push(s.slug); x.eras.push(s.era); x.themes.push(...(s.themes || []));
    }
  }
  for (const [gid, x] of glyphs) {
    addEntity({
      id: `glyph:${gid}`, type: 'glyph', title: x.char,
      meta: `甲骨字 · 出现在 ${uniq(x.stories).length} 篇故事`,
      summary: `读「${x.char}」的字源故事，看它最早的样子。`,
      url: `https://jiagu.diuci.com/stories/${gid}/`, eras: uniq(x.eras), themes: uniq(x.themes),
    });
  }

  // 相关诗文（人工核定的故事 ↔ 学语文篇目）
  const poems = new Map();
  for (const s of g.stories) {
    for (const p of STORY_POEMS[s.slug] || []) {
      const pid = `poem:${p.path}`;
      if (!poems.has(pid)) poems.set(pid, { title: p.title, author: p.author, path: p.path, stories: [], eras: [], themes: [] });
      const x = poems.get(pid);
      x.stories.push(s.slug); x.eras.push(s.era); x.themes.push(...(s.themes || []));
    }
  }
  for (const [pid, x] of poems) {
    addEntity({
      id: pid, type: 'poem', title: x.title,
      meta: `诗文 · ${x.author} · 学语文`,
      summary: '在学语文读原文、注释与赏析。',
      url: `https://k12.diuci.com/${encodeURI(x.path)}`, eras: uniq(x.eras), themes: uniq(x.themes),
    });
  }

  // 阅读路线
  for (const t of g.trails || []) {
    const steps = (t.steps || []).map(st => bySlug.get(st.slug)).filter(Boolean);
    addEntity({
      id: `trail:${t.id}`, type: 'trail', title: t.title,
      meta: `阅读路线 · ${(t.steps || []).length} 站 · 约 ${minutesOf(steps)} 分钟`,
      summary: t.subtitle || '', path: `gushi/lu/${t.id}/`,
      eras: uniq(steps.map(s => s.era)), themes: uniq(steps.flatMap(s => s.themes || [])),
    });
  }

  // 主题学习包（只收与路线有真实互挂的主题）
  for (const t of g.trails || []) {
    for (const tl of t.topicLinks || []) {
      const id = `topic:${tl.slug}`;
      if (!entities.has(id)) addEntity({
        id, type: 'topic', title: tl.title,
        meta: '主题学习包 · 主站',
        summary: '按一条十五分钟学习顺序，把诗词、成语、故事和游戏串起来。',
        url: `https://diuci.com/topics/${tl.slug}/`, eras: [], themes: [],
      });
      addEdge(`trail:${t.id}`, id, 'topic_trail', '相关主题学习包', '相关故事路线', tl.reason || '');
    }
  }

  // 边：故事 → 成语 / 人物 / 典籍 / 字源 / 诗文 / 路线
  for (const s of g.stories) {
    const sid = `story:${s.slug}`;
    for (const c of s.chengyu || []) {
      if (c.wordId) addEdge(sid, `idiom:${c.wordId}`, 'has_idiom', '故事里的成语', '出现于故事', c.role === 'primary' ? '本篇核心成语' : '同段顺带认识');
    }
    for (const fid of s.figureIds || []) addEdge(sid, `person:${fid}`, 'has_person', '故事里的人物', '写到的故事');
    for (const wid of s.workIds || []) addEdge(sid, `work:${wid}`, 'from_work', '出处典籍', '收录的故事');
    for (const gid of s.jiaguCharIds || []) if (JIAGU_CHARS[gid]) addEdge(sid, `glyph:${gid}`, 'has_glyph', '认一个字 · 甲骨字源', '读字源故事');
    for (const p of STORY_POEMS[s.slug] || []) addEdge(sid, `poem:${p.path}`, 'related_poem', '相关诗文', '相关故事', p.reason || '');
    const tids = new Set();
    if (s.trail && s.trail.id) tids.add(s.trail.id);
    for (const t of g.trails || []) {
      if ((t.steps || []).some(st => st.slug === s.slug)) tids.add(t.id);
      if ((t.steps || []).some(st => st.slug === s.slug) && t.topicLinks) { /* 主题边已由路线连出 */ }
    }
    for (const tid of tids) addEdge(sid, `trail:${tid}`, 'in_trail', '收录于故事路线', '路线里的故事');
  }

  const order = new Map(REL_TYPE_ORDER.map((t, i) => [t, i]));
  const list = [...entities.values()].sort((a, b) => (order.get(a.type) - order.get(b.type)) || a.title.localeCompare(b.title, 'zh-CN'));
  return { entities: list, edges };
}

function relationMapPage(g, graph) {
  const R = rel(2);
  const byId = new Map(graph.entities.map(e => [e.id, e]));
  const linksOf = new Map();
  for (const e of graph.edges) {
    if (!linksOf.has(e.from)) linksOf.set(e.from, []);
    if (!linksOf.has(e.to)) linksOf.set(e.to, []);
    linksOf.get(e.from).push({ other: e.to, label: e.label, reason: e.reason || '' });
    linksOf.get(e.to).push({ other: e.from, label: e.backLabel || e.label, reason: e.reason || '' });
  }
  const hrefOf = (e) => e.url ? e.url : `${R}${e.path}`;
  const isExt = (e) => /^https?:/i.test(e.url || '');
  const typesPresent = [...new Set(graph.entities.map(e => e.type))].sort((a, b) => REL_TYPE_ORDER.indexOf(a) - REL_TYPE_ORDER.indexOf(b));
  const erasPresent = [...new Set(graph.entities.flatMap(e => e.eras || []))].sort((a, b) => {
    const ia = ERA_ORDER.indexOf(a), ib = ERA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'zh-CN');
  });
  const hero = `<section class="gs-hero gs-hero-list"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>关系地图</span></nav>
    <h1>故事关系地图</h1>
    <p class="gs-sub">${graph.entities.length} 个内容节点、${graph.edges.length} 条关系线：一则故事连着成语、人物、典籍、甲骨字、诗文和路线。点一条线，就能从故事读到另一个地方。</p>
    <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/lu/">阅读路线</a><a href="${R}gushi/guanxi/">关系地图</a><a href="${R}gushi/dan/">阅读单</a></div>
  </div></section>`;
  const cardHtml = graph.entities.map(e => {
    const groups = new Map();
    for (const l of linksOf.get(e.id) || []) {
      const other = byId.get(l.other);
      if (!other) continue;
      if (!groups.has(l.label)) groups.set(l.label, []);
      groups.get(l.label).push({ other, reason: l.reason });
    }
    const groupHtml = [...groups.entries()].map(([label, arr]) => `<div class="gs-rel-group">
      <h3>${esc(label)} <i>${arr.length}</i></h3>
      <ul class="gs-rel-links">${arr.map(x => `<li><a href="${esc(hrefOf(x.other))}"${isExt(x.other) ? ' target="_blank" rel="noopener"' : ''}>${esc(x.other.title)}</a>${x.reason ? `<em>${esc(x.reason)}</em>` : ''}</li>`).join('')}</ul>
    </div>`).join('');
    const ownHref = hrefOf(e);
    return `<article class="gs-rel-card" id="rel-${esc(e.id.replace(/[^a-z0-9]+/gi, '-'))}" data-rel-card data-type="${esc(e.type)}" data-eras="${esc((e.eras || []).join('|'))}" data-themes="${esc((e.themes || []).join('|'))}">
      <header class="gs-rel-head">
        <span class="gs-rel-type gs-rel-type-${esc(e.type)}">${esc(REL_TYPE_LABEL[e.type] || e.type)}</span>
        <h2><a href="${esc(ownHref)}"${isExt(e) ? ' target="_blank" rel="noopener"' : ''}>${esc(e.title)}</a></h2>
      </header>
      <p class="gs-rel-meta">${esc(e.meta || '')}</p>
      ${e.summary ? `<p class="gs-rel-summary">${esc(e.summary)}</p>` : ''}
      ${groupHtml ? `<div class="gs-rel-groups">${groupHtml}</div>` : ''}
    </article>`;
  }).join('');
  const filterBtn = (group, val, label) => `<button type="button" class="gs-rel-btn" data-rel-filter="${group}" data-rel-val="${esc(val)}" aria-pressed="${val === '' ? 'true' : 'false'}">${esc(label)}</button>`;
  const content = `<div class="wrap gs-wrap gs-rel" id="gsRel">
    <div class="gs-rel-filters" role="group" aria-label="按条件筛选关系节点">
      <div class="gs-rel-filter-row"><span class="gs-rel-filter-label">类型</span><div class="gs-rel-btns">${filterBtn('type', '', '全部')}${typesPresent.map(t => filterBtn('type', t, `${REL_TYPE_LABEL[t] || t}`)).join('')}</div></div>
      <div class="gs-rel-filter-row"><span class="gs-rel-filter-label">时代</span><div class="gs-rel-btns">${filterBtn('era', '', '全部')}${erasPresent.map(x => filterBtn('era', x, x)).join('')}</div></div>
      <div class="gs-rel-filter-row"><span class="gs-rel-filter-label">主题</span><div class="gs-rel-btns">${filterBtn('theme', '', '全部')}${(g.themes || []).map(t => filterBtn('theme', t.id, t.name)).join('')}</div></div>
    </div>
    <p class="gs-rel-count" id="gsRelCount" aria-live="polite">共 ${graph.entities.length} 个内容节点</p>
    <div class="gs-rel-grid">${cardHtml}</div>
    <p class="gs-rel-empty" id="gsRelEmpty" hidden>没有同时符合这几个条件的节点。换一个筛选，或者点“全部”重新看看。</p>
    <p class="gs-tip">这张地图只连真实存在的内容页：故事、成语、人物档案、典籍页、甲骨字源、学语文诗文、阅读路线与主题学习包。关系由内容真源自动汇总，再经人工核对，不硬凑、不造空壳页。</p>
  </div>`;
  const script = `<script>
(function(){
  var root=document.getElementById('gsRel'); if(!root) return;
  root.classList.add('is-ready');
  var state={type:'',era:'',theme:''};
  var cards=[].slice.call(root.querySelectorAll('[data-rel-card]'));
  var count=document.getElementById('gsRelCount'), empty=document.getElementById('gsRelEmpty');
  function has(v,attr){ return ('|'+(attr||'')+'|').indexOf('|'+v+'|')>=0; }
  function apply(){
    var n=0;
    cards.forEach(function(c){
      var ok=(!state.type||c.getAttribute('data-type')===state.type)
        &&(!state.era||has(state.era,c.getAttribute('data-eras')))
        &&(!state.theme||has(state.theme,c.getAttribute('data-themes')));
      c.hidden=!ok; if(ok) n++;
    });
    if(count) count.textContent='显示 '+n+' / '+cards.length+' 个内容节点';
    if(empty) empty.hidden=n>0;
    [].forEach.call(root.querySelectorAll('[data-rel-filter]'),function(b){
      var g=b.getAttribute('data-rel-filter'), v=b.getAttribute('data-rel-val');
      b.setAttribute('aria-pressed', state[g]===v?'true':'false');
    });
  }
  root.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-rel-filter]'); if(!b) return;
    var g=b.getAttribute('data-rel-filter'), v=b.getAttribute('data-rel-val');
    state[g]=(state[g]===v?'':v); apply();
  });
  apply();
})();
</script>`;
  return pageMeta('故事关系地图', `故事馆关系地图：${graph.entities.length} 个故事、成语、人物、典籍、甲骨字、诗文、路线与主题学习包节点，${graph.edges.length} 条关系线，可按类型、时代与主题筛选。`, 'gushi/guanxi/', 2, 'page-gushi page-gushi-list', hero, content, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 关系地图', url: SITE.origin + '/gushi/guanxi/', inLanguage: 'zh-CN', description: `故事馆关系地图：${graph.entities.length} 个内容节点与 ${graph.edges.length} 条关系线。` }, script);
}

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
  <a class="gs-today" id="gsToday" href="${R}gushi/${esc(todayDefault.slug)}/" data-gs-slug="${esc(todayDefault.slug)}">
    ${kindBadge(todayDefault.kind)}
    <span class="gs-read-mark" data-gs-read hidden>已读</span>
    <b id="gsTodayTitle">${esc(todayDefault.title)}</b>
    <p id="gsTodayHook">${esc(todayDefault.hook)}</p>
    <em id="gsTodayMeta">${esc(todayDefault.era)} · 约 ${todayDefault.readingMinutes} 分钟 · 点开读今天这篇 ›</em>
  </a>
</section>`;

  // 首页「接着读」：按路线顺序找第一篇未读，未读完优先；全部读完时给回顾入口。
  const continueOrder = [];
  const continueSeen = new Set();
  const continueBySlug = new Map(g.stories.map(s => [s.slug, s]));
  for (const tr of g.trails) for (const slug of tr.stepSlugs) if (continueBySlug.has(slug) && !continueSeen.has(slug)) { continueSeen.add(slug); continueOrder.push(continueBySlug.get(slug)); }
  for (const s of g.stories) if (!continueSeen.has(s.slug)) { continueSeen.add(s.slug); continueOrder.push(s); }
  const continueData = continueOrder.map(s => ({ slug: s.slug, title: s.title, hook: s.hook, kind: s.kind, era: s.era, m: s.readingMinutes, url: `${R}gushi/${s.slug}/` }));
  const continueDefault = continueData[0];
  const continueBlock = `<section class="g-block gs-block gs-continue-card" id="gsContinueCard" aria-labelledby="gsContinueTitle">
  <div class="gs-continue-copy">
    <span class="gs-continue-kicker">接着读 · 本机进度</span>
    <h2 id="gsContinueTitle">${esc(continueDefault.title)}</h2>
    <p id="gsContinueHook">${esc(continueDefault.hook)}</p>
    <em id="gsContinueMeta">${esc(continueDefault.kind)} · ${esc(continueDefault.era)} · 约 ${continueDefault.m} 分钟</em>
    <div class="gs-continue-actions">
      <a class="gs-btn-main" id="gsContinue" href="${esc(continueDefault.url)}">继续读这一篇 →</a>
      <a class="gs-btn-ghost" id="gsContinueAll" href="${R}gushi/quanbu/" hidden>翻全部故事</a>
      <button type="button" class="gs-linkbtn" data-gs-clear id="gsContinueClear" hidden>清空本机已读</button>
    </div>
  </div>
  <div class="gs-continue-side"><b>本机已读</b><span id="gsContinueCount">本机还没有已读记录</span><small>只保存在这台设备上，不上传、不需登录。读完一篇会自动记一笔。</small></div>
  <script type="application/json" id="gsContinueData">${JSON.stringify(continueData).replace(/</g, '\\u003c')}</script>
</section>`;

  const trailCards = g.trails.map((t, i) => `<a class="gs-trail-card" href="${R}gushi/lu/${esc(t.id)}/" data-gs-trail-slugs="${esc(JSON.stringify(t.stepSlugs))}">
    <span class="gs-trail-no">${String(i + 1).padStart(2, '0')}</span>
    <span class="gs-trail-progress" data-gs-trail-progress hidden></span>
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

  const archiveBlock = `<section class="g-block gs-block" id="gsArchiveExport">
  <div class="gs-note-box">
    <h2>把故事已读带到主站「我的学习档案」</h2>
    <p>故事已读只保存在这台设备。点一下生成 DCP2 故事已读码，复制后到主站 <a href="https://diuci.com/me/">我的学习档案</a> 粘贴导入，就能和主题打卡、收藏一起汇总。</p>
    <div class="gs-export-actions"><button type="button" class="gs-btn-ghost" id="gsExportStories">生成故事已读导出码</button><a class="gs-btn-ghost" href="https://diuci.com/me/">去主站 /me/ 导入 →</a></div>
    <textarea id="gsExportOut" class="gs-export-out" rows="3" readonly hidden aria-label="故事已读导出码"></textarea>
    <p id="gsExportMsg" class="gs-tip" role="status" aria-live="polite"></p>
  </div>
</section>`;

  const homeArt = artFigure(g.images && g.images['gushi-home'], 'gs-home-art');
  const content = `<div class="wrap gs-wrap gs-home">${homeArt}${todayBlock}${continueBlock}${trailsBlock}${kindsBlock}${themesBlock}${featuredBlock}${noteBlock}${archiveBlock}</div>`;
  const script = `<script>
(function(){
  var S=${dates};
  try{
    var d=new Date(); var seed=Number(String(d.getFullYear())+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'));
    var it=S[seed%S.length]; var a=document.getElementById('gsToday'); if(!a||!it) return;
    a.setAttribute('href','${R}gushi/'+it.slug+'/'); a.setAttribute('data-gs-slug',it.slug);
    document.getElementById('gsTodayTitle').textContent=it.title;
    document.getElementById('gsTodayHook').textContent=it.hook;
    document.getElementById('gsTodayMeta').textContent=it.era+' · 约 '+it.m+' 分钟 · 点开读今天这篇 ›';
    var k=a.querySelector('.gs-kind'); if(k){ k.className='gs-kind gs-kind-'+it.kcls; k.textContent=it.kind; }
    window.dispatchEvent(new Event('gs-read-change'));
  }catch(e){}
  var eb=document.getElementById('gsExportStories'), eo=document.getElementById('gsExportOut'), em=document.getElementById('gsExportMsg');
  if(eb&&eo){
    eb.addEventListener('click',function(){
      var read=[]; try{ read=JSON.parse(localStorage.getItem('${READ_KEY}')||'[]'); if(!Array.isArray(read))read=[]; }catch(e){ read=[]; }
      read=read.filter(function(x){return typeof x==='string'&&x;}).slice(-300);
      var payload={app:'diuci.progress',v:2,site:'ciju',exportedAt:new Date().toISOString(),data:{v:1,site:'ciju',updatedAt:0,favorites:{},reviews:{},recent:[],games:{},daily:{},settings:{}},extra:{stories:read}};
      try{
        var bytes=new TextEncoder().encode(JSON.stringify(payload)), bin=''; for(var i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
        var code='DCP2-'+btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
        eo.value=code; eo.hidden=false; eo.focus(); eo.select();
        if(em) em.textContent=read.length?('已生成，包含 '+read.length+' 篇故事已读。已选中，请复制后到主站 /me/ 导入。'):'本机还没有已读故事；也可以生成空档案码，到主站导入后再读。';
        if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(code).then(function(){ if(em) em.textContent='已复制到剪贴板，包含 '+read.length+' 篇故事已读。到主站 /me/ 粘贴导入即可。'; }).catch(function(){}); }
      }catch(e){ if(em) em.textContent='生成失败，请确认浏览器允许本机存储。'; }
    });
  }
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
  return `<a class="gs-story-card" href="${R}gushi/${esc(s.slug)}/" data-gs-slug="${esc(s.slug)}" data-kind="${esc(s.kind)}" data-era="${esc(s.era)}" data-themes="${esc((s.themes || []).join(' '))}" data-min="${s.readingMinutes}" data-age="${esc(s.ageRange)}" data-mode="${esc(s.readingMode || '')}" data-text="${esc([s.title, s.hook, s.kind, s.era, s.source.workTitle, s.readingMode, ...(s.figureRefs || []).map(f => f.name), ...(s.chengyu || []).map(c => c.word)].join(' ').toLowerCase())}">
    <div class="gs-card-top">${kindBadge(s.kind)}<span class="gs-dot">·</span><span>${esc(s.era)}</span>${s.trail ? '<span class="gs-on-trail">路线</span>' : ''}<span class="gs-read-mark" data-gs-read hidden>已读</span></div>
    <b>${esc(s.title)}</b>
    <p>${esc(s.hook)}</p>
    <div class="gs-card-foot">${first ? `<span class="gs-cy-tag">${esc(first.word)}</span>` : ''}<em>约 ${s.readingMinutes} 分钟 · ${esc(s.readingMode || '')}</em></div>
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
  const ageOpts = [...new Set(g.stories.map(s => s.ageRange))].sort().map(a => `<option value="${esc(a)}">${esc(a.replace('-', '–'))}</option>`).join('');
  const modeOpts = [...new Set(g.stories.map(s => s.readingMode).filter(Boolean))].map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
  const recSlugs = ['wan-bi-gui-zhao', 'san-gu-mao-lu', 'shou-zhu-dai-tu'];
  const emptyRecs = recSlugs.map(sl => g.stories.find(s => s.slug === sl)).filter(Boolean);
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
        <label>时长 <select id="gsMin"><option value="">全部时长</option><option value="3">3 分钟内</option><option value="4">4 分钟内</option><option value="5">5 分钟内</option></select></label>
        <label>年龄 <select id="gsAge"><option value="">全部年龄</option>${ageOpts}</select></label>
        <label>读法 <select id="gsMode"><option value="">全部读法</option>${modeOpts}</select></label>
        <input id="gsSearch" class="cat-search" type="search" placeholder="搜故事、人物、成语、典籍…" aria-label="搜故事">
        <button type="button" id="gsClear" class="cf-btn gs-clear">清空筛选</button>
        <em class="cat-count" id="gsCount" aria-live="polite">共 ${c.stories} 篇</em>
      </div>
    </div>
    <div class="gs-story-grid" id="gsGrid">${g.stories.map(s => storyCard(s, R)).join('')}</div>
    <div class="gs-empty-box" id="gsEmpty" hidden>
      <p><b>没有找到合适的故事。</b>换一个关键词，或者清空筛选从全部 ${c.stories} 篇里重新找。</p>
      <button type="button" id="gsEmptyClear" class="cf-btn gs-clear">清空全部筛选</button>
      <div class="gs-empty-recs"><span>也可以先读这三篇：</span>${emptyRecs.map(s => `<a href="${R}gushi/${esc(s.slug)}/">${esc(s.title)}</a>`).join('')}</div>
    </div>
    <p class="gs-tip">想看完整的关系网？可以顺着每篇故事底部的“接着读”，或者从<a href="${R}gushi/shidai/">时代地图</a>进入。已读进度只保存在当前设备的浏览器里；筛选条件可复制地址栏分享。</p>
  </div>`;
  const script = `<script>
(function(){
  var grid=document.getElementById('gsGrid'); if(!grid) return;
  var cards=[].slice.call(grid.querySelectorAll('.gs-story-card'));
  var kindBtns=[].slice.call(document.querySelectorAll('[data-gs-kind]'));
  var eraSel=document.getElementById('gsEra'), themeSel=document.getElementById('gsTheme'), minSel=document.getElementById('gsMin'), ageSel=document.getElementById('gsAge'), modeSel=document.getElementById('gsMode'), qInput=document.getElementById('gsSearch');
  var countEl=document.getElementById('gsCount'), emptyEl=document.getElementById('gsEmpty'), clearBtn=document.getElementById('gsClear'), emptyClear=document.getElementById('gsEmptyClear');
  var state={kind:'',era:'',theme:'',min:'',age:'',mode:'',q:''};
  try{var sp=new URLSearchParams(location.search); state.kind=sp.get('kind')||''; state.theme=sp.get('theme')||''; state.era=sp.get('era')||''; state.min=sp.get('min')||''; state.age=sp.get('age')||''; state.mode=sp.get('mode')||''; state.q=sp.get('q')||'';}catch(e){}
  if(state.kind && !kindBtns.some(function(b){return b.getAttribute('data-gs-kind')===state.kind;})) state.kind='';
  if(minSel && state.min && ![].slice.call(minSel.options).some(function(o){return o.value===state.min;})) state.min='';
  if(ageSel && state.age && ![].slice.call(ageSel.options).some(function(o){return o.value===state.age;})) state.age='';
  if(modeSel && state.mode && ![].slice.call(modeSel.options).some(function(o){return o.value===state.mode;})) state.mode='';
  if(eraSel && state.era && !eraSel.querySelector('option[value="'+state.era.replace(/"/g,'\\"')+'"]')) state.era='';
  if(themeSel && state.theme && !themeSel.querySelector('option[value="'+state.theme.replace(/"/g,'\\"')+'"]')) state.theme='';
  kindBtns.forEach(function(b){ b.classList.toggle('on', (b.getAttribute('data-gs-kind')||'')===state.kind); });
  if(eraSel) eraSel.value=state.era; if(themeSel) themeSel.value=state.theme; if(minSel) minSel.value=state.min; if(ageSel) ageSel.value=state.age; if(modeSel) modeSel.value=state.mode; if(qInput) qInput.value=state.q;
  function syncUrl(){
    try{
      var p=new URLSearchParams();
      if(state.kind)p.set('kind',state.kind); if(state.era)p.set('era',state.era); if(state.theme)p.set('theme',state.theme); if(state.min)p.set('min',state.min); if(state.age)p.set('age',state.age); if(state.mode)p.set('mode',state.mode); if(state.q.trim())p.set('q',state.q.trim());
      var qs=p.toString(), next=location.pathname+(qs?'?'+qs:'')+location.hash;
      if(next!==location.pathname+location.search+location.hash) history.replaceState(null,'',next);
    }catch(e){}
  }
  function apply(){
    var q=state.q.trim().toLowerCase(), n=0, lim=Number(state.min)||0;
    cards.forEach(function(c){
      var mins=Number(c.getAttribute('data-min'))||0;
      var ok=(!state.kind||c.getAttribute('data-kind')===state.kind)&&(!state.era||c.getAttribute('data-era')===state.era)&&(!state.theme||(' '+c.getAttribute('data-themes')+' ').indexOf(' '+state.theme+' ')>=0)&&(!state.age||c.getAttribute('data-age')===state.age)&&(!state.mode||c.getAttribute('data-mode')===state.mode)&&(!lim||mins<=lim)&&(!q||c.getAttribute('data-text').indexOf(q)>=0);
      c.hidden=!ok; if(ok)n++;
    });
    if(countEl) countEl.textContent='显示 '+n+' / '+cards.length+' 篇';
    if(emptyEl) emptyEl.hidden=n>0;
    syncUrl();
  }
  function reset(){ state={kind:'',era:'',theme:'',min:'',age:'',mode:'',q:''}; kindBtns.forEach(function(x){x.classList.toggle('on', !x.getAttribute('data-gs-kind'));}); if(eraSel)eraSel.value=''; if(themeSel)themeSel.value=''; if(minSel)minSel.value=''; if(ageSel)ageSel.value=''; if(modeSel)modeSel.value=''; if(qInput)qInput.value=''; apply(); }
  kindBtns.forEach(function(b){ b.addEventListener('click',function(){ state.kind=b.getAttribute('data-gs-kind')||''; kindBtns.forEach(function(x){x.classList.toggle('on', x===b);}); apply(); }); });
  if(eraSel) eraSel.addEventListener('change',function(){ state.era=eraSel.value; apply(); });
  if(themeSel) themeSel.addEventListener('change',function(){ state.theme=themeSel.value; apply(); });
  if(minSel) minSel.addEventListener('change',function(){ state.min=minSel.value; apply(); });
  if(ageSel) ageSel.addEventListener('change',function(){ state.age=ageSel.value; apply(); });
  if(modeSel) modeSel.addEventListener('change',function(){ state.mode=modeSel.value; apply(); });
  if(qInput) qInput.addEventListener('input',function(){ state.q=qInput.value; apply(); });
  if(clearBtn) clearBtn.addEventListener('click',reset);
  if(emptyClear) emptyClear.addEventListener('click',reset);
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
    <div class="gs-card-top">${kindBadge(s.kind)}<span class="gs-dot">·</span><span>${esc(s.era)}</span><span class="gs-dot">·</span><span>约 ${s.readingMinutes} 分钟</span><span class="gs-dot">·</span><span>${esc(s.ageRange)}</span>${s.readingMode ? `<span class="gs-dot">·</span><span class="gs-mode-tag">${esc(s.readingMode)}</span>` : ''}</div>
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
    <p class="gs-card-more"><a href="https://play.diuci.com/chengyu/" target="_blank" rel="noopener">认识了成语？去玩一局成语接龙 →</a></p>
  </section>` : '';

  const jiaguIds = (s.jiaguCharIds || []).filter(id => JIAGU_CHARS[id]);
  const jiaguBlock = jiaguIds.length ? `<section class="gs-card gs-jiagu">
    <h2>认一个字 · 看甲骨字形</h2>
    <p>故事里藏着的字，回到甲骨文里看看它最初的样子。</p>
    <div class="gs-jiagu-grid">${jiaguIds.map(id => `<a class="gs-jiagu-card" href="https://jiagu.diuci.com/stories/${esc(id)}/" target="_blank" rel="noopener">
      <span class="gs-jiagu-glyph">${esc(JIAGU_CHARS[id])}</span>
      <span class="gs-jiagu-tx"><b>读「${esc(JIAGU_CHARS[id])}」的字源故事</b><em>画甲骨 · 看字形来处 →</em></span>
    </a>`).join('')}</div>
  </section>` : '';

  const poemItems = STORY_POEMS[s.slug] || [];
  const poemBlock = poemItems.length ? `<section class="gs-card gs-poems">
    <h2>相关诗文 · 去学语文读一读</h2>
    <p>这篇故事和下面这些诗文有直接关联，读完故事可以接着读原文：</p>
    <div class="gs-poem-grid">${poemItems.map(p => `<a class="gs-poem-card" href="https://k12.diuci.com/${encodeURI(p.path)}" target="_blank" rel="noopener">
      <b>${esc(p.title)}</b><em>${esc(p.author)}</em><span>${esc(p.reason)}</span><i>读诗文 →</i>
    </a>`).join('')}</div>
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

  const glossaryBlock = (s.glossary || []).length ? `<section class="gs-card gs-glossary" id="gsGlossary" aria-labelledby="gsGlossaryTitle">
    <h2 id="gsGlossaryTitle">读故事 · 认生字词</h2>
    <p class="gs-glossary-lead">正文里虚线标出的词，点一下会跳到这里的解释；先把故事读顺，再回来认词。</p>
    <dl class="gs-glossary-list">${s.glossary.map((it, gi) => `<div class="gs-glossary-item" id="gsGloss-${gi}" tabindex="-1">
      <dt><span>${esc(it.word)}</span><em>${esc(it.pinyin)}</em></dt>
      <dd>${esc(it.gloss)}</dd>
    </div>`).join('')}</dl>
  </section>` : '';

  const chatBlock = (s.chatPrompts || []).length ? `<section class="gs-card gs-chat" aria-labelledby="gsChatTitle">
    <h2 id="gsChatTitle">读完聊一聊</h2>
    <p class="gs-quiz-lead">没有标准答案。说给家人、同学听，或者自己在心里想一想都可以。</p>
    <ol class="gs-chat-list">${s.chatPrompts.map(q => `<li>${esc(q)}</li>`).join('')}</ol>
  </section>` : '';

  const readerTools = `<div class="gs-reader-tools" data-gs-reader hidden aria-label="阅读设置">
    <div class="gs-reader-group" role="group" aria-label="正文字号"><span class="gs-reader-label">字号</span>
      <button type="button" class="gs-reader-btn" data-reader-size="std" aria-pressed="true">标准</button>
      <button type="button" class="gs-reader-btn" data-reader-size="lg" aria-pressed="false">大</button>
      <button type="button" class="gs-reader-btn" data-reader-size="xl" aria-pressed="false">特大</button>
    </div>
    <div class="gs-reader-group" role="group" aria-label="正文行距"><span class="gs-reader-label">行距</span>
      <button type="button" class="gs-reader-btn" data-reader-line="normal" aria-pressed="true">标准</button>
      <button type="button" class="gs-reader-btn" data-reader-line="loose" aria-pressed="false">宽松</button>
    </div>
    <div class="gs-reader-group" role="group" aria-label="语音朗读" data-gs-tts>
      <button type="button" class="gs-reader-btn" data-tts-play hidden>朗读故事</button>
      <button type="button" class="gs-reader-btn" data-tts-stop hidden disabled>停止</button>
    </div>
  </div>`;

  const content = `<div class="wrap gs-wrap gs-wrap-narrow">
    <article class="gs-article">
      ${artFigure(s.image, 'gs-story-art')}
      ${readerTools}
      <div class="gs-story">${scenesHtml}</div>
      ${glossaryBlock}
      ${srcBlock}
      ${truthBlock}
      ${cyBlock}
      ${jiaguBlock}
      ${poemBlock}
      ${figBlock}
      ${quizBlock}
      ${chatBlock}
      ${recBlock}
      ${extBlock}
      <p class="gs-sheet-link no-print"><a href="${R}gushi/dan/${esc(s.slug)}/">打印这篇故事的阅读单（A4）→</a> · <a href="${R}gushi/guanxi/#rel-story-${esc(s.slug)}">在关系地图里看它连着什么 →</a></p>
      <p class="gs-rights">来源与许可：${esc(s.license)} · 原文属公版；白话故事、导读与问答为本站原创（CC BY 4.0）。最后审校：${esc(s.reviewedAt)}。阅读进度、字号行距与已读标记只保存在当前设备的浏览器里。</p>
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
  var KEYR='diuci.reader.v1';
  var art=document.querySelector('.gs-article'), tools=document.querySelector('[data-gs-reader]');
  var rs={size:'std',line:'normal'};
  try{var st=JSON.parse(localStorage.getItem(KEYR)||'{}'); if(st&&typeof st==='object'){ if(['std','lg','xl'].indexOf(st.size)>=0)rs.size=st.size; if(['normal','loose'].indexOf(st.line)>=0)rs.line=st.line; }}catch(e){}
  function applyReader(){
    if(art){ art.setAttribute('data-reader-size',rs.size); art.setAttribute('data-reader-line',rs.line); }
    if(tools){
      [].slice.call(tools.querySelectorAll('button[data-reader-size]')).forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-reader-size')===rs.size)); });
      [].slice.call(tools.querySelectorAll('button[data-reader-line]')).forEach(function(b){ b.setAttribute('aria-pressed', String(b.getAttribute('data-reader-line')===rs.line)); });
    }
  }
  if(tools){
    tools.hidden=false;
    tools.addEventListener('click',function(ev){
      var b=ev.target&&ev.target.closest?ev.target.closest('button'):null; if(!b||!tools.contains(b)) return;
      var sz=b.getAttribute('data-reader-size'), ln=b.getAttribute('data-reader-line');
      if(sz) rs.size=sz; if(ln) rs.line=ln;
      if(sz||ln){ try{localStorage.setItem(KEYR,JSON.stringify(rs));}catch(e){} applyReader(); }
    });
  }
  applyReader();
  var play=document.querySelector('[data-tts-play]'), stopB=document.querySelector('[data-tts-stop]');
  if(play&&stopB&&'speechSynthesis' in window&&typeof SpeechSynthesisUtterance==='function'){
    play.hidden=false; stopB.hidden=false;
    function ttsReset(){ play.textContent='朗读故事'; stopB.disabled=true; }
    ttsReset();
    play.addEventListener('click',function(){
      var sy=window.speechSynthesis;
      if(sy.speaking&&!sy.paused){ sy.pause(); play.textContent='继续'; return; }
      if(sy.paused){ sy.resume(); play.textContent='暂停'; return; }
      var body=document.querySelector('.gs-story'); if(!body) return;
      var text=(body.innerText||body.textContent||'').replace(/\\s+/g,' ').trim(); if(!text) return;
      try{ sy.cancel(); }catch(e){}
      var u=new SpeechSynthesisUtterance(text); u.lang='zh-CN'; u.rate=0.95;
      try{ var vs=sy.getVoices?sy.getVoices():[]; for(var i=0;i<vs.length;i++){ if(vs[i].lang&&vs[i].lang.indexOf('zh')===0){ u.voice=vs[i]; break; } } }catch(e){}
      u.onend=function(){ ttsReset(); }; u.onerror=function(){ ttsReset(); };
      stopB.disabled=false; play.textContent='暂停'; sy.speak(u);
    });
    stopB.addEventListener('click',function(){ try{ window.speechSynthesis.cancel(); }catch(e){} ttsReset(); });
    window.addEventListener('pagehide',function(){ try{ window.speechSynthesis.cancel(); }catch(e){} });
  }
  var gsTerms=${JSON.stringify((s.glossary || []).map((g, gi) => ({ i: gi, word: g.word, gloss: g.gloss }))).replace(/</g, '\\u003c')};
  if(gsTerms.length){
    gsTerms.forEach(function(t){
      var paras=[].slice.call(document.querySelectorAll('.gs-story p')), found=false;
      for(var pi=0;pi<paras.length&&!found;pi++){
        var walker=document.createTreeWalker(paras[pi], NodeFilter.SHOW_TEXT, null, false), node;
        while((node=walker.nextNode())){
          if(node.parentNode&&node.parentNode.closest&&node.parentNode.closest('.gs-w')) continue;
          var txt=node.nodeValue||'', pos=txt.indexOf(t.word); if(pos<0) continue;
          var before=txt.slice(0,pos), after=txt.slice(pos+t.word.length), parent=node.parentNode;
          var sp=document.createElement('span'); sp.className='gs-w'; sp.setAttribute('data-gs-gloss',String(t.i)); sp.setAttribute('tabindex','0'); sp.setAttribute('role','note'); sp.setAttribute('aria-label','生字词：'+t.word+'。'+t.gloss); sp.textContent=t.word;
          if(before) parent.insertBefore(document.createTextNode(before),node);
          parent.insertBefore(sp,node); parent.removeChild(node);
          if(after) parent.insertBefore(document.createTextNode(after),sp.nextSibling);
          found=true; break;
        }
      }
    });
    function goGloss(no){
      var item=document.getElementById('gsGloss-'+no); if(!item) return;
      var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if(item.scrollIntoView) item.scrollIntoView({block:'center',behavior:rm?'auto':'smooth'});
      item.classList.remove('is-hit'); void item.offsetWidth; item.classList.add('is-hit');
    }
    [].slice.call(document.querySelectorAll('.gs-w')).forEach(function(w){
      w.addEventListener('click',function(){ goGloss(w.getAttribute('data-gs-gloss')); });
      w.addEventListener('keydown',function(ev){ if(ev.key==='Enter'||ev.key===' '){ ev.preventDefault(); goGloss(w.getAttribute('data-gs-gloss')); } });
    });
  }
  try{var k='${READ_KEY}',a=JSON.parse(localStorage.getItem(k)||'[]'); if(!Array.isArray(a))a=[]; if(a.indexOf(${JSON.stringify(s.slug)})<0){a.push(${JSON.stringify(s.slug)}); localStorage.setItem(k,JSON.stringify(a.slice(-300))); window.dispatchEvent(new Event('gs-read-change'));}}catch(e){}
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
  return `<a class="gs-trail-card" href="${R}gushi/lu/${esc(t.id)}/" data-gs-trail-slugs="${esc(JSON.stringify(t.stepSlugs))}">
    <span class="gs-trail-progress" data-gs-trail-progress hidden></span>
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
    ${artFigure(t.image, 'gs-trail-art')}
    <section class="gs-progress" aria-label="本机阅读进度">
      <div class="gs-progress-head"><b>本机阅读进度</b><span id="gsProgressText">已读 0 / ${steps.length} 站</span></div>
      <div class="gs-progress-bar"><span id="gsProgressBar" style="width:0%"></span></div>
      <div class="gs-progress-actions"><a class="gs-btn-main" id="gsNextStep" href="${R}gushi/${esc(steps[0].story.slug)}/">从第一站开始 →</a><a class="gs-btn-ghost" id="gsReviewTrail" href="#gsTrailClosing" hidden>回看整条路线</a></div>
      <p class="gs-progress-note">进度只保存在这台设备的浏览器里，不上传、不需要登录。<button type="button" id="gsProgressClear" class="gs-linkbtn" data-gs-clear hidden>清空本机进度</button></p>
    </section>
    <section class="gs-offline" id="gsOffline" data-offline-urls="${esc(JSON.stringify([`/gushi/lu/${t.id}/`, ...steps.map(x => `/gushi/${x.story.slug}/`)]))}">
      <div class="gs-offline-head"><b>离线阅读这条路线</b><span id="gsOfflineState">本机还没有保存离线包</span></div>
      <p>联网时点一下，把路线页和 ${steps.length} 篇故事一起存到本机，断网也能读。只保存在当前设备，可随时清理。</p>
      <div class="gs-offline-actions"><button type="button" class="gs-btn-main" id="gsOfflineSave">离线保存本路线</button><button type="button" class="gs-btn-ghost" id="gsOfflineClear" hidden>清理离线包</button></div>
      <p class="gs-offline-note">已缓存可读；未缓存的页面需恢复网络后再看。</p>
    </section>
    <ol class="gs-trail-steps-list">${stepHtml}</ol>
    <section class="gs-closing" id="gsTrailClosing">
      <h2>读完整条路线，停下来想一想</h2>
      <ul>${t.closing.recap.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="gs-closing-q"><b>想一想：</b>${esc(t.closing.question)}</p>
      <p class="gs-closing-tip">可以把答案写在纸上，或者讲给家人听；不用提交到任何地方。</p>
    </section>
    ${(t.topicLinks && t.topicLinks.length) ? `<section class="gs-card gs-trail-topics" aria-labelledby="gsTrailTopicsTitle">
      <h2 id="gsTrailTopicsTitle">读这条路线，还能顺带学这些主题</h2>
      <ul class="gs-trail-topic-list">${t.topicLinks.map(x => `<li><a href="https://diuci.com/topics/${esc(x.slug)}/"><b>${esc(x.title)}</b><span>${esc(x.reason)}</span></a></li>`).join('')}</ul>
      <p class="gs-tip">每个主题学习包有六步跨站顺序和三道自测题，15 分钟就能走一圈。</p>
    </section>` : ''}
    <p class="gs-sheet-link no-print"><a href="${R}gushi/dan/lu/${esc(t.id)}/">打印这条路线阅读单（A4）→</a></p>
    <nav class="cd-nav gs-prevnext"><a href="${R}gushi/lu/">← 全部路线</a><a href="${R}gushi/quanbu/">去全部故事 →</a></nav>
  </div>`;
  const script = `<script>
(function(){
  var KEY='${READ_KEY}', STEPS=${JSON.stringify(steps.map(x => ({ slug: x.story.slug, title: x.story.title, url: `${R}gushi/${x.story.slug}/` }))).replace(/</g, '\\u003c')};
  var read=[]; try{read=JSON.parse(localStorage.getItem(KEY)||'[]'); if(!Array.isArray(read))read=[];}catch(e){read=[];}
  var items=[].slice.call(document.querySelectorAll('.gs-trail-step'));
  function render(){
    var n=0, next=null;
    items.forEach(function(li){
      var slug=li.getAttribute('data-step'), ok=read.indexOf(slug)>=0;
      li.classList.toggle('is-read', ok);
      var m=li.querySelector('.gs-step-read'); if(m) m.hidden=!ok;
      if(ok)n++;
      var st=STEPS.filter(function(x){return x.slug===slug;})[0];
      if(st){ st.read=ok; if(!ok&&!next) next=st; }
    });
    var tx=document.getElementById('gsProgressText'), bar=document.getElementById('gsProgressBar');
    if(tx) tx.textContent='已读 '+n+' / '+items.length+' 站'; if(bar) bar.style.width=(items.length?Math.round(n*100/items.length):0)+'%';
    var nextA=document.getElementById('gsNextStep'), rev=document.getElementById('gsReviewTrail'), clr=document.getElementById('gsProgressClear');
    if(nextA){
      if(next){ nextA.href=next.url; var ni=STEPS.map(function(x){return x.slug;}).indexOf(next.slug); nextA.textContent=(n?('继续第 '+(ni+1)+' 站：'):'从第一站开始：')+next.title+' →'; nextA.hidden=false; if(rev) rev.hidden=true; }
      else if(items.length){ nextA.hidden=true; if(rev) rev.hidden=false; }
    }
    if(clr) clr.hidden=!(n>0);
  }
  var clear=document.getElementById('gsProgressClear');
  if(clear) clear.addEventListener('click',function(){ try{ localStorage.removeItem(KEY); }catch(e){} read=[]; render(); });
  window.addEventListener('gs-read-change',function(){ try{read=JSON.parse(localStorage.getItem(KEY)||'[]'); if(!Array.isArray(read))read=[];}catch(e){read=[];} render(); });
  render();
  (function(){
    var box=document.getElementById('gsOffline'); if(!box||!('caches' in window)) return;
    var CACHE='ciju-offline-pack-v1', urls=[];
    try{ urls=JSON.parse(box.getAttribute('data-offline-urls')||'[]'); }catch(e){}
    var stateEl=document.getElementById('gsOfflineState'), saveBtn=document.getElementById('gsOfflineSave'), clearBtn=document.getElementById('gsOfflineClear');
    function fmt(n){ return n>=1024*1024 ? (n/1048576).toFixed(1)+' MB' : Math.max(1,Math.round(n/1024))+' KB'; }
    async function refresh(){
      var n=0, bytes=0;
      try{
        if(await caches.has(CACHE)){
          var c=await caches.open(CACHE), keys=await c.keys(); n=keys.length;
          for(var i=0;i<keys.length;i++){ var r=await c.match(keys[i]); if(r){ try{ bytes+=(await r.clone().blob()).size; }catch(e){} } }
        }
      }catch(e){}
      if(stateEl) stateEl.textContent=n?('本机离线包：'+n+' 个页面，约 '+fmt(bytes)):'本机还没有保存离线包';
      if(clearBtn) clearBtn.hidden=!n;
      if(saveBtn&&!saveBtn.disabled) saveBtn.textContent=n?'更新本路线离线包':'离线保存本路线';
      return {n:n,bytes:bytes};
    }
    if(saveBtn) saveBtn.addEventListener('click',async function(){
      if(!urls.length) return;
      if(navigator.onLine===false){ if(stateEl) stateEl.textContent='当前离线，联网后再保存离线包。'; return; }
      saveBtn.disabled=true; saveBtn.textContent='正在保存…';
      var ok=0;
      try{
        var c=await caches.open(CACHE);
        for(var i=0;i<urls.length;i++){
          try{ var res=await fetch(urls[i],{cache:'reload'}); if(res&&res.ok){ await c.put(urls[i],res.clone()); ok++; } }catch(e){}
        }
      }catch(e){}
      saveBtn.disabled=false; var st=await refresh();
      if(stateEl) stateEl.textContent=ok===urls.length?('已保存 '+ok+' 个页面，断网也能读这条路线（约 '+fmt(st.bytes)+'）。'):('已保存 '+ok+' / '+urls.length+' 个页面，其余请联网后重试。');
      if(saveBtn) saveBtn.textContent=st.n?'更新本路线离线包':'离线保存本路线';
    });
    if(clearBtn) clearBtn.addEventListener('click',async function(){
      try{ await caches.delete(CACHE); }catch(e){}
      await refresh();
      if(stateEl) stateEl.textContent='已清理离线包，联网后可重新保存。';
    });
    refresh();
  })();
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
      <b>${esc(f.name)}</b><p>${esc(f.oneLine)}</p><em>${hasPage ? `出现在 ${f.storyCount} 篇故事里 · 看人物档案 ›` : `收录在《${esc(bySlug.get(f.storySlugs[0])?.title || '')}》`}</em><span class="gs-read-count" data-gs-read-count hidden></span>`;
    const slugList = JSON.stringify(f.storySlugs || []);
    return hasPage ? `<a class="gs-figure gs-figure-card" href="${R}gushi/renwu/${esc(f.id)}/" data-gs-slug-list="${esc(slugList)}">${inner}</a>` : `<div class="gs-figure gs-figure-card is-single" data-gs-slug-list="${esc(slugList)}">${inner}</div>`;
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
      <b>${esc(w.title)}</b><p>${esc(w.oneLine)}</p><em>${hasPage ? `关联 ${w.storyCount} 篇故事 · 打开典籍档案 ›` : `收录在《${esc(bySlug.get(w.storySlugs[0])?.title || '')}》`}</em><span class="gs-read-count" data-gs-read-count hidden></span>`;
    const slugList = JSON.stringify(w.storySlugs || []);
    return hasPage ? `<a class="gs-figure gs-figure-card" href="${R}gushi/shu/${esc(w.id)}/" data-gs-slug-list="${esc(slugList)}">${inner}</a>` : `<div class="gs-figure gs-figure-card is-single" data-gs-slug-list="${esc(slugList)}">${inner}</div>`;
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

/* ───────────────────────── S-04 故事阅读单（A4 可打印） ───────────────────────── */
function sheetControls(R, backHref, backLabel) {
  return `<div class="gs-sheet-controls no-print"><button type="button" class="gs-btn-main" onclick="window.print()">打印本页</button><a class="gs-btn-ghost" href="${esc(backHref)}">${esc(backLabel)}</a><a class="gs-btn-ghost" href="${R}gushi/dan/">全部阅读单</a></div>`;
}

function storySheetPage(s, g, idx) {
  const R = rel(3);
  const cy = [...(s.chengyu || [])].sort((a, b) => (a.role === 'primary' ? -1 : 0) - (b.role === 'primary' ? -1 : 0))[0] || null;
  const quiz = (s.quiz || []).slice(0, 2);
  const glossary = (s.glossary || []).slice(0, 6);
  const hero = `<section class="gs-hero gs-hero-sm gs-sheet-hero no-print"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/dan/">阅读单</a> › <span>${esc(s.title)}</span></nav>
    <span class="hero-kicker">故事阅读单 · 单篇</span>
    <h1>${esc(s.title)} · 阅读单</h1>
    <p class="gs-hook">A4 纵向可打印：读故事、认成语、做两道小问答，再画一画或写一写。</p>
    ${sheetControls(R, `${R}gushi/${s.slug}/`, `回故事《${s.title}》`)}
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-wrap-narrow gs-sheet-wrap">
    <div class="gs-sheet">
      <div class="gs-sheet-meta"><span>故事馆 · 故事阅读单</span><b>${esc(s.title)}</b><span>姓名：__________　日期：__________</span></div>
      <h2 class="gs-sheet-title">${esc(s.title)}</h2>
      <p class="gs-sheet-sub">${esc(s.kind)} · ${esc(s.era)} · 约 ${s.readingMinutes} 分钟 · ${esc(s.ageRange)} · ${esc(s.readingMode || '')}</p>
      <section class="gs-sheet-sec"><h3>一、故事梗概</h3><p>${esc(s.hook)}</p><p>${esc(s.takeaway)}</p></section>
      <section class="gs-sheet-sec"><h3>二、成语卡</h3>${cy ? `<div class="gs-sheet-cy"><div class="gs-sheet-cy-head"><b>${esc(cy.word)}</b><em>${esc(cy.pinyin || '')}</em><span>${cy.role === 'primary' ? '本篇核心成语' : '故事里的成语'}</span></div><blockquote>${esc(cy.quote)}</blockquote><p>${esc(cy.note)}</p></div>` : `<p>${esc(s.hook)}</p>`}
        ${glossary.length ? `<p class="gs-sheet-gloss"><b>生字词小助手：</b>${glossary.map(x => `${esc(x.word)}（${esc(x.pinyin)}）`).join('、')}</p>` : ''}
      </section>
      <section class="gs-sheet-sec"><h3>三、小问答</h3>${quiz.map((q, qi) => `<div class="gs-sheet-q"><p><b>${qi + 1}.</b> ${esc(q.q)}</p><p class="gs-sheet-opts">${q.options.map((o, oi) => `<span>${'ABCD'[oi]}. ${esc(o)}</span>`).join('　')}</p><p class="gs-sheet-line">我选：__________　　理由：__________________________________________</p></div>`).join('') || '<p class="gs-sheet-line">读完这篇故事，我最想记住的是：__________________________________________</p>'}</section>
      <section class="gs-sheet-sec gs-sheet-draw"><h3>四、画一画 / 写一写</h3><div class="gs-sheet-box"><span>画一画故事里最难忘的一幕</span></div><div class="gs-sheet-box gs-sheet-lines"><span>写一写：我想对故事里的________说……</span><i></i><i></i><i></i><i></i></div></section>
      <p class="gs-sheet-foot">丢词夺理 · 故事馆　|　读完可到 ${SITE.origin}/gushi/${esc(s.slug)}/ 做互动小问答</p>
    </div>
    <div class="gs-sheet-answers">
      <h2>参考答案 · 给家长和老师</h2>
      <p class="gs-sheet-sub">${esc(s.title)}（${esc(sourceOf(s))}）</p>
      ${quiz.map((q, qi) => `<p><b>${qi + 1}.</b> 答案：${esc(q.options[q.answer])}。${esc(q.explain)}</p>`).join('') || '<p>本篇为开放阅读，答案不唯一，鼓励孩子说出自己的理由。</p>'}
      ${(s.chatPrompts || []).length ? `<h3>读完聊一聊（没有标准答案）</h3><ol>${s.chatPrompts.map(q => `<li>${esc(q)}</li>`).join('')}</ol>` : ''}
      <p class="gs-sheet-foot">答案页可单独打印或折叠；和孩子对答案时，先听听孩子的理由。</p>
    </div>
  </div>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'LearningResource', name: `${s.title} · 故事阅读单`, description: `${s.hook} 可打印 A4 故事阅读单。`, url: SITE.origin + '/gushi/dan/' + s.slug + '/', learningResourceType: '可打印阅读单', inLanguage: 'zh-CN', isPartOf: { '@type': 'CollectionPage', name: '故事阅读单', url: SITE.origin + '/gushi/dan/' } };
  return pageMeta(`${s.title} · 故事阅读单（A4 可打印）`, `${s.title}可打印阅读单：故事梗概、成语卡、两道小问答、画一画写一写留白，附参考答案页。`, `gushi/dan/${s.slug}/`, 3, 'page-gushi page-gushi-sheet', hero, content, jsonld);
}

function sourceOf(s) {
  const wt = s.source && s.source.workTitle ? s.source.workTitle : '';
  return `${wt}${s.source && s.source.chapter ? ' · ' + s.source.chapter : ''}`;
}

function trailSheetPage(t, g) {
  const R = rel(4);
  const bySlug = storyBySlugMap(g);
  const steps = t.stepsResolved.map(st => ({ ...st, story: bySlug.get(st.slug) })).filter(x => x.story);
  const totalMin = minutesOf(steps.map(x => x.story));
  const hero = `<section class="gs-hero gs-hero-sm gs-sheet-hero no-print"><div class="wrap gs-wrap gs-wrap-narrow">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <a href="${R}gushi/dan/">阅读单</a> › <span>${esc(t.title)}</span></nav>
    <span class="hero-kicker">故事阅读单 · 路线</span>
    <h1>${esc(t.title)} · 路线阅读单</h1>
    <p class="gs-hook">一条路线一张单：按站读故事，读一篇勾一站，最后把想法写下来。</p>
    ${sheetControls(R, `${R}gushi/lu/${t.id}/`, `回路线《${t.title}》`)}
  </div></section>`;
  const content = `<div class="wrap gs-wrap gs-wrap-narrow gs-sheet-wrap">
    <div class="gs-sheet">
      <div class="gs-sheet-meta"><span>故事馆 · 路线阅读单</span><b>${esc(t.title)}</b><span>姓名：__________　日期：__________</span></div>
      <h2 class="gs-sheet-title">${esc(t.title)}</h2>
      <p class="gs-sheet-sub">${esc(t.subtitle)} · 共 ${steps.length} 站 · 约 ${totalMin} 分钟</p>
      <section class="gs-sheet-sec"><h3>一、路线导读</h3><p>${esc(t.intro)}</p></section>
      <section class="gs-sheet-sec"><h3>二、阅读站点</h3><ol class="gs-sheet-stations">${steps.map((x, i) => `<li><p><b>第 ${i + 1} 站　${esc(x.story.title)}</b> <span class="gs-sheet-check">□ 已读</span></p><p>${esc(x.why)}</p><p class="gs-sheet-line">这一站我最想记住的一句话：________________________________________</p></li>`).join('')}</ol></section>
      <section class="gs-sheet-sec"><h3>三、路线收束</h3><p>${esc(t.closing.question)}</p><ol class="gs-sheet-recap">${t.closing.recap.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="gs-sheet-line">我的想法：__________________________________________________________</p><p class="gs-sheet-line">__________________________________________________________________</p></section>
      <section class="gs-sheet-sec gs-sheet-draw"><h3>四、画一画 / 写一写</h3><div class="gs-sheet-box"><span>为这条路线画一幅路线图或人物画</span></div><div class="gs-sheet-box gs-sheet-lines"><span>如果要推荐给同学，我会这样介绍这条路线：</span><i></i><i></i><i></i><i></i></div></section>
      <p class="gs-sheet-foot">丢词夺理 · 故事馆　|　路线页：${SITE.origin}/gushi/lu/${esc(t.id)}/</p>
    </div>
    <div class="gs-sheet-answers">
      <h2>路线回顾 · 给家长和老师</h2>
      <p class="gs-sheet-sub">${esc(t.title)}（${steps.length} 站）</p>
      <p><b>收束问题：</b>${esc(t.closing.question)}</p>
      <p>这是开放性问题，没有唯一答案。可以听孩子用自己的话说出想法，再对照下面的要点一起回顾：</p>
      <ul>${t.closing.recap.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="gs-sheet-foot">如需每个故事的问答答案，可使用单篇阅读单；也可到路线页查看每站的互动小问答。</p>
    </div>
  </div>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'LearningResource', name: `${t.title} · 路线阅读单`, description: `${t.subtitle} 可打印 A4 路线阅读单。`, url: SITE.origin + '/gushi/dan/lu/' + t.id + '/', learningResourceType: '可打印阅读单', inLanguage: 'zh-CN', isPartOf: { '@type': 'CollectionPage', name: '故事阅读单', url: SITE.origin + '/gushi/dan/' } };
  return pageMeta(`${t.title} · 路线阅读单（A4 可打印）`, `${t.title}路线阅读单：站点清单、每站阅读理由、路线收束思考与画一画写一写留白。`, `gushi/dan/lu/${t.id}/`, 4, 'page-gushi page-gushi-sheet', hero, content, jsonld);
}

function sheetsIndexPage(g) {
  const R = rel(2);
  const hero = `<section class="hero gs-hero gs-hero-sm"><div class="wrap gs-wrap">
    <nav class="crumb"><a href="${R}gushi/">故事馆</a> › <span>阅读单</span></nav>
    <span class="hero-kicker">故事馆 · 阅读单</span>
    <h1>把故事读成一张纸</h1>
    <p class="hero-sub">${g.stories.length} 篇故事各有单篇阅读单，${g.trails.length} 条路线各有一套路线阅读单。A4 纵向、黑白清晰、答案独立一页，浏览器直接打印即可。</p>
    <div class="hero-hot"><a href="${R}gushi/quanbu/">全部故事</a><a href="${R}gushi/lu/">阅读路线</a><a href="https://diuci.com/sheets/">主站其他学习单</a></div>
  </div></section>`;
  const content = `<div class="wrap gs-wrap">
    <section class="gs-card"><h2>路线阅读单（${g.trails.length} 套）</h2><div class="gs-sheet-grid">${g.trails.map(t => `<a class="gs-sheet-card" href="${R}gushi/dan/lu/${esc(t.id)}/"><span>路线阅读单</span><b>${esc(t.title)}</b><em>${esc(t.subtitle)}</em><i>打开打印页 →</i></a>`).join('')}</div></section>
    <section class="gs-card"><h2>单篇故事阅读单（${g.stories.length} 套）</h2><div class="gs-sheet-grid">${g.stories.map(s => `<a class="gs-sheet-card" href="${R}gushi/dan/${esc(s.slug)}/"><span>${esc(s.kind)} · 约 ${s.readingMinutes} 分钟</span><b>${esc(s.title)}</b><em>${esc(s.hook)}</em><i>打开打印页 →</i></a>`).join('')}</div></section>
    <p class="gs-tip">阅读单内容来自故事馆同一份内容真源：梗概、成语卡、小问答与聊一聊均与线上故事页一致。答案页在打印时自动另起一页，可按需只打印前一页。</p>
  </div>`;
  return pageMeta('故事阅读单（A4 可打印）', `故事馆可打印阅读单：${g.stories.length} 篇故事单篇阅读单与 ${g.trails.length} 套路线阅读单，含梗概、成语卡、小问答、画一画写一写与参考答案。`, 'gushi/dan/', 2, 'page-gushi page-gushi-list', hero, content, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '故事馆 · 阅读单', url: SITE.origin + '/gushi/dan/' });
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
  const relGraph = buildRelationGraph(g);
  add('gushi/guanxi/index.html', relationMapPage(g, relGraph));
  add('gushi/dan/index.html', sheetsIndexPage(g));
  g.stories.forEach((s, i) => add(`gushi/dan/${s.slug}/index.html`, storySheetPage(s, g, i)));
  g.trails.forEach(t => add(`gushi/dan/lu/${t.id}/index.html`, trailSheetPage(t, g)));
  return pages;
}

export function gushiPageRels(g) {
  return buildGushi(g).map(p => p.rel);
}