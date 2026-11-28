/* 简繁切换自测（i18n）：
 *  A. 产物契约：模板烘焙出语言开关；i18n.js 与本地化 opencc 字典都在产物里；
 *     繁体字典不在 SW 预缓存之列（按需加载，首访不占流量）。
 *  B. 源契约：i18n.js 导出齐全（site/suggest/worker-client/search-ui 依赖它们）。
 *  C. 转换质量：Node 直接 import 本地 opencc 字典，验证 简→繁/繁→简 关键点与往返一致。
 *  D. 全库语料：逐条扫描分片里全部文本字段，校验 s2t 幂等 + t2s∘s2t 往返逐字还原。
 *
 * 用法：node build/lang.test.mjs（需先 node build/build.mjs）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';

const OUT = 'www';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const read = f => fs.readFileSync(f, 'utf8');
const exists = f => fs.existsSync(f);

console.log('\n【简繁切换自测】');

/* ═ A. 产物契约 ═ */
console.log('\n▍A 产物契约');
const home = path.join(OUT, 'index.html');
ok(exists(home), 'index.html 已构建');
if (exists(home)) {
  const html = read(home);
  ok(html.includes('data-lang-toggle'), '顶栏烘焙出语言开关按钮 data-lang-toggle');
  ok(html.includes('class="theme-toggle lang-toggle"'), '开关复用 theme-toggle 样式');
}
ok(exists(path.join(OUT, 'assets', 'js', 'i18n.js')), 'i18n.js 已复制进产物');
ok(exists(path.join(OUT, 'assets', 'js', 'opencc', 'cn2t.js')) &&
   exists(path.join(OUT, 'assets', 'js', 'opencc', 't2cn.js')), 'opencc 简繁字典已本地化在产物');

const sw = exists(path.join(OUT, 'sw.js')) ? read(path.join(OUT, 'sw.js')) : '';
ok(!sw.includes('opencc'), '繁体字典不在 SW 预缓存之列（按需加载，首访不占流量）');

/* ═ B. i18n.js 源契约 ═ */
console.log('\n▍B i18n.js 导出契约');
const src = read(path.join('assets', 'js', 'i18n.js'));
for (const name of ['mountLang', 'normalizeQuery', 'displayText', 's2t', 't2s', 'getMode']) {
  ok(new RegExp('export\\s+function\\s+' + name + '\\b').test(src), `i18n.js 导出 ${name}`);
}

/* ═ C. 转换质量（Node 直跑本地字典） ═ */
console.log('\n▍C 转换质量');
const CN2T = path.resolve('assets', 'js', 'opencc', 'cn2t.js').replace(/\\/g, '/');
const T2CN = path.resolve('assets', 'js', 'opencc', 't2cn.js').replace(/\\/g, '/');
const [cn2t, t2cn] = await Promise.all([
  import('file:///' + CN2T),
  import('file:///' + T2CN),
]);
const s2t = cn2t.Converter({ from: 'cn', to: 'tw' });   // 与 i18n.js 同参数（台湾常用体）
const t2s = t2cn.Converter({ from: 't', to: 'cn' });

// 关键单字/词组：繁体读者习惯词形 + 语境字（发/里/于 等在词中的正确落法）
const spot = {
  '床前明月光，疑似地上霜。举头望明月，低头思故乡。': '床前明月光，疑似地上霜。舉頭望明月，低頭思故鄉。',
  '头发': '頭髮', '里面': '裡面', '家里': '家裡', '为': '為', '于': '於',
};
let spotFail = 0;
for (const [s, want] of Object.entries(spot)) {
  const got = s2t(s);
  if (got !== want) { spotFail++; console.log(`  ✗ 「${s}」→「${got}」，期望「${want}」`); }
}
ok(spotFail === 0, `简→繁 关键点 ${Object.keys(spot).length} 处全部命中`);

// 特例覆写表语义：距离单位「里」与音译「单于」不被语境规则误伤
const overrides = { '千里': '千里', '万里': '萬里', '故里': '故里', '单于': '單于' };
let ovFail = 0;
for (const [s, want] of Object.entries(overrides)) {
  const got = s2t(s);
  if (got !== want) { ovFail++; console.log(`  ✗ 特例「${s}」→「${got}」，期望「${want}」`); }
}
ok(ovFail === 0, '特例覆写表 4 项语义正确（千里/万里/故里/单于）');

// 往返一致：繁→简→繁 关键点不丢不偏（文学语料若干）
const roundtrip = [
  '人生得意须尽欢，莫使金樽空对月。',
  '明月几时有，把酒问青天。',
  '执子之手，与子偕老。',
  '曾经沧海难为水，除却巫山不是云。',
  '沉舟侧畔千帆过，病树前头万木春。',
];
let rtFail = 0;
for (const s of roundtrip) {
  const back = t2s(s2t(s));
  if (back !== s) { rtFail++; console.log(`  ✗ 往返不回原：${s} → ${t2s(s)} → ${back}`); }
}
ok(rtFail === 0, `往返一致 ${roundtrip.length} 条语料全部还原`);

// 繁→简（检索归一方向）：繁体查询归一后能与简体索引对得上
const norm = {
  '舉頭望明月': '举头望明月',
  '低頭思故鄉': '低头思故乡',
  '曾經滄海難為水': '曾经沧海难为水',
};
let normFail = 0;
for (const [t, want] of Object.entries(norm)) {
  if (t2s(t) !== want) { normFail++; console.log(`  ✗ 归一「${t}」→「${t2s(t)}」，期望「${want}」`); }
}
ok(normFail === 0, `繁→简 检索归一 ${Object.keys(norm).length} 处正确`);

/* ═ D. 全库语料：用生产管线（assets/js/i18n.js）校验 s2t 幂等 + t2s∘s2t 往返逐字还原 ═ */
console.log('\n▍D 全库语料往返与幂等校验');
// 直接 import 真实 i18n.js：浏览器里的 s2t/t2s 就是这一份（simplify-first + 覆写表 + fixZhe 保护 + 日语假名豁免）
const i18nMod = await import('../assets/js/i18n.js');
await i18nMod.ensureOpenCC();
const s2tProd = i18nMod.s2t;
const t2sProd = i18nMod.t2s;
// 数据内部写法不一致 → 有意归一（往返允许变化，不算错误）：与 build/_iter.mjs 的 EXPECTED_NORMALIZE 保持一致
const EXPECTED_NORMALIZE = new Set([
  'a|钱锺书',
  't|锺子期死，伯牙破琴绝弦，终身不复鼓琴。',
  'x|不著一字，却尽得风韵。',
  'a|魏徵',                       // 历史人名：数据 4:8 与「魏征」并存，统一归规范简体「魏征」
  't|我们爱过又忘記，像花吹过，像风停了。', // 数据误用「記」作简体
  'x|市列珠璣，戶盈羅綺，競豪奢。，街市陈列珍宝，家家绫罗绸缎，竞相奢华。', // 古典名句繁体夹注
  'x|天際霞光入水中，水中天際一時紅。，天边霞光照进水中，水天一时都红了。',
]);
const DATA = path.join(OUT, 'data');
const man = JSON.parse(read(path.join(DATA, 'manifest.json')));
const FIELDS = ['t', 'a', 'w', 'd', 'n', 'o', 'x'];   // 分片记录的全部文本字段（i 是 id，s/m/pl/gw/gd 是 id 数组）
let checked = 0, drift = 0, driftSmp = [], notIdem = 0, idemSmp = [], expectedN = 0;
for (const sd of man.shards) {
  const { pieces } = msgpack.decode(zlib.gunzipSync(fs.readFileSync(path.join(DATA, sd.n + '.gz'))));
  for (const r of pieces) {
    for (const f of FIELDS) {
      const v = r[f];
      if (!v || !/[\u4e00-\u9fa5]/.test(v)) continue;   // 空/纯符号字段跳过
      checked++;
      const once = s2tProd(v);
      if (s2tProd(once) !== once) { notIdem++; if (idemSmp.length < 8) idemSmp.push([f, v, once, s2tProd(once)]); }
      const back = t2sProd(once);
      if (back !== v) {
        if (EXPECTED_NORMALIZE.has(f + '|' + v)) { expectedN++; continue; }
        drift++; if (driftSmp.length < 8) driftSmp.push([f, v, back]);
      }
    }
  }
}
ok(notIdem === 0, `s2t 幂等：全库命中 ${checked} 项文本，二次转换零漂移（杜绝双转/循环）`);
for (const [f, v, once, twice] of idemSmp) console.log(`    ✗ [${f}]「${v}」→「${once}」→ 再转「${twice}」`);
ok(drift === 0, `往返还原：${man.total} 条 × ${FIELDS.length} 文本字段（命中 ${checked} 项，预期归一 ${expectedN} 项），繁显切回逐字还原`);
for (const [f, v, back] of driftSmp) console.log(`    ✗ [${f}]「${v}」→ 繁体 → 还原「${back}」`);

console.log(`\n简繁切换自测：${pass} 通过 · ${fail} 失败`);
if (fail) { console.error('✗ 有失败项'); process.exit(1); }
