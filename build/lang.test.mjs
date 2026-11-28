// 搜索输入归一自测：只验证繁→简检索归一，不再包含繁体 UI/DOM 转换。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import msgpack from 'msgpack-lite';
import { ensureOpenCC, normalizeQuery } from '../assets/js/i18n.js';

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };
const read = f => fs.readFileSync(f, 'utf8');

console.log('\n【简体界面与搜索归一自测】');
const home = read('www/index.html');
ok(!home.includes('data-lang-toggle'), '顶栏没有繁体开关');
ok(home.includes('<html lang="zh-CN"'), '页面统一声明简体中文');
ok(!fs.existsSync('www/assets/js/opencc/cn2t.js'), '简→繁显示字典不进入产物');
ok(fs.existsSync('www/assets/js/opencc/t2cn.js'), '繁→简搜索归一字典保留');
const src = read('assets/js/i18n.js');
ok(!/new MutationObserver|function walkConvert|function restoreWalk|export function s2t/.test(src), '运行时没有 DOM 简繁转换管线');

await ensureOpenCC();
for (const [input, want] of [
  ['舉頭望明月', '举头望明月'],
  ['低頭思故鄉', '低头思故乡'],
  ['曾經滄海難為水', '曾经沧海难为水'],
  ['猫が眠る', '猫が眠る'],
]) ok(normalizeQuery(input) === want, `归一「${input}」→「${want}」`);

const man = JSON.parse(read('www/data/manifest.json'));
const all = [];
for (const sd of man.shards) all.push(...(msgpack.decode(zlib.gunzipSync(fs.readFileSync(path.join('www/data', sd.n + '.gz')))).pieces || []));
const simple = all.filter(r => r.t.includes('举头望明月')).length;
const traditional = all.filter(r => r.t.includes(normalizeQuery('舉頭望明月'))).length;
ok(simple > 0 && simple === traditional, `繁体查询归一后命中简体语料（${traditional} 条）`);

console.log(`\n搜索归一自测：${pass} 通过 · ${fail} 失败`);
if (fail) process.exit(1);
