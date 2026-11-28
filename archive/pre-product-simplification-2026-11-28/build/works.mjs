// 作品原文字典器 v2（「原文」功能，方案 A，见 data/原文功能计划-2026-08-12.md）
// 读 load.mjs 的 D.works（来自 xlsx「作品原文」sheet，作品粒度存）→ 产出两级数据：
//   ① data/works.meta.json.gz —— 栏目页目录（无全文）：{v,count,meta,list:[{n,a,d,mode,type,era,c,g}]}
//   ② data/works.json.gz      —— 详情页全文：{v,count,items:{name:{n,a,d,mode,t,src,note,g}}}
// 分片零改动：记录已有 w（作品名），前端拿 w 直接查字典。
// v2 关键优化：
//   - g 字段 = 该作品下全部已收录拆句的 gid 数组（构建期 D.pieces 已按下标赋 gid）：
//     详情页「同篇拆句」直接 fetchItems(g)，零索引依赖、零查询往返。
//   - type/era 派生：栏目页分门别类（类型/朝代组）浏览，无需前端全量分组。
//   - 栏目页只拉 meta（~70KB），全文按需，避免列表浏览下载 443KB 全文。
// 消费点：①卡片/详情跳转原文详情页 ②搜索二次召回 ③同篇互推 ④拆句候选清单。
import zlib from 'node:zlib';

/* ── 类型派生（保守规则，优先级从高到低；古典缺省归「诗」）── */
const TYPE_RULES = [
  // 蒙学
  [/(三字经|千字文|弟子规|百家姓|幼学琼林|声律启蒙|笠翁对韵|增广贤文|名贤集|昔时贤文|龙文鞭影|蒙求|太公家教|朱子家训|治家格言|格言联璧)/, '蒙学'],
  // 佛道经典
  [/(心经|金刚经|坛经|华严经|法华经|楞严经|圆觉经|无量寿经|地藏经|维摩诘经|百喻经|法句经|金光明经|药师经|楞伽经|五灯会元|景德传灯录|指月录|六祖坛经|阿弥陀经|涅槃经|佛说|禅宗|证道歌|善财童子)/, '佛经'],
  [/(道德经|清静经|阴符经|太上感应篇|太乙金华|黄庭经|抱朴子|南华经|文始真经|冲虚经|通玄真经)/, '道经'],
  // 史传
  [/(史记|汉书|后汉书|三国志|晋书|宋书|南齐书|梁书|陈书|魏书|北齐书|周书|隋书|南史|北史|旧唐书|新唐书|旧五代史|新五代史|宋史|辽史|金史|元史|明史|清史稿|资治通鉴|续资治通鉴|通鉴纪事本末|战国策|国语|左传|公羊传|谷梁传|竹书纪年|逸周书|世说新语|晏子春秋|吴越春秋|越绝书|华阳国志|东观汉记|通典|文献通考|贞观政要)/, '史传'],
  // 子部诸子
  [/(论语|孟子|大学|中庸|荀子|韩非子|墨子|管子|列子|庄子|老子|孔子家语|公孙龙子|鬼谷子|商君书|慎子|申子|尹文子|邓析子|孙膑兵法|尉缭子|六韬|司马法|吴子|三十六计|孙子兵法|孙子|吕氏春秋|淮南子|春秋繁露|论衡|盐铁论|新语|法言|中说|文中子|潜夫论|昌言|抱朴子|世说|颜氏家训|了凡四训|呻吟语|菜根谭|小窗幽记|幽梦影|围炉夜话|省心录|省心杂言|厚黑学)/, '子部'],
  // 医典
  [/(黄帝内经|素问|灵枢|伤寒论|金匮要略|本草纲目|神农本草经|千金方|千金翼方|温病条辨|难经|脉经|肘后方|外台秘要|药性赋|汤头歌诀|医学三字经)/, '医典'],
  // 词（词牌：常见词牌名或「·」分隔的篇目名含词牌）
  [/(菩萨蛮|蝶恋花|鹧鸪天|水调歌头|念奴娇|满江红|沁园春|西江月|如梦令|卜算子|清平乐|浣溪沙|虞美人|南乡子|江城子|临江仙|定风波|水龙吟|贺新郎|鹊桥仙|渔家傲|踏莎行|浪淘沙|采桑子|相见欢|忆江南|望江南|声声慢|点绛唇|生查子|木兰花|青玉案|一剪梅|苏幕遮|雨霖铃|八声甘州|摸鱼儿|永遇乐|扬州慢|暗香|疏影|兰陵王|六丑|花犯|桂枝香|齐天乐|绮罗香|高阳台|琐窗寒|解连环|瑞鹤仙|祝英台近|东风第一枝|莺啼序|醉花阴|南歌子|千秋岁|少年游|醉落魄|长相思|鹧鸪天|钗头凤|蝶恋花|破阵子|西江月|临江仙|南乡子|菩萨蛮|清平乐|虞美人|如梦令|忆秦娥|调笑令|竹枝词|杨柳枝|十六字令|渔歌子|捣练子|忆王孙|昭君怨|眼儿媚|柳梢青|太常引|行香子|风入松|满庭芳|凤凰台上忆吹箫|昭君怨|画堂春|谢池春|烛影摇红|锦缠道|探芳信|瑶台聚八仙|长亭怨慢|天仙子|昼夜乐|二色莲|剪牡丹|惜分飞|芭蕉雨|疏帘淡月|洞仙歌|金缕曲|百字令)/, '词'],
  // 曲（曲牌）
  [/(天净沙|山坡羊|沉醉东风|普天乐|四块玉|卖花声|红绣鞋|水仙子|蟾宫曲|折桂令|朝天子|塞鸿秋|鹦鹉曲|黑漆弩|楚天遥|清江引|寿阳曲|落梅风|金字经|殿前欢|梧叶儿|小桃红|大德歌|醉太平|寄生草|拨不断|庆东原|凭阑人|一半儿|喜春来|阳春曲|寨儿令|柳营曲|满庭芳|十二月|尧民歌|骂玉郎|感皇恩|采茶歌|端正好|滚绣球|叨叨令|脱布衫|小梁州|醉高歌|红芍药|鲍老儿|耍孩儿|煞|尾声|雁儿落|得胜令|新水令|驻马听|乔牌儿|甜水令|折桂令|雁儿落|梅花酒|收江南|鸳鸯煞|夜行船|风入松|拔不断|金盏儿|醉中天|快活三|朝天子|调笑令|圣药王|络丝娘|小络丝娘|东原乐|搅筝琶|锦上花|清江引|碧玉箫|沽美酒|太平令|荆山玉|竹枝歌|水仙子|双调|中吕|南吕|仙吕|正宫|越调|商调|黄钟|般涉调|大石调|小石调|高平调|道宫|散曲|杂剧)/, '曲'],
  // 赋
  [/(赋)$/, '赋'],
  // 文（记/序/表/书/论/说/传/铭/碑/诔/祭/赞/颂/辞/启/疏/檄/诏/策/对/问/难/辩/解/原/戒/箴/训/志/录/跋/题跋/)
  [/(记|序|表|书|论|说|传|铭|碑|诔|祭文|赞|颂|辞|启|疏|檄|诏|策|对问|难|辩|解|原|戒|箴|训|志|录|跋|题跋|赋|檄文|上书|奏议|奏章|表文|说帖|箴言|赠序|自序|后序|题记|游记|杂记|笔记|随笔|文)$/, '文'],
  // 诗词曲集与民歌
  [/(诗经|楚辞|古诗十九首|乐府|民歌|敦煌曲子|越人歌|敕勒歌|木兰诗|陌上桑|孔雀东南飞|长歌行|西洲曲|采莲曲|子夜歌|华山畿|团扇歌|碧玉歌|桃叶歌|乌栖曲|估客乐|懊侬歌|读曲歌|近代曲辞|杂曲歌辞|横吹曲辞|相和歌辞|清商曲辞)/, '诗'],
];

// 朝代组（复用 load.mjs eraOf 口径）
function eraOfWork(d, a) {
  const dyn = (d || '').trim();
  if (/近代|现代|当代/.test(dyn)) return '近现代';
  if (/英国|美国|法国|德国|俄国|日本|奥地利|古希腊|古罗马|印度|波斯|阿拉伯|西班牙|意大利|希腊|挪威|丹麦|瑞典|波兰|捷克|爱尔兰|匈牙利|芬兰|瑞士|荷兰|比利时|葡萄牙|土耳其|埃及|以色列|朝鲜|韩国|苏联|德国|捷克|外国|欧洲|美洲|亚洲|非洲|大洋洲|哥伦比亚|阿根廷|智利|巴西|加拿大|新西兰|犹太|圣卢西亚|黎巴嫩/.test(dyn)) return '外国';
  if (/先秦|春秋|战国|周|西周|东周/.test(dyn)) return '先秦';
  if (/秦|汉|西汉|东汉|三国|魏|蜀|吴|晋|西晋|东晋|南北朝|南朝|北朝|北魏|南齐|北齐|梁|陈|魏晋|南朝梁|南朝宋|十六国|前秦|后秦|北周/.test(dyn)) return '汉魏六朝';
  if (/隋|唐|初唐|盛唐|中唐|晚唐|五代|五代十国/.test(dyn)) return '隋唐';
  if (/宋|北宋|南宋|辽|金|西夏/.test(dyn)) return '两宋';
  if (/元|明|清/.test(dyn)) return '元明清';
  if (/佛|道|释|禅/.test(dyn)) return '佛道';
  // 无年代：按档位兜底（近现代/外文原文多为 ctx）
  if (!dyn) return '';
  return '其他';
}

function typeOf(name) {
  const n = String(name || '');
  for (const [re, type] of TYPE_RULES) if (re.test(n)) return type;
  // 缺省：无明确类型特征的古典作品归「诗」（绝大多数单篇诗作）
  return '诗';
}

export function buildWorks(D, { write }) {
  const works = D.works;
  // 反查年代 + 覆盖数 + gid 列表（D.pieces 已按下标赋 gid，见 build.mjs）
  const dynOf = {};
  const wCount = {};
  const gidsOf = {};
  for (const p of D.pieces) {
    const w = (p.w || '').trim();
    if (!w) continue;
    wCount[w] = (wCount[w] || 0) + 1;
    if (!dynOf[w] || (p.d || '')) dynOf[w] = p.d || '';
    (gidsOf[w] = gidsOf[w] || []).push(p.gid);
  }

  const items = {};
  const list = [];
  for (const [name, w] of works) {
    const d = dynOf[name] || '';
    const mode = w.mode;
    const g = gidsOf[name] || [];
    const item = {
      n: w.n, a: w.a, d, mode, t: w.t, src: w.src, note: w.note || '', g
    };
    items[name] = item;
    list.push({
      n: w.n, a: w.a, d, mode,
      type: typeOf(w.n), era: eraOfWork(d, w.a),
      c: wCount[name] || 0, g
    });
  }

  // ① 栏目页目录（无全文）：列表页/分组浏览只拉这个
  // 作者列可能为「陆游、唐琬」等多作者合并写法——byAuthor 按拆分后去重统计
  const splitA = s => String(s || '').split(/[、,，]/).map(x => x.trim()).filter(Boolean);
  const byAuthor = new Set();
  for (const x of list) for (const a of splitA(x.a)) if (a && a !== '佚名') byAuthor.add(a);
  const metaPayload = {
    v: 2,
    count: list.length,
    meta: { covered: list.reduce((s, x) => s + x.c, 0), byAuthor: byAuthor.size },
    list
  };
  const metaPlain = JSON.stringify(metaPayload);
  const metaGz = zlib.gzipSync(Buffer.from(metaPlain, 'utf8'), { level: 6 });
  write('data/works.meta.json.gz', metaGz);

  // ② 详情页全文
  const payload = { v: 2, count: items.length || Object.keys(items).length, items };
  const plain = JSON.stringify(payload);
  const gz = zlib.gzipSync(Buffer.from(plain, 'utf8'), { level: 6 });
  write('data/works.json.gz', gz);

  // 统计
  let covered = 0;
  for (const [name] of works) covered += (wCount[name] || 0);
  return {
    count: Object.keys(items).length, covered,
    bytes: plain.length, gz: gz.length,
    metaBytes: metaPlain.length, metaGz: metaGz.length,
    byAuthor: metaPayload.meta.byAuthor,
    types: [...new Set(list.map(x => x.type))],
    eras: [...new Set(list.map(x => x.era || '未知'))]
  };
}
