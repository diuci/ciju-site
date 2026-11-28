// 数据装载 + 规范化 + 校验
// 数据源：data/词句数据.xlsx（唯一真源）。改数据只改这个 Excel，再跑 build。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { slugify, authorSlugTable, authorAlias, hash, charLen } from './util.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
// 默认读 data/词句数据.xlsx（唯一真源）。可用 CIJU_XLSX 环境变量临时指向其它数据源文件。
const XLSX_PATH = path.join(ROOT, 'data', process.env.CIJU_XLSX || '词句数据.xlsx');

const CLASSIC_DYN = ['先秦','春秋','战国','秦','汉','西汉','东汉','新','三国','魏','蜀','吴','晋','西晋','东晋','南北朝','南朝','北朝','北魏','后秦','前秦','十六国','南齐','北齐','梁','陈','隋','唐','初唐','盛唐','中唐','晚唐','五代','五代十国','宋','北宋','南宋','辽','金','西夏','元','明','清','汉乐府','乐府','近代','魏晋','周','西周','东周','南朝梁','南朝宋','唐宋','北周'];

function originOf(p) {
  const d = p.d || '';
  if (p.o) return 'world';
  if (CLASSIC_DYN.includes(d)) return 'classic';
  if (/现代|当代/.test(d)) return 'modern';
  if (!d) return 'modern';
  return 'world';
}

// ── 民间类型派生 ─────────────────────────────
// 无署名(佚名)记录按「作品/类型」归一为可浏览的民间类型，避免作者榜出现一个 3806 条的伪作者。
// 这些类型挂在「按作者」板块下的「民间」分组，仍可被搜索/场景/心情/地点浏览。
export const FOLK_TYPES = new Set([
  // 典籍经卷
  '诗经', '儒家经典', '佛经', '道经', '兵书', '医典', '蒙学', '贤文', '古籍杂纂',
  // 古诗与民歌
  '古诗十九首', '乐府民歌', '无名氏古诗',
  // 谚语俗话
  '农谚', '民谚', '谚语', '外国谚语',
  // 岁时节令
  '节令时序语',
  // 联语与戏文
  '楹联', '小说戏曲',
  // 祝颂与书信
  '祝颂贺语', '题赠书信语',
  // 流行话语
  '网络流行语', '歌词',
  // 现代无出处（格言体单列，其余进兜底桶）
  '现代格言', '现代无名短句'
]);

// 兜底桶名：无任何可考出处的现代白话短句，不作为「来源类型」参与顶部分类，页面单列
export const FOLK_FALLBACK = '现代无名短句';

// 作品列关键词 → 民间类型（顺序即优先级；细类必须排在泛类之前）
const FOLK_MAP = [
  [/五灯会元|指月录|景德传灯录|传灯录|坛经|佛|华严|楞严|圆觉|无量寿|地藏|法句|维摩诘|百喻|金刚|法华|金光明|心经|陀罗尼|楞伽|药师|禅门/, '佛经'],
  [/太上感应|清静经|太公家教|阴符|道藏|道德经|南华|抱朴子/, '道经'],
  [/黄帝|素问|灵枢|伤寒|本草|神农|千金方|医宗/, '医典'],
  [/孝经|论语|孟子|大学|中庸|儒家|礼记|尚书|周易|易经|左传|仪礼|周礼/, '儒家经典'],
  [/三十六计|孙子|六韬|尉缭|兵略|兵法|司马法|吴子/, '兵书'],
  [/百家姓|千字文|三字经|弟子规|蒙学|幼学|声律启蒙/, '蒙学'],
  [/增广贤文|名贤集|昔时贤文|警世贤文|贤文/, '贤文'],
  [/古诗十九首/, '古诗十九首'],
  // 诗经：含篇名写法（「秦风·蒹葭」这类没写「诗经」前缀的也要认出来）
  [/诗经|周南|召南|邶风|鄘风|卫风|王风|郑风|齐风|魏风|唐风|秦风|陈风|桧风|曹风|豳风|小雅|大雅|周颂|鲁颂|商颂|蒹葭|关雎|采薇|桃夭|木瓜|静女|柏舟|淇奥|鹿鸣|鹤鸣|蓼莪/, '诗经'],
  [/恪遵宪度|七十二候|节气|^立春$|^冬至$|^清明$/, '节令时序语'],
  [/楹联|联语|寿联|春联|对联|门联/, '楹联'],
  [/金瓶梅|水浒|西游|三国演义|红楼|杂剧|粜米|朝天子|元曲|散曲|戏文|话本|喻世|警世通言|醒世|拍案/, '小说戏曲'],
  [/木兰诗|十五从军征|越人歌|敦煌曲子|乐府|陌上桑|孔雀东南飞|敕勒歌|西洲曲|长歌行|古艳歌|^江南$|民歌|格萨尔|采莲/, '乐府民歌'],
  [/金缕衣|送别诗|题咏|绝弦|化用|无名氏/, '无名氏古诗'],
  [/山海经|焚书|抄本|杂纂|类书/, '古籍杂纂'],
  [/农谚/, '农谚'],
  [/民谚|医谚/, '民谚'],
  [/法国谚语|英文谚语|外国谚语|西班牙谚语|日本谚语/, '外国谚语'],   // 必须排在「谚语」之前，否则永不命中
  [/谚语|^谚$/, '谚语'],
  [/歌词/, '歌词'],
  [/格言|名言|箴言/, '现代格言'],
  [/网络|心灵鸡汤/, '网络流行语'],
];

// 空作品列的近现代佚名：命中传统谚语/农谚短语则归民间类型，否则归「现代常用语」
const PROVERB_LIST = [
  ['农谚', ['瑞雪兆丰年', '一分耕耘一分收获', '种瓜得瓜种豆得豆', '谷雨前后种瓜点豆', '清明前后种瓜点豆',
    '人误地一时', '地误人一年', '庄稼一枝花', '头伏萝卜二伏菜', '白露早寒露迟', '九九加一九', '麦收三月雨',
    '冬吃萝卜夏吃姜', '雷打惊蛰前', '一场秋雨一场寒', '天上鱼鳞斑', '蚂蚁搬家蛇过道', '燕子低飞要下雨',
    '朝霞不出门', '立秋雨绵绵', '麦盖三层被', '有钱难买五月旱', '六月连阴吃饱饭', '枣发芽种棉花',
    '柳毛开花点豆', '谷雨栽早秧', '小满芝麻芒种谷', '寒露两旁看早麦', '霜降摘柿子', '立秋十天遍地黄',
    '小暑大暑', '小寒大寒冷成冰团', '小雪不冷大雪不寒', '处暑不出头', '惊蛰春雷响', '寒露不摘棉',
    '芒种不种', '过了惊蛰节', '小满江河满', '小满不满', '白露身不露', '谷雨前后']],
  ['民谚', ['千里之行始于足下', '冰冻三尺非一日之寒', '磨刀不误砍柴工', '百闻不如一见', '实践出真知',
    '水涨船高', '众人拾柴火焰高', '三个臭皮匠', '吃一堑长一智', '良药苦口', '近水楼台先得月',
    '天下无难事', '只要功夫深', '路遥知马力', '远亲不如近邻', '患难见真情', '严师出高徒', '真金不怕火炼',
    '公说公有理', '在家千日好', '人心齐泰山移', '有理走遍天下', '听君一席话', '世上无难事', '一寸光阴一寸金',
    '失败是成功之母', '滴水穿石', '书到用时方恨少', '少壮不努力', '活到老学到老', '行行出状元', '玉不琢不成器',
    '学如逆水行舟', '满招损谦受益', '己所不欲', '滴水之恩',
    // 口头俗话（民间口传，非书面格言）
    '船到桥头', '车到山前', '身体是革命的本钱', '此处不留爷', '一分钱一分货', '多个朋友多条路',
    '人靠衣装', '好事多磨', '水到渠成', '铁杵磨成针', '留得青山在', '一口吃不成', '万事开头难',
    '不听老人言', '远水解不了', '亡羊补牢', '临阵磨枪', '巧妇难为', '众口难调', '三十年河东',
    '山不转水转', '人往高处走', '前人栽树', '笨鸟先飞', '勤能补拙', '熟能生巧', '有志者事竟成',
    '条条大路', '机会总是留给', '久病成医', '病来如山倒', '忠言逆耳', '知足常乐', '一年之计',
    '一日之计', '吃亏是福', '难得糊涂', '无巧不成书', '不怕慢就怕站', '艺高人胆大', '好汉不提当年勇']],
];

// 岁时节令：节气名 / 传统节日（先让农谚民谚精确短语优先，再走这里）
const JIEQI_RE = /立春|雨水|惊蛰|春分|清明|谷雨|立夏|小满|芒种|夏至|小暑|大暑|立秋|处暑|白露|秋分|寒露|霜降|立冬|小雪|大雪|冬至|小寒|大寒|三伏|头伏|末伏|数九|九九|梅雨|节气|物候/;
const JIERI_RE = /春节|除夕|元宵|上元|寒食|端午|七夕|中元|中秋|重阳|腊八|小年|新春|守岁|龙抬头|花朝/;
// 祝颂贺语：祝祷句式（节庆、生辰、婚嫁、送行的贺词）
const ZHU_RE = /^(愿|祝|敬祝|恭祝|惟愿|但愿|恭贺|谨祝)|愿你|愿君|愿我们|愿有|愿此|祝你|祝君|万事胜意|岁岁平安|岁岁如意|平安喜乐|长命百岁|福如东海|寿比南山|新年快乐|生日快乐|新春快乐|恭喜发财|前程似锦|一路顺风|一帆风顺|心想事成|年年有余|喜乐安宁/;
// 题赠书信语：书信、赠言、留言场合的套语
const SHUXIN_RE = /见字如面|见信如晤|纸短情长|展信|此致|顺颂|尺素|临别赠言|赠君|赠你|明信片|寄给|写信|信笺|信封|留言簿|手写信/;
// 格言体：判断/劝诫/说理结构（区别于白描抒情的现代短句）
const GEYAN_RE = /(不是.{0,14}而是|才是|就是|所谓|真正的|与其.{0,14}不如|越.{0,10}越|之所以|在于|取决于|意味着|重要的是|最好的|最难的|学会|记得|别忘|不必|不妨|不要|莫要|试着|允许|接受|保持|方得|方能|才能|方可|便是|即是|是一种|是一场|是一门|是最|命运|自由|成长|成熟|清醒|格局|意义|尊严|习惯|态度|勇气|选择|遗憾|值得|人生|生活|世界|时间)/;
// 匹配前去掉标点：xlsx 里「冰冻三尺，非一日之寒」与词表里的「冰冻三尺非一日之寒」应视为同一句
const stripPunct = s => String(s || '').replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');
function proverbType(t) {
  const bare = stripPunct(t);
  for (const [type, list] of PROVERB_LIST) for (const ph of list) if (bare.includes(stripPunct(ph))) return type;
  return '';
}

// 网络流行语：明显的网络流行词
const NET_RE = /(心灵鸡汤|鸡汤|逆袭|佛系|内卷|躺平|躺赢|破防|社畜|打工人|绝绝子|凡尔赛|显眼包|多巴胺|人间清醒|社恐|社牛|摸鱼|划水|搬砖|奥利给|天花板|网红|嘴替|家人们|集美|泰裤辣|尊嘟|精神状态|emo|yyds|栓Q|打Call|上分|听我说|尾款人|工具人|小镇做题家|松弛感|种草|安利|吃瓜|翻车|摆烂|爷青回|干饭)/;

// 仅对无署名记录生效；返回民间类型名，实名作者返回 ''
// 判定顺序：先看作品列（有确切出处的最可靠），未命中再按正文的话语来源特征（谚语/节令/祝颂/书信/流行语/格言），
// 最后兜底为「现代无名短句」——这批是无任何可考出处的现代白话短句，不算一种「来源」。
export function folkTypeOf(p) {
  if ((p.a || '').trim() !== '佚名') return '';
  const w = (p.w || '').trim();
  if (w) {
    for (const [re, type] of FOLK_MAP) if (re.test(w)) return type;
    // 作品列有值但不是已知出处（如「愿你」「写给女儿」之类的流传标题）→ 继续按正文特征判定
  }
  const t = p.t || '';
  const pt = proverbType(t);
  if (pt) return pt;                                   // 农谚 / 民谚俗话（固定短语，优先级最高）
  // 古典朝代的无署名条目绝不能落进现代类：有出处名的按典籍/古诗归，没出处的按古谚俗话归
  if (CLASSIC_DYN.includes((p.d || '').trim())) {
    if (w) return /经$|经·|书|记|传|录|志|子|篇|纪|略|论|考|集|谱|鉴/.test(w) ? '古籍杂纂' : '无名氏古诗';
    return '民谚';
  }
  if (JIEQI_RE.test(t) || JIERI_RE.test(t)) return '节令时序语';
  if (ZHU_RE.test(t)) return '祝颂贺语';
  if (SHUXIN_RE.test(t)) return '题赠书信语';
  if (NET_RE.test(t)) return '网络流行语';
  if (GEYAN_RE.test(t)) return '现代格言';
  return FOLK_FALLBACK;
}

// 真实作者按年代国别归并到时期分组（用于作者索引页分组）
export function eraOf(p) {
  const d = (p.d || '').trim();
  if (/近代|现代|当代/.test(d)) return '近现代';
  if (p.origin === 'world') return '外国';
  if (/先秦|春秋|战国|周|西周|东周/.test(d)) return '先秦';
  if (/秦|汉|西汉|东汉|三国|魏|蜀|吴|晋|西晋|东晋|南北朝|南朝|北朝|北魏|南齐|北齐|梁|陈|魏晋|南朝梁|南朝宋|十六国|前秦|后秦|北周/.test(d)) return '汉魏六朝';
  if (/隋|唐|初唐|盛唐|中唐|晚唐|五代|五代十国/.test(d)) return '隋唐';
  if (/宋|北宋|南宋|辽|金|西夏/.test(d)) return '两宋';
  if (/元|明|清/.test(d)) return '元明清';
  if (!d) return '未知';
  return '其他';
}

// 读取某个工作表为二维数组（含表头）
function rowsOf(wb, name) {
  const ws = wb.Sheets[name];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
}
function toObj(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => String(h).trim());
  return rows.slice(1).map(r => {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
}
const splitIds = (v) => String(v == null ? '' : v).split(/[，,、\s]+/).map(s => s.trim()).filter(Boolean);
const asStr = (v) => (v == null ? '' : String(v).trim());

// ── 去 Excel 化 P4：默认真源 = 工作区 data/records/ciju/*.jsonl；xlsx 仅作回退 ──
const RECORDS_DIR = process.env.CIJU_SRC_JSONL || path.join(ROOT, '..', 'data', 'records', 'ciju');

function recordsAvailable(dir) {
  try {
    return fs.existsSync(dir) && fs.readdirSync(dir).some(f => /^pieces\.batch\d+\.jsonl$/.test(f));
  } catch { return false; }
}

// 读取 <name>.batchNNN.jsonl（按批次号升序拼接）
function jl(dir, name) {
  const files = fs.readdirSync(dir)
    .filter(f => new RegExp(`^${name}\\.batch\\d+\\.jsonl$`).test(f))
    .sort();
  const out = [];
  for (const f of files) {
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      const s = line.trim();
      if (s) out.push(JSON.parse(s));
    }
  }
  return out;
}

// 场景/心情/地点 → 词句 倒排索引（两条数据源路径共用）
function buildIndices(pieces, scenes, moods, places) {
  const bySceneMap = {};
  for (const s of scenes) bySceneMap[s.id] = [];
  for (const p of pieces) for (const id of p.s) bySceneMap[id].push(p);
  for (const id in bySceneMap) bySceneMap[id].sort((a, b) => a.len - b.len);

  const byMoodMap = {};
  for (const m of moods) byMoodMap[m.id] = [];
  for (const p of pieces) for (const id of p.m) byMoodMap[id].push(p);

  const byPlaceMap = {};
  for (const pl of places) byPlaceMap[pl.id] = [];
  for (const p of pieces) for (const id of p.pl) if (byPlaceMap[id]) byPlaceMap[id].push(p);
  for (const id in byPlaceMap) byPlaceMap[id].sort((a, b) => a.len - b.len);
  return { bySceneMap, byMoodMap, byPlaceMap };
}

export async function loadAll() {
  if (recordsAvailable(RECORDS_DIR)) return loadFromRecords(RECORDS_DIR);
  if (!fs.existsSync(XLSX_PATH)) throw new Error(`找不到数据源：${XLSX_PATH}\n请先运行 node build/make-xlsx.mjs 生成，或直接提供该 Excel。`);
  const wb = XLSX.read(fs.readFileSync(XLSX_PATH), { type: 'buffer' });
  const warnings = [];

  // ── 大类 ──
  const groups = toObj(rowsOf(wb, '大类')).map(g => ({ id: asStr(g.id), name: asStr(g['名称']), tag: asStr(g['标签']) }))
    .filter(g => g.id);

  // ── 场景 ──
  const scenes = toObj(rowsOf(wb, '场景')).map(s => ({
    id: asStr(s.id), g: asStr(s['大类id']), name: asStr(s['名称']),
    desc: asStr(s['描述']), kw: splitIds(s['关键词'])
  })).filter(s => s.id);

  // ── 心情 ──
  const moods = toObj(rowsOf(wb, '心情')).map(m => ({ id: asStr(m.id), name: asStr(m['名称']), desc: asStr(m['描述']) }))
    .filter(m => m.id);

  // ── 地点 ──
  const places = toObj(rowsOf(wb, '地点')).map(pl => ({ id: asStr(pl.id), name: asStr(pl['名称']), desc: asStr(pl['描述']) }))
    .filter(pl => pl.id);

  // ── 作者信息（阶段 D：原文库作者档案；生卒年/字号/籍贯/简介，供作者页与原文详情页展示）──
  const authorInfo = new Map();
  for (const r of toObj(rowsOf(wb, '作者信息'))) {
    const a = asStr(r['作者']);
    if (!a) { warnings.push('作者信息：作者名为空，已跳过'); continue; }
    authorInfo.set(a, {
      dyn: asStr(r['朝代']),
      years: asStr(r['生卒年']),
      zi: asStr(r['字号']),
      home: asStr(r['籍贯']),
      desc: asStr(r['简介']),
      aliases: asStr(r['别名'])
    });
  }

  // ── 作品原文（「原文」功能，方案 A 字典；见 data/原文功能计划-2026-08-12.md）──
  // key = 作品名（与「词句」表 w 列对齐，w 怎么写这里就怎么建）；mode: full=全文 / para=篇章 / ctx=版权受限上下文
  const works = new Map();
  for (const r of toObj(rowsOf(wb, '作品原文'))) {
    const name = asStr(r['作品名']);
    const text = asStr(r['原文']);
    if (!name || !text) { warnings.push(`作品原文：作品名或原文为空，已跳过（${name || '(无名)'}）`); continue; }
    const mode = asStr(r['档位']) || 'full';
    if (!['full', 'para', 'ctx'].includes(mode)) { warnings.push(`作品原文：${name} 档位非法（${mode}），已按 full 处理`); }
    if (works.has(name)) { warnings.push(`作品原文：${name} 重复收录，已用后者覆盖`); }
    works.set(name, {
      n: name,
      a: asStr(r['作者']) || '',
      mode: ['full', 'para', 'ctx'].includes(mode) ? mode : 'full',
      t: text,
      src: asStr(r['底本来源']) || '',
      note: asStr(r['备注']) || ''
    });
  }

  const sceneMap = Object.fromEntries(scenes.map(s => [s.id, s]));
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]));
  const placeMap = Object.fromEntries(places.map(pl => [pl.id, pl]));
  const groupMap = Object.fromEntries(groups.map(g => [g.id, g]));
  let scenesByGroup = groups.map(g => ({ ...g, scenes: scenes.filter(s => s.g === g.id) }));

  // 合并补充数据源（当主 xlsx 被 Excel 占用、无法直接写入时的临时写入）
  // 支持 data/supplement*.json 多个文件：新增内容只需新建一个 supplementN.json（现有文件不可覆盖）
  // （records 模式不走此处：补充应先经 merge_inbox 并入 records）
  const SUP_DIR = path.join(ROOT, 'data');
  const SUP_FILES = fs.existsSync(SUP_DIR)
    ? fs.readdirSync(SUP_DIR).filter(f => /^supplement.*\.json$/.test(f)).map(f => path.join(SUP_DIR, f))
    : [];
  for (const SUP of SUP_FILES) {
    try {
      const sup = JSON.parse(fs.readFileSync(SUP, 'utf8'));
      for (const s of (sup.scenes || [])) {
        if (!sceneMap[s.id]) scenes.push({ id: asStr(s.id), g: asStr(s['大类id']), name: asStr(s['名称']), desc: asStr(s['描述']), kw: splitIds(s['关键词']) });
      }
      for (const ns of scenes) sceneMap[ns.id] = ns;
      scenesByGroup = groups.map(g => ({ ...g, scenes: scenes.filter(s => s.g === g.id) }));
    } catch (e) { warnings.push(`${path.basename(SUP)} 读取失败：` + e.message); }
  }

  // ── 词句 ──
  const raw = toObj(rowsOf(wb, '词句'))
    .map((p, i) => ({
      t: asStr(p['正文']), a: asStr(p['作者']), w: asStr(p['作品']), d: asStr(p['年代国别']),
      s: splitIds(p['场景id']), m: splitIds(p['心情id']), pl: splitIds(p['地点id']),
      n: asStr(p['怎么用']), o: asStr(p['外文原句']), x: asStr(p['白话']), _i: i
    }))
    .filter(p => p.t);

  const seen = new Map();
  const pieces = [];
  let mergedDups = 0;
  const normText = s => s.replace(/[\s，。、？！；：""''‘’“”（）()《》·—…\-.,!?;:]/g, '');
  function mergeTags(kept, sList, mList, pList) {
    let changed = false;
    for (const id of sList) if (!kept.s.includes(id)) { kept.s.push(id); changed = true; }
    for (const id of mList) if (!kept.m.includes(id)) { kept.m.push(id); changed = true; }
    for (const id of pList) if (!kept.pl.includes(id)) { kept.pl.push(id); changed = true; }
    if (changed) kept.sceneRefs = kept.s.map(id => sceneMap[id]);
  }
  function normalizePiece(p) {
    if (!p.t) { warnings.push(`第 ${p._i + 2} 行缺正文，已跳过`); return; }
    const key = normText(p.t);

    // 自动纠错：场景/心情 id 写串位是最常见的错误，能救的直接救
    const sRaw = [...new Set(p.s)];
    const mRaw = [...new Set(p.m)];
    const pRaw = [...new Set(p.pl || [])];
    const sList = [], mList = [...mRaw.filter(id => moodMap[id])];
    const pList = [...pRaw.filter(id => placeMap[id])];

    for (const id of sRaw) {
      if (sceneMap[id]) { sList.push(id); continue; }
      if (moodMap[id]) { if (!mList.includes(id)) mList.push(id); continue; }      // 心情写进了场景位
      if (placeMap[id]) { if (!pList.includes(id)) pList.push(id); continue; }     // 地点写进了场景位
      if (groupMap[id]) { warnings.push(`第 ${p._i + 2} 行「${p.t.slice(0, 10)}」用了大类 ${id} 当场景，已忽略`); continue; }
      warnings.push(`第 ${p._i + 2} 行「${p.t.slice(0, 10)}」未知场景 ${id}`);
    }
    for (const id of mRaw) {
      if (moodMap[id]) continue;
      if (sceneMap[id]) { if (!sList.includes(id)) sList.push(id); continue; }     // 场景写进了心情位
      if (placeMap[id]) { if (!pList.includes(id)) pList.push(id); continue; }     // 地点写进了心情位
      warnings.push(`第 ${p._i + 2} 行「${p.t.slice(0, 10)}」未知心情 ${id}`);
    }

    // 重复正文：不丢弃，把场景/心情/地点标签并入先收录的那条（一句多用）
    if (seen.has(key)) { mergeTags(seen.get(key), sList, mList, pList); mergedDups++; return; }
    if (!sList.length) warnings.push(`第 ${p._i + 2} 行「${p.t.slice(0, 10)}」没有任何有效场景，不会出现在任何场景页`);

    const rawA = String(p.a || '').trim();
    let author = /^[—-]+$/.test(rawA) ? '佚名' : (authorAlias[rawA] || rawA || '佚名');
    // xlsx 里若把兜底类型名写进作者列，归一为佚名重新派生；「诗经」「古诗十九首」等真实来源署名保留
    if (author === '常用表达' || author === '现代常用语' || author === FOLK_FALLBACK) author = '佚名';
    let authorSlug = slugify(author, authorSlugTable);
    // 无署名记录按作品/类型归一为民间类型（避免作者榜出现巨型伪作者「佚名」）
    if (author === '佚名') {
      const ft = folkTypeOf({ a: author, w: p.w, t: p.t });
      if (ft) {
        author = ft;
        authorSlug = slugify(author, authorSlugTable);
      }
    }
    const piece = {
      ...p,
      id: hash(key),
      a: author,
      authorSlug,
      s: sList,
      m: mList,
      pl: pList,
      origin: originOf(p),
      len: charLen(p.t),
      l: charLen(p.t),   // 长度分级数字：≤12 极短 / ≤28 适中 / >28 偏长（前端 tierOf 读取）
      sceneRefs: sList.map(id => sceneMap[id])
    };
    pieces.push(piece);
    seen.set(key, piece);
  }
  for (const p of raw) normalizePiece(p);

  // 补充数据源中的词句
  for (const SUP of SUP_FILES) {
    try {
      const sup = JSON.parse(fs.readFileSync(SUP, 'utf8'));
      const supPieces = (sup.pieces || []).map((p, i) => ({
        t: asStr(p['正文']), a: asStr(p['作者']), w: asStr(p['作品']), d: asStr(p['年代国别']),
        s: splitIds(p['场景id']), m: splitIds(p['心情id']), pl: splitIds(p['地点id']),
        n: asStr(p['怎么用']), o: asStr(p['外文原句']), x: asStr(p['白话']), _i: 400000 + i
      }));
      for (const p of supPieces) normalizePiece(p);
    } catch (e) { warnings.push(`${path.basename(SUP)} 解析失败：` + e.message); }
  }

  // 作者索引（民间类型打 folk 标记，朝代置空；真实作者带时期 era）
  const authorMap = new Map();
  for (const p of pieces) {
    const folk = FOLK_TYPES.has(p.a);
    if (!authorMap.has(p.authorSlug)) authorMap.set(p.authorSlug, { slug: p.authorSlug, name: p.a, d: folk ? '' : (p.d || ''), pieces: [], folk, era: folk ? '' : eraOf(p) });
    authorMap.get(p.authorSlug).pieces.push(p);
  }
  const authors = [...authorMap.values()].sort((a, b) => b.pieces.length - a.pieces.length);

  const { bySceneMap, byMoodMap, byPlaceMap } = buildIndices(pieces, scenes, moods, places);

  const empties = scenes.filter(s => !bySceneMap[s.id].length).map(s => s.id);
  if (empties.length) warnings.push(`空场景（无任何词句）：${empties.join(', ')}`);
  const thin = scenes.filter(s => bySceneMap[s.id].length > 0 && bySceneMap[s.id].length < 8)
    .map(s => `${s.id}(${bySceneMap[s.id].length})`);
  if (thin.length) warnings.push(`偏少场景（<8 句）：${thin.join(', ')}`);

  return {
    pieces, scenes, groups, moods, places, authors, works, authorInfo,
    sceneMap, groupMap, moodMap, placeMap, scenesByGroup,
    bySceneMap, byMoodMap, byPlaceMap, warnings, mergedDups, ROOT
  };
}

// ── records 模式：实体已在构建期归一（pieces 含 id/authorSlug/len/sceneRefs 等），直接装配 ──
// 真源 = 工作区 data/records/ciju/<表>.batchNNN.jsonl；补充内容一律走 merge_inbox 后重装
function loadFromRecords(dir) {
  const warnings = [];
  const pieces = jl(dir, 'pieces');
  const scenes = jl(dir, 'scenes');
  const groups = jl(dir, 'groups');
  const moods = jl(dir, 'moods');
  const places = jl(dir, 'places');
  const authors = jl(dir, 'authors');          // 构建期已按作品数降序
  const authorInfo = new Map(jl(dir, 'authorInfo').map(e => [e.k, e.v]));
  const works = new Map(jl(dir, 'works').map(e => [e.k, e.v]));

  const sceneMap = Object.fromEntries(scenes.map(s => [s.id, s]));
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]));
  const placeMap = Object.fromEntries(places.map(pl => [pl.id, pl]));
  const groupMap = Object.fromEntries(groups.map(g => [g.id, g]));
  const scenesByGroup = groups.map(g => ({ ...g, scenes: scenes.filter(s => s.g === g.id) }));
  const { bySceneMap, byMoodMap, byPlaceMap } = buildIndices(pieces, scenes, moods, places);

  const empties = scenes.filter(s => !bySceneMap[s.id].length).map(s => s.id);
  if (empties.length) warnings.push(`空场景（无任何词句）：${empties.join(', ')}`);
  const thin = scenes.filter(s => bySceneMap[s.id].length > 0 && bySceneMap[s.id].length < 8)
    .map(s => `${s.id}(${bySceneMap[s.id].length})`);
  if (thin.length) warnings.push(`偏少场景（<8 句）：${thin.join(', ')}`);

  return {
    pieces, scenes, groups, moods, places, authors, works, authorInfo,
    sceneMap, groupMap, moodMap, placeMap, scenesByGroup,
    bySceneMap, byMoodMap, byPlaceMap, warnings, mergedDups: 0, ROOT
  };
}
