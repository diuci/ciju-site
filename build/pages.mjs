import { layout } from './templates.mjs';
import { esc } from './util.mjs';
import { SITE } from './site.config.mjs';
import { JQ } from './content.mjs';

/* ── 首页的「关于 / 二十四节气」视图：阶段 I 起不再单独成页，改为首页内嵌、由查询字符串 ?view=about / ?view=jq 切换 ── */
function aboutView() {
  return `<section id="view-about" class="view-page" data-title="关于" hidden>
<div class="wrap prose">
<p>人在某些时刻是需要一句话的。</p>
<p>爬到山顶风灌进衣服的时候，站在江边看水一直流走的时候，查到分数手还在抖的时候，把人送进安检口那边的时候，凌晨两点写字楼只剩自己这盏灯的时候——心里明明翻涌着东西，打开输入框却只敲得出"绝了""破防了""好美啊"。</p>
<p>不是没有感受，是没有词。</p>
<p>积累馆就是干这个的：把公版好词好句拆成能直接用的短句，按<b>具体处境</b>码放整齐；再配歇后语、成语典故、名言警句、对联库与每日好句仿写，攒一句就能用。不按"唐诗宋词元曲"分，那是给做题用的；按"爬到山顶那一刻""查到成绩、放榜、录取""发现父母老了"分，因为你是带着处境来的，不是带着朝代来的。</p>

<h2>这里跟别的诗词站有什么不一样</h2>
<ul>
<li><b>拆开用。</b>一首《定风波》能拆出四句，"莫听穿林打叶声""一蓑烟雨任平生""也无风雨也无晴"各归各的场景，你要哪句拿哪句，不用背全篇。</li>
<li><b>一句多挂。</b>同一句话在不同处境下都成立的，就同时出现在多个场景里。"行到水穷处，坐看云起时"既在"一个人在路上"，也在"很努力但没有结果"，还在"放下、算了、不争了"。</li>
<li><b>标了怎么用。</b>每句下面有一行"怎么用"，告诉你这句适合发在哪、配什么图、会不会显得用力过猛。这是本站最花功夫的部分。</li>
<li><b>标了长度。</b>极短的（12 字以内）适合当签名、当标题、当口播；偏长的适合写在长文里。挑之前先看这个。</li>
<li><b>只收公版。</b>公开词句只保留可证公版的中国古典名句与从仓内公版古诗文选编的摘句；另设歇后语、成语典故、名言警句、对联与每日好句仿写，每条标明来源与许可。</li>
</ul>

<h2>收录与权利状态</h2>
<p>本站只公开展示可证公版（中国古典 1911 年前作品）与从仓内公版古诗文选编的摘句，全部逐条完成版权判级；其余存量词句已从公开口径下架留档，不再展示或进入搜索。</p>

<h2>关于准确性</h2>
<p>中文互联网上流传的"名人名言"里有相当一部分是伪造的，尤其挂在鲁迅、张爱玲、泰戈尔、村上春树、尼采名下的。本站收录时的原则是：<b>拿不准出处的宁可不收</b>。无署名的句子不挂在名人名下，而是按来源归类——出自典籍的标典籍，口耳相传的标谚语，节气节日的标节令，当代流传又确实查不到出处的，老实标为"出处待考"。若你发现错漏，非常欢迎指出。</p>

<h2>版权、隐私与纠错</h2>
<p>全站许可、来源、隐私与侵权处理统一见 <a href="https://diuci.com/legal/">主站法律中心</a>。</p>
</div></section>`;
}
function jqIndexView(D) {
  const byS = new Map();
  D.pieces.forEach(p => (p.s || []).forEach(s => byS.set(s, (byS.get(s) || 0) + 1)));
  const cards = JQ.map(j => {
    const sid = j.scene || j.id;
    const n = byS.get(sid) || 0;
    return `<a class="jq-card" href="./scenes/?type=jq&id=${j.id}"><b>${esc(j.name)}</b><em>${esc(j.date)}</em><span>${esc(j.time.split('·')[0])}</span><small>${n} 句</small></a>`;
  }).join('');
  const now = new Date();
  return `<section id="view-jq" class="view-page" data-title="二十四节气" hidden>
<div class="wrap"><div class="jq-grid">${cards}</div>
<p class="jq-tip">今天是 ${esc(now.getMonth() + 1)} 月 ${esc(now.getDate())} 日——看看你正走在哪个节气里。</p></div></section>`;
}

/* ── 首页 ───────────────────────────────────── */
export function homePage(D) {
  const R = './';
  // 二十四节气文化数据注入（首页"今日"区块用：节气名/日期/三候/民俗/农谚/饮食）
  const jqScript = `<script>window.__JQ_DATA=${JSON.stringify(JQ.map(j => ({ id: j.id, name: j.name, date: j.date, time: j.time, folk: j.folk, proverb: j.proverb, food: j.food })))}<\/script>`;
  // 服务端只兜底渲染常驻的常用提示词；首页加载后 app.js / today.js 会按当天时令重排（时令 + 常用）
  // v2.1 小朋友优先（C1）：直接落到 29 个「小朋友写话」场景（kid-*），先给最常用的 12 个。
  const staples = ['kid-spring', 'kid-snow', 'kid-moon', 'kid-flower', 'kid-pet', 'kid-family', 'kid-friend', 'kid-happy', 'kid-festival', 'kid-food', 'kid-travel', 'kid-rain'];
  const kidMap = Object.fromEntries((D.kidScenes || []).map(k => [k.id, k]));
  const hero = `<section class="hero">
  <div class="wrap">
    <span class="hero-kicker">写春天 · 写月亮 · 写小心思</span>
    <h1>想说的话，这儿有一句</h1>
    <p class="hero-sub">写春天、写月亮、写妈妈、写小狗——按你心里的那一刻，找一句现成的。</p>
    <div class="hero-search-wrap" data-nearme>
      <form class="hero-search" action="https://diuci.com/search/" method="get">
        <input type="search" name="q" placeholder="全站搜：古诗文、词句、字谜…" aria-label="全站搜索">
        <button type="submit">全站搜</button>
        <button type="button" class="hs-geo" data-geo-btn title="按你所在的地方找诗句" aria-label="📍 按地点找诗句">📍</button>
      </form>
      <div class="nm-out" data-geo-out></div>
    </div>
    <div class="hero-hot" aria-label="小朋友写话场景"><b style="align-self:center;font-family:var(--round)">小朋友写话：</b>
      ${staples.map(id => kidMap[id] ? `<a href="${R}scenes/?id=${id}">${esc(kidMap[id].chip || kidMap[id].name)}</a>` : '').join('')}
      <a href="${R}scenes/#kid">全部 29 个 ›</a>
      <button class="hot-random" type="button" data-random>随便来一句</button>
    </div>
    <span class="hero-doodle" aria-hidden="true"></span>
  </div>
</section>`;

  const cc = D.categoryCounts || { xiehouyu: 1500, chengyu: 1000, mingyan: 1000, duilian: 500, yanyu: 500 };
  const catsBlock = `<section class="g-block cat-entries" aria-label="积累馆品类入口">
  <h2 class="g-title"><span>好句、故事和游戏，这儿都有</span><span>好词好句 · 歇后语 · 成语典故 · 故事馆 · 名言警句 · 对联谚语</span></h2>
  <div class="entry-grid">
    <a class="entry-card entry-main" href="${R}scenes/"><b>好词好句</b><i>按处境找一句能用的：${D.pieces.length} 条公版可复制词句</i><em>进入 ›</em></a>
    <a class="entry-card" href="${R}xiehouyu/"><span class="ec-ico">歇</span><b>歇后语 ${cc.xiehouyu} 条</b><i>谐音 · 人物 · 生活 · 寓意</i><em>翻一翻 ›</em></a>
    <a class="entry-card" href="${R}chengyu/"><span class="ec-ico">成</span><b>成语典故 ${cc.chengyu} 个</b><i>出处原文 · 典故故事 · 例句</i><em>看典故 ›</em></a>
    <a class="entry-card entry-story" href="${R}gushi/"><span class="ec-ico">故</span><b>故事馆 ${cc.gushi || 36} 篇</b><i>成语故事 · 历史典故 · 神话寓言 · 阅读路线</i><em>读故事 ›</em></a>
    <a class="entry-card" href="${R}mingyan/"><span class="ec-ico">言</span><b>名言警句 ${cc.mingyan} 条</b><i>10 大主题 · 公版原文 · 白话</i><em>抄一句 ›</em></a>
    <a class="entry-card" href="${R}duilian/"><span class="ec-ico">联</span><b>对联库 ${cc.duilian} 副</b><i>名联与经典诗文对句</i><em>对一对 ›</em></a>
    <a class="entry-card" href="${R}yanyu/"><span class="ec-ico">谚</span><b>谚语与惯用语 ${cc.yanyu || 500} 条</b><i>谚语 300 · 惯用语 200</i><em>学一句 ›</em></a>
    <a class="entry-card entry-daily" href="${R}daily/"><span class="ec-ico">每</span><b>每日好句 · 仿写</b><i>每天一句，照着写一句</i><em>去仿写 ›</em></a>
  </div>
</section>`;
  const content = `<div class="wrap">
${catsBlock}
<section id="today" class="today" data-today hidden></section>
<div id="random" class="random-box" data-random-box hidden></div>
${D.scenesByGroup.filter(g => !['qingai', 'shengsi', 'shiyi'].includes(g.id)).map(g => `<section class="g-block">
  <h2 class="g-title"><a href="${R}scenes/?type=g&id=${g.id}">${esc(g.name)}</a><span>${esc(g.tag)}</span></h2>
  <div class="s-grid">
    ${g.scenes.map(s => `<a class="s-card" href="${R}scenes/?id=${s.id}">
      <b>${esc(s.name)}</b>
      <i>${esc(s.desc)}</i>
      <em>${D.bySceneMap[s.id].length} 句</em>
    </a>`).join('')}
  </div>
</section>`).join('')}
<p style="text-align:center;color:var(--ink-soft);font-size:var(--dc-fs-small);margin:6px 0 0">首页先收起「心动与情爱 / 生死与无常 / 失意与低谷」三组大朋友场景，<a href="${R}scenes/">全部场景在这里都能找到 →</a></p>

<section class="g-block">
  <h2 class="g-title"><a href="${R}moods/">按心情找</a><span>不知道该归到哪个场景时，从情绪进</span></h2>
  <div class="m-grid">
    ${D.moods.map(m => `<a class="m-card" href="${R}moods/?id=${m.id}"><b>${esc(m.name)}</b><i>${esc(m.desc)}</i><em>${D.byMoodMap[m.id].length}</em></a>`).join('')}
  </div>
</section>

<section class="g-block">
  <h2 class="g-title"><a href="${R}places/">按地点找</a><span>同一句诗，写在江南是软的，写在塞外是硬的</span></h2>
  <div class="m-grid">
    ${D.places.map(pl => `<a class="m-card" href="${R}places/?id=${pl.id}"><b>${esc(pl.name)}</b><i>${esc(pl.desc)}</i><em>${D.byPlaceMap[pl.id].length}</em></a>`).join('')}
  </div>
</section>

<section class="g-block">
  <h2 class="g-title"><a href="${R}authors/">收录最多的作者</a><span>点进去看他一个人的句子</span></h2>
  <div class="a-grid">
    ${D.authors.filter(a => !a.folk).slice(0, 40).map(a => `<a class="a-card" href="${R}authors/?id=${a.slug}">${esc(a.name)}<em>${a.pieces.length}</em></a>`).join('')}
  </div>
</section>
</div>`;

  const jsonld = {
    '@context': 'https://schema.org', '@type': 'WebSite',
    name: SITE.name, description: SITE.desc,
    url: SITE.origin + SITE.base,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: 'https://diuci.com/search/?q={search_term_string}' },
      'query-input': 'required name=search_term_string'
    }
  };
  return layout({ depth: 0, title: SITE.name, desc: SITE.desc, canonical: '', hero, content: content + jqScript, views: aboutView() + jqIndexView(D), jsonld, bodyClass: 'page-home' });
}
