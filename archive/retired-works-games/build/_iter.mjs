// 迭代构建 v3：简化-先 s2t（幂等锚定）+ 长语境保护 fixZhe（著→着 / 想像→想象 残余归一）+ 双向覆写表 的全库扫描。
// 与 assets/js/i18n.js 保持同步：先在此跑通到零失败，再回写 i18n.js 与 lang.test.mjs。
// 用法：node build/_iter.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';

const CN2T = path.resolve('assets', 'js', 'opencc', 'cn2t.js').replace(/\\/g, '/');
const T2CN = path.resolve('assets', 'js', 'opencc', 't2cn.js').replace(/\\/g, '/');
const [cn2t, t2cn] = await Promise.all([import('file:///' + CN2T), import('file:///' + T2CN)]);
const s2tRaw = cn2t.Converter({ from: 'cn', to: 'tw' });
const t2sRaw = t2cn.Converter({ from: 't', to: 'cn' });
const KANA = /[\u3040-\u30ff]/;

/* ── fixZhe 保护白名单：这些「著」语境必须原样保留（数据里的古典/人名/执著语境 + 标准简化词）──
 * 原则：只用长语境（≥2 字且不与其他现代「着」子串冲突），杜绝 睡不着/带着 之类误伤。
 * 数据原文「著」语境经 _zheprobe 全库枚举，此处逐条录入；标准简化词作运行时兜底。 */
const ZHU_KEEP = [
  // 标准简化词（opencc 本就保留著，防残余归一转错；运行时兜底）
  '著作', '著名', '显著', '土著', '编著', '巨著', '名著', '著述', '著者', '著称',
  '卓著', '昭著', '著录', '原著',
  // 数据古典「著」语境（_zheprobe 全库枚举，长语境防误伤）
  '见微知著', '积微成著', '著此身', '冰雪林中著此身', '不著才', '知见不著才',
  '心不著相', '外不著相', '心无著', '无染著', '心无染著', '著我之色彩', '物皆著我', '何处著我',
  '著地垂', '杨柳青青著地垂', '著危冠', '艾束著危冠', '著花未', '寒梅著花未', '更著花', '深更著花',
  '未著花', '秋来未著花',
  '更著风和雨', '文章著', '名岂文章著', '脚著谢公屐', '著论准过秦', '著文立论', '著书立说',
  '立志著书立说', '著书都为稻粱谋', '著书立业', '写著书立业', '著史理想', '著得一部新书',
  '著得眼高', '信著全无是处', '逢著则', '慢著火', '少著水', '安排著', '天上著词声',
  '花著露', '著瓦轻', '新霜著瓦轻', '为时而著', '文章合为时而著', '刘著', '带著走',
  // 数据「执著」语境（数据原文用传统体执著，须保留；其余「执着」语境归一为简体）
  '执著之者', '执著于德名', '不执著才是高手', '成败的执著', '德行不执著', '身意的执著',
  '无沾染执著', '下感官执著', '写放下执著的洒脱', '心不执著外相', '有牵挂执著',
  // 特殊：数据里唯一一处「想像春天」（其余 62 处用「想象」），残余归一 想像→想象 时保护
  '想像春天',
];

/* ── S2T 显示纠错：键 = opencc_s2t 输出里的串，值 = 期望繁体串 ── */
const S2T_OVERRIDES = [
  ['歲月里', '歲月裡'],   // opencc 把「岁月里」的里当长度单位没转裡
  ['靈魂里', '靈魂裡'],
  ['風后面', '風後面'],   // opencc 未把后→後
  ['鬱郁', '鬱鬱'],       // 郁郁（葱茏/稠密）两字都该转鬱
  // 幂等锚定（simplify-first 下多为安全网）：锚回 opencc 的一次结果，防极端词形二次漂移
  ['劃著', '划著'],       // 划着（船）
  ['幹鏚', '干鏚'],       // 干戚
  ['系著', '繫著'],       // 系着（离情）
  ['疼痛挨著路程', '疼痛捱著路程'], // 捱/挨 双向 2 循环：锚定繁体显示为「捱著」（台湾惯用“捱过”），s2t 幂等
];
/* ── T2S 还原/归一纠错：键 = opencc_t2s 输出里的串，值 = 期望简体 ── */
const T2S_OVERRIDES = [
  // 非BMP 简化形 → 数据原字（BMP 传统写法；数据本身是传统写法，t2s 后需还原）
  ['𫖯', '頫'], ['𥮾', '篸'], ['𣲗', '湋'], ['𪩘', '巘'], ['𬪩', '醲'], ['𬘘', '紞'], ['𬱖', '頔'],
  // 人名/异体字保护
  ['凌蒙初', '凌濛初'], ['魏徵', '魏征'], ['魏徵传', '魏征传'], ['魏徵剑', '魏征剑'], ['洪升', '洪昇'],
  ['朱庆余', '朱庆馀'], ['钱锺书', '钱钟书'], ['黄沾', '黄霑'], ['陈昇', '陈升'],
  ['刘着', '刘著'], ['耿𣲗', '耿湋'], ['舒𬱖', '舒頔'],
  // 濛：数据为繁体濛的语境（用具体短语还原，不做无差别 蒙→濛 以免误伤简体「空蒙」数据）
  ['蒙蒙水云', '濛濛水云'], ['飘在蒙蒙', '飘在濛濛'], ['在蒙蒙水', '在濛濛水'],
  ['下著蒙蒙', '下着濛濛'], ['下着蒙蒙', '下着濛濛'], ['着蒙蒙的', '着濛濛的'], ['时雨蒙蒙', '时雨濛濛'],
  ['草蒙蒙', '草濛濛'], ['杨花蒙蒙', '杨花濛濛'], ['点空蒙隔', '点空濛隔'], ['蒙蒙乱扑', '濛濛乱扑'],
  ['草色蒙蒙', '草色濛濛'], ['色蒙蒙。', '色濛濛。'], ['碧水蒙', '碧水濛'], ['雨蒙蒙。', '雨濛濛。'],
  // 蘋：数据为繁体蘋的语境
  ['白苹洲', '白蘋洲'], ['绿水苹', '绿水蘋'], ['绿苹', '绿蘋'], ['水苹', '水蘋'], ['采苹', '采蘋'],
  ['青苹', '青蘋'], ['断白苹洲', '断白蘋洲'], ['满白苹的', '满白蘋的'], ['怡红快绿苹转', '怡红快绿蘋转'],
  ['使绿苹转色', '使绿蘋转色'], ['想采苹花却', '想采蘋花却'], ['欲采苹花不', '欲采蘋花不'],
  ['的绿苹。', '的绿蘋。'], ['与水苹初', '与水蘋初'],
  // 乾（桑乾河）/璿/搧/簷/菓/澂/於潜/锺（钟子期，保留钱锺书）
  ['桑干河', '桑乾河'], ['必桑干', '必桑乾'], ['到桑干河', '到桑乾河'],
  ['璇枢', '璿枢'], ['扇过桥东', '搧过桥东'], ['簷', '檐'], ['菓', '果'], ['澂', '澄'],
  ['於潜', '于潜'], ['万锺', '万钟'],
  // 近现代词汇归一（数据用简体，opencc tw→cn 未归的）
  ['纸上覆活', '纸上复活'], ['愁的座标', '愁的坐标'], ['人的座标', '人的坐标'],
  ['航人座标', '航人坐标'], ['环境薰陶', '环境熏陶'], ['敢於坦然', '敢于坦然'],
  ['我要藉著', '我要借着'], ['当年拼却', '当年拚却'], ['亲暱', '亲昵'], ['为亲暱', '为亲昵'],
  ['分亲暱随', '分亲昵随'], ['鸟亲暱地', '鸟亲昵地'], ['着亲暱与', '着亲昵与'],
  ['舞干鏚', '舞干戚'],
  // 捱/背（opencc 误给传统形，还原为数据简体）
  ['愁绪难挨', '愁绪难捱'], ['子行挨推问', '子行捱推问'], ['耽疼痛，挨程途', '耽疼痛，捱程途'],
  ['疼痛挨著路程', '疼痛捱着路程'],
  ['自己揹着', '自己背着'], ['自己揹著', '自己背着'], ['肩挑揹负', '肩挑背负'],
  ['酒旗揹着', '酒旗背着'], ['酒旗揹著', '酒旗背着'], ['苍山揹负', '苍山背负'],
  ['只会揹人名', '只会背人名'],
  // 古典「著」语境还原（opencc t2s 把著→着，须还原回数据原字；随后由 fixZhe 保护不再转回）
  ['慢着火', '慢著火'], ['少着水', '少著水'], ['寒梅着花未', '寒梅著花未'],
  ['更着风和雨', '更著风和雨'], ['文章着', '文章著'], ['脚着谢公屐', '脚著谢公屐'],
  ['着得眼高', '著得眼高'], ['着得一部新书', '著得一部新书'], ['逢着则', '逢著则'],
  ['信着全无是处', '信著全无是处'], ['天上着词声', '天上著词声'], ['花着露', '花著露'],
  ['着瓦轻', '著瓦轻'], ['着地垂', '著地垂'], ['着危冠', '著危冠'], ['艾束着危冠', '艾束著危冠'],
  ['见微知着', '见微知著'], ['积微成着', '积微成著'], ['心不着相', '心不著相'],
  ['外不着相', '外不著相'], ['知见不着', '知见不著'],
  ['心无着', '心无著'], ['无染着', '无染著'], ['心无染着', '心无染著'], ['何处着我', '何处著我'],
  ['物皆着我', '物皆著我'], ['着此身', '著此身'], ['冰雪林中着此身', '冰雪林中著此身'],
  ['为时而着', '为时而著'], ['文章合为时而着', '文章合为时而著'], ['安排着', '安排著'],
  ['深更着花', '深更著花'], ['带着走', '带著走'],
];

/* ── 工具 ── */
function applyOvs(s, ovs) { for (const [k, v] of ovs) if (s.includes(k)) s = s.split(k).join(v); return s; }
// 保护：最长优先、不重叠 地把白名单短语替换为占位符（返回 [带占位串, 映射]）
function protect(s, list) {
  const sorted = [...list].filter(Boolean).sort((a, b) => b.length - a.length);
  const ph = '\u0001';
  const map = new Map();
  let out = '', i = 0, k = 0;
  while (k < s.length) {
    let w = null;
    for (const cand of sorted) if (s.startsWith(cand, k)) { w = cand; break; }
    if (w) { const p = ph + (i++) + ph; out += p; map.set(p, w); k += w.length; }
    else { out += s[k]; k++; }
  }
  return [out, map];
}
function restore(s, map) { for (const [p, w] of map) s = s.split(p).join(w); return s; }
// 残余归一：把未保护的 著→着、想像→想象、执著→执着（执著已被 protect 兜住，此处兜底）
const RESIDUAL = [['著', '着'], ['想像', '想象'], ['执著', '执着']];
function residual(s) { for (const [k, v] of RESIDUAL) s = s.split(k).join(v); return s; }

// s2t = 覆写( opencc_s2t( t2s(s) ) ) —— 先经 t2s（覆写 + fixZhe）归一简体，再转繁体 → 幂等锚定
// t2s = 覆写( opencc_t2s ) → 保护长语境 → 残余归一（著→着/想像→想象）→ 还原
const t2s = s => {
  const [out, map] = protect(applyOvs(t2sRaw(s), T2S_OVERRIDES), ZHU_KEEP);
  return restore(residual(out), map);
};
const s2t = s => applyOvs(s2tRaw(t2s(s)), S2T_OVERRIDES);

// TRACE=1 时打印每个失败项的完整管线中间态（与覆写表同一份代码，天然同步）
function traceSteps(v) {
  const s1 = t2s(v);
  const s2raw = s2tRaw(s1);
  const once = applyOvs(s2raw, S2T_OVERRIDES);
  const t2raw = t2sRaw(once);
  const t2ov = applyOvs(t2raw, T2S_OVERRIDES);
  const [protS, map] = protect(t2ov, ZHU_KEEP);
  const residS = residual(protS);
  const back = restore(residS, map);
  console.log('    v       =', v);
  console.log('    t2s(v)  =', s1);
  console.log('    s2tRaw  =', s2raw);
  console.log('    once    =', once);
  console.log('    t2sRaw  =', t2raw);
  console.log('    +T2Sov  =', t2ov);
  console.log('    back    =', back);
}
const TRACE = process.env.TRACE === '1';
// 数据内部写法不一致 → 有意归一（往返允许变化，不算错误）：
//   人名统一简体「钟」：钱锺书→钱钟书（数据 16:2 并存）、锺子期→钟子期（数据 5:1 并存）
//   简化侧规范「着」：不著一字→不着一字（数据 [x] 用了非规范「著」，简化粒子规范形是「着」）
//   统一后繁体侧显示皆为正确繁体（錢鍾書/鍾子期/萬鍾/不著一字），简体侧归一为规范简体。
const EXPECTED_NORMALIZE = new Set([
  'a|钱锺书',
  't|锺子期死，伯牙破琴绝弦，终身不复鼓琴。',
  'x|不著一字，却尽得风韵。',
  // 数据内嵌繁体字写法（整条数据其余均为简体）：简体侧归一，繁体侧正确显示，往返允许变化
  'a|魏徵',                       // 历史人名魏徵：数据 4:8 与「魏征」并存，统一归为规范简体「魏征」
  't|我们爱过又忘記，像花吹过，像风停了。', // 数据误用「記」作简体
  'x|市列珠璣，戶盈羅綺，競豪奢。，街市陈列珍宝，家家绫罗绸缎，竞相奢华。', // 古典名句繁体夹注
  'x|天際霞光入水中，水中天際一時紅。，天边霞光照进水中，水天一时都红了。',
]);

// 词窗：变化位置前后各 2 个 CJK/全角字符（按码点）
function win(s, i) {
  const cp = [...s];
  const isCJK = c => /[\u3000-\u9fff\uff00-\uffef]/.test(c);
  let a = i, b = i + 1;
  while (a > 0 && isCJK(cp[a - 1]) && i - a < 2) a--;
  while (b < cp.length && isCJK(cp[b]) && b - i < 2) b++;
  return cp.slice(a, b).join('');
}

const man = JSON.parse(fs.readFileSync('www/data/manifest.json', 'utf8'));
const FIELDS = ['t', 'a', 'w', 'd', 'n', 'o', 'x'];
const idem = new Map(), drift = new Map();
const bump = (m, key, ex) => { const it = m.get(key); if (it) it.n++; else m.set(key, { n: 1, ex }); };
let checked = 0, expectedN = 0;
for (const sd of man.shards) {
  const { pieces } = msgpack.decode(zlib.gunzipSync(fs.readFileSync(path.join('www/data', sd.n + '.gz'))));
  for (const r of pieces) {
    for (const f of FIELDS) {
      const v = r[f];
      if (!v || !/[\u4e00-\u9fa5]/.test(v) || KANA.test(v)) continue;
      checked++;
      const once = s2t(v);
      const twice = s2t(once);
      if (twice !== once) {
        if (TRACE) { console.log('\n[幂等]'); traceSteps(v); }
        const a1 = [...once], a2 = [...twice];
        for (let i = 0; i < Math.min(a1.length, a2.length); i++) {
          if (a1[i] !== a2[i]) bump(idem, `「${a1[i]}」→「${a2[i]}」@${win(once, i)}`, [f, v, once, twice]);
        }
      }
      const back = t2s(once);
      if (back !== v) {
        if (TRACE) { console.log('\n[往返]'); traceSteps(v); }
        if (EXPECTED_NORMALIZE.has(f + '|' + v)) { expectedN++; continue; }
        const b1 = [...v], b2 = [...back];
        for (let i = 0; i < Math.min(b1.length, b2.length); i++) {
          if (b1[i] !== b2[i]) bump(drift, `「${b1[i]}」→「${b2[i]}」@${win(v, i)}`, [f, v, once, back]);
        }
      }
    }
  }
}
const srt = m => [...m.entries()].sort((a, b) => b[1].n - a[1].n);
const total = m => [...m.values()].reduce((s, x) => s + x.n, 0);
let out = `checked ${checked} 项\n`;
out += `=== 幂等失败（s2t∘s2t 二次转换漂移）=== ${idem.size} 类 / 共 ${total(idem)}\n`;
for (const [k, { n, ex }] of srt(idem)) out += `${k}  ×${n}  || [${ex[0]}]「${ex[1]}」\n`;
out += `\n=== 往返失败（t2s∘s2t 还原漂移）=== ${drift.size} 类 / 共 ${total(drift)}\n`;
for (const [k, { n, ex }] of srt(drift)) out += `${k}  ×${n}  || [${ex[0]}]「${ex[1]}」→「${ex[3]}」\n`;
out += `\n=== 预期归一（数据内部写法不一致，有意为之）=== ${expectedN} 项\n`;
fs.writeFileSync('build/_iter.out.txt', out, 'utf8');
console.log(`idem ${idem.size} 类/${total(idem)} 项，drift ${drift.size} 类/${total(drift)} 项，expected ${expectedN} 项 → build/_iter.out.txt`);
