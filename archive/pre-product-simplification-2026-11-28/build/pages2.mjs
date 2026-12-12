import { layout, nearMeBlock } from './templates.mjs';
import { esc } from './util.mjs';
import { SITE } from './site.config.mjs';

const R1 = '../';

/* ── 全部场景索引 ───────────────────────────── */
export function scenesIndexPage(D) {
  const desc = `${SITE.name}的全部 ${D.scenes.length} 个场景索引，按 ${D.groups.length} 大类归置，找到最像你此刻处境的那一个。`;
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>全部场景</span></nav>
    <h1>全部场景</h1>
    <p class="lead">${D.groups.length} 大类，${D.scenes.length} 个具体处境。不用想文学分类，找那个最像你现在的。</p>
  </div>
</section>`;
  const content = `<div class="wrap">
    ${D.scenesByGroup.map(g => `<section class="g-block">
    <h2 class="g-title"><a href="?type=g&id=${g.id}">${esc(g.name)}</a><span>${esc(g.tag)}</span></h2>
    <div class="s-grid">
      ${g.scenes.map(s => `<a class="s-card" href="${R1}scenes/?id=${s.id}"><b>${esc(s.name)}</b><i>${esc(s.desc)}</i><em>${D.bySceneMap[s.id].length} 句</em></a>`).join('')}
    </div>
  </section>`).join('')}
</div>`;
  return layout({ depth: 1, title: '全部场景', desc, canonical: 'scenes/', hero, content });
}

/* ── 心情索引 ───────────────────────────────── */
export function moodsIndexPage(D) {
  const desc = `按心情找词句：豪迈、苍凉、思念、释然、通透……共 ${D.moods.length} 种情绪。`;
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>按心情</span></nav>
    <h1>按心情找</h1>
    <p class="lead">说不清处境，但知道自己什么感觉的时候，从这里进。</p>
  </div>
</section>`;
  const content = `<div class="wrap"><div class="m-grid big">
    ${D.moods.map(m => `<a class="m-card" href="${R1}moods/?id=${m.id}"><b>${esc(m.name)}</b><i>${esc(m.desc)}</i><em>${D.byMoodMap[m.id].length}</em></a>`).join('')}
  </div></div>`;
  return layout({ depth: 1, title: '按心情找', desc, canonical: 'moods/', hero, content });
}

/* ── 地点索引 ───────────────────────────────── */
export function placesIndexPage(D) {
  const desc = `按地点找词句：江南、塞外、长安、故乡、他乡……共 ${D.places.length} 处地方，每处都收着与之相称的句子。`;
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>按地点</span></nav>
    <h1>按地点找</h1>
    <p class="lead">同一句诗，写在江南是软的，写在塞外是硬的。按地方进，找最对味的那一句。</p>
  </div>
</section>`;
  const content = `<div class="wrap">
    ${nearMeBlock()}
    <div class="m-grid big">
      ${D.places.map(pl => `<a class="m-card" href="${R1}places/?id=${pl.id}"><b>${esc(pl.name)}</b><i>${esc(pl.desc)}</i><em>${D.byPlaceMap[pl.id].length}</em></a>`).join('')}
    </div></div>`;
  return layout({ depth: 1, title: '按地点找', desc, canonical: 'places/', hero, content });
}

/* ── 作者索引：单一导航条 + 分门别类区块 ─────────
 * 顶部一条导航条按序列出全部等权分类（民间按来源分 5 类 + 署名作者 7 时期），
 * 下面按这些分类分块归组。单类型民间小类（节令时序/现代格言/现代无名短句）已并入相近组，
 * 不再出现「组名=卡名」的空壳分类。所有 11378 句 100% 覆盖、无隐藏桶、全部平级无主次。 */
export function authorsIndexPage(D) {
  const real = D.authors.filter(a => !a.folk);
  const folk = D.authors.filter(a => a.folk);
  const folkByName = new Map(folk.map(a => [a.name, a]));

  // 民间：按来源性质细分；单类型/过小的类（节令时序、现代格言、现代无名短句）并入相近组，
  // 古诗与戏文 + 谚语俗话 已合并为「古诗民谚」（8 类型），不再让「组名=卡名」的空壳分类占顶部导航位。
  const FOLK_GROUPS = [
    { key: 'dianji',  label: '典籍经卷',   hint: '经、传、语录、蒙学、兵医',        list: ['诗经', '儒家经典', '佛经', '道经', '贤文', '蒙学', '兵书', '医典', '古籍杂纂'] },
    { key: 'gushimin', label: '古诗民谚', hint: '无名氏诗歌、民歌、戏曲小说、农谚与口耳相传的老话', list: ['古诗十九首', '乐府民歌', '无名氏古诗', '小说戏曲', '农谚', '民谚', '谚语', '外国谚语'] },
    { key: 'jiehe',   label: '节令与贺辞', hint: '节气物候、楹联、祝颂、书信题赠',  list: ['节令时序语', '楹联', '祝颂贺语', '题赠书信语'] },
    { key: 'xiandai', label: '现代话语',   hint: '网络流行语、歌词、格言与出处待考的白话短句', list: ['网络流行语', '歌词', '现代格言', '现代无名短句'] },
  ].map(g => {
    const items = g.list.map(n => folkByName.get(n)).filter(Boolean).sort((a, b) => b.pieces.length - a.pieces.length);
    return { ...g, items, count: items.reduce((s, a) => s + a.pieces.length, 0) };
  }).filter(g => g.items.length);

  // 署名作者：按时期分组，年代不明并入近现代，空组不出现（不留 0 位的空壳分类）
  const ERA_ORDER = ['先秦', '汉魏六朝', '隋唐', '两宋', '元明清', '近现代', '外国'];
  const byEra = new Map();
  for (const a of real) {
    let e = a.era;
    if (!ERA_ORDER.includes(e)) e = '近现代';
    if (!byEra.has(e)) byEra.set(e, []);
    byEra.get(e).push(a);
  }
  const eraSections = ERA_ORDER
    .map(e => {
      const items = (byEra.get(e) || []).sort((a, b) => b.pieces.length - a.pieces.length);
      return { key: e, label: e, items, count: items.reduce((s, a) => s + a.pieces.length, 0) };
    })
    .filter(s => s.items.length);

  // 导航条顺序：民间 5 组 + 7 时期
  const navItems = [
    ...FOLK_GROUPS.map(g => ({ key: g.key, label: g.label, count: g.count })),
    ...eraSections.map(s => ({ key: s.key, label: s.label, count: s.count })),
  ];

  const total = D.authors.reduce((s, a) => s + a.pieces.length, 0);

  const desc = `${SITE.name}全部作者分类一览：民间按来源分 ${FOLK_GROUPS.length} 类（典籍、古诗民谚、节令联语、现代话语），署名作者按 ${eraSections.length} 个时期归置，共 ${navItems.length} 个等权分类、${total} 句，一句不落。`;

  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>作者</span></nav>
    <h1>全部作者</h1>
    <p class="lead">上面一条导航按序列出全部 ${navItems.length} 个分类——民间按来源分（典籍、古诗民谚、节令联语、现代话语），署名作者按时期分。点任一项直达对应区块；所有分类平级，没有主次之分。</p>
  </div>
</section>`;

  // 分类导航：与内容区作者卡（描边胶囊）刻意区分——实心填充 + 序号徽标 + 吸顶，
  // 一眼能认出「这是分类导航」而非内容卡片（详见 style.css .era-bar）。
  const bar = `<nav class="era-bar" aria-label="作者分类">
    ${navItems.map((it, idx) => `<a href="#cat-${it.key}"><em>${String(idx + 1).padStart(2, '0')}</em><b>${esc(it.label)}</b><i>${it.count}</i></a>`).join('')}
  </nav>`;

  const grid = list => `<div class="a-grid big">${list.map(a => `<a class="a-card" href="${R1}authors/?id=${a.slug}"><b>${esc(a.name)}</b><em>${a.pieces.length}</em></a>`).join('')}</div>`;

  const folkContent = FOLK_GROUPS.map(g => `<section class="g-block" id="cat-${g.key}">
    <h2 class="g-title">${esc(g.label)}<span>${esc(g.hint)} · ${g.count} 句</span></h2>
    ${grid(g.items)}
    ${g.key === 'xiandai' ? `<p class="muted">其中「现代无名短句」是当代流传、查不到确切出处的白话短句，已按场景、心情、地点分好类，从<a href="${R1}scenes/">全部场景</a>或<a href="${R1}moods/">按心情</a>进去更好找。</p>` : ''}
  </section>`).join('');

  const eraContent = eraSections.map(s => `<section class="g-block" id="cat-${s.key}">
    <h2 class="g-title">${esc(s.label)}<span>${s.items.length} 位 · ${s.count} 句</span></h2>
    ${grid(s.items)}
  </section>`).join('');

  const content = `<div class="wrap">
    ${bar}
    ${folkContent}
    ${eraContent}
  </div>`;

  return layout({ depth: 1, title: '全部作者', desc, canonical: 'authors/', hero, content });
}

export function searchPage(D) {
  const desc = '在站内搜索词句：可以搜句子本身、作者、出处，也可以直接搜你此刻的处境，比如"落榜""想家"；支持精确、组合、拼音模糊三种搜法。';
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>搜索</span></nav>
    <h1>搜一句</h1>
    <p class="lead">搜句子、搜作者、搜出处，或者直接搜你此刻的处境。空格分开就是「几个词都要有」，打拼音也能找（如 <code>libai</code> / <code>my</code>）。</p>
  </div>
</section>`;
  // 三种搜法 + 分面筛选的按钮全部走同一套 data-f / data-v 钩子，
  // 状态只存在 URL 的 query 里（可分享、可后退），由 assets/js/router.js 单点读写。
  const chip = (f, v, label, on = false) =>
    `<button type="button" class="chip${on ? ' on' : ''}" data-f="${f}" data-v="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  const content = `<div class="wrap">
  <form class="big-search" data-search-form autocomplete="off">
    <div class="bs-field">
      <input type="search" id="q" name="q" placeholder="比如：杜甫 / 想家 / 一个人吃饭" autocomplete="off" enterkeyhint="search" autofocus>
      <button class="bs-clear" type="button" data-clear hidden aria-label="清空">×</button>
    </div>
    <ul class="sg" data-suggest hidden></ul>
  </form>
  <div class="s-hist" data-history hidden>
    <span class="s-hist-label">历史搜索</span>
    <div class="s-hist-list" data-history-list></div>
    <button type="button" class="s-hist-clear" data-history-clear>清空</button>
  </div>
  <div class="s-hint">试试：${['dengding', 'xiangnian', 'jiaban', 'yigeren', 'songbie', 'chonglai'].map(id => `<button type="button" class="chip" data-fill="${esc(D.sceneMap[id].name)}">${esc(D.sceneMap[id].name)}</button>`).join('')}</div>
  <div class="filters s-filters" data-sfilters>
    <div class="f-row">
      <span class="f-label">搜法</span>
      ${chip('mode', '', '智能', true)}${chip('mode', 'exact', '精确整句')}${chip('mode', 'combo', '组合')}${chip('mode', 'fuzzy', '模糊·拼音')}
    </div>
    <div class="f-row">
      <span class="f-label">长度</span>
      ${chip('tier', '', '不限', true)}${chip('tier', 'short', '短')}${chip('tier', 'mid', '中等')}${chip('tier', 'long', '偏长')}
    </div>
    <div class="f-row">
      <span class="f-label">来源</span>
      ${chip('origin', '', '不限', true)}${chip('origin', 'classic', '古典')}${chip('origin', 'modern', '近现代')}${chip('origin', 'world', '外国')}
    </div>
    <div class="f-row">
      <span class="f-label">排序</span>
      ${chip('sort', '', '短句优先', true)}${chip('sort', 'long', '长句优先')}${chip('sort', 'id', '收录顺序')}
    </div>
  </div>
  <p class="s-status" data-status role="status" aria-live="polite">正在准备搜索…</p>
  <div id="results" class="q-list"></div>
  <p class="empty" data-search-empty hidden>没找到。换个说法试试，或者去<a href="${R1}scenes/">全部场景</a>里翻。</p>
  <noscript><p class="empty">站内搜索需要 JavaScript。也可以直接从<a href="${R1}scenes/">全部场景</a>、<a href="${R1}moods/">按心情</a>、<a href="${R1}authors/">按作者</a>翻。</p></noscript>
</div>`;
  return layout({ depth: 1, title: '搜索', desc, canonical: 'search/', hero, content, bodyClass: 'page-search', runtime: 'v2' });
}

/* ── 游戏栏目页（诗趣游戏：段位徽章 + 每日挑战 + 玩法卡片 + 错题本，由 games.js 渲染）── */
export function gamesIndexPage(D) {
  const desc = `${SITE.name}的诗词小游戏：填空挖字、诗谜、飞花令、拼句成篇、连词成句、猜场景 + 每日挑战——用全站 ${D.pieces.length} 条好词好句做成的玩法，答完还有段位与讲解。`;
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>诗趣游戏</span></nav>
    <h1>诗趣游戏</h1>
    <p class="lead">会背的诗句，不如玩一遍。六个玩法 + 每日挑战，都是从咱们这一万句好词好句里长出来的，答完每题都有讲解。</p>
  </div>
</section>`;
  const content = `<div class="wrap" data-games-index>
  <p class="s-status" data-games-stat role="status" aria-live="polite">正在加载游戏…</p>
  <div class="g-rankbar" data-games-rank hidden></div>
  <div data-games-daily></div>
  <div id="g-results" class="g-results"></div>
  <div class="g-mistakes" data-games-mistakes hidden></div>
  <noscript><p class="empty">游戏需要 JavaScript 运行。</p></noscript>
</div>`;
  return layout({ depth: 1, title: '诗趣游戏', desc, canonical: 'games/', hero, content, bodyClass: 'page-games' });
}

/* ── 原文栏目页（作品原文库，v2：目录由前端 works.js 从 works.meta.json.gz 渲染）── */
export function worksIndexPage(D) {
  const covered = D.pieces.filter(p => p.w && D.works.has((p.w || '').trim())).length;
  const desc = `${SITE.name}的原文库：收录 ${D.works.size} 篇作品原文，覆盖 ${covered} 条拆句。按作者、朝代、类型分门别类浏览，点进任一篇看完整原文与同篇拆句。`;
  const hero = `<section class="page-hero">
  <div class="wrap">
    <nav class="crumb"><a href="${R1}">首页</a> › <span>原文库</span></nav>
    <h1>原文库</h1>
    <p class="lead">一首诗、一阕词、一篇文章的完整出处。拆开的句子，在这里合拢回原篇。</p>
  </div>
</section>`;
  const TYPE_NAV = ['全部', '诗', '词', '曲', '文', '赋', '史传', '子部', '蒙学', '佛经', '道经', '医典', '近现代', '外国']
    .map(t => `<button type="button" class="chip w-type-chip${t === '全部' ? ' on' : ''}" data-wtype="${esc(t === '全部' ? '' : t)}">${esc(t)}</button>`).join('');
  const content = `<div class="wrap" data-works-index>
  <p class="s-status" data-works-stat role="status" aria-live="polite">正在加载原文库…</p>
  <div class="filters s-filters w-filters">
    <div class="f-row"><span class="f-label">类型</span>${TYPE_NAV}</div>
  </div>
  <div class="w-search"><input type="search" id="wq" placeholder="在原文库中检索（作品名 / 作者 / 原文片段）" aria-label="检索原文库"><button type="button" class="chip" id="wq-clear" hidden>清空</button></div>
  <div class="w-tabs" role="tablist">
    <button type="button" class="w-tab on" data-wtab="era">按朝代</button>
    <button type="button" class="w-tab" data-wtab="author">按作者</button>
    <button type="button" class="w-tab" data-wtab="list">全部篇目</button>
  </div>
  <div id="w-results" class="w-results"></div>
  <noscript><p class="empty">原文库需要 JavaScript 渲染。也可以从<a href="${R1}scenes/">全部场景</a>的词句卡片点「查看原文」进入。</p></noscript>
</div>`;
  return layout({ depth: 1, title: '原文库', desc, canonical: 'works/', hero, content, bodyClass: 'page-works' });
}
