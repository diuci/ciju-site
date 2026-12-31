/* 阶段H 端到端冒烟：对着真实 HTTP 服务跑一遍关键路径（架构验收 7.1–7.7）。
 *
 * 与 accept.test.mjs 的分工：accept 看「文件里写了什么」，smoke 看「服务器真给得出来什么」——
 * 路由能否命中、目录能否落到 index.html、数据文件能否按压缩格式取到、离线壳资源是否齐备。
 *
 * 用法：node build/serve.mjs 4399 &   然后   node build/smoke.mjs 4399
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';

const PORT = Number(process.argv[2]) || 4399;
const BASE = `http://localhost:${PORT}`;
let pass = 0, fail = 0;

/* 端口没人在听就自己起一个（CI 里直接 node build/smoke.mjs 即可，无需先手动开服务） */
let child = null;
async function ensureServer() {
  const alive = async () => { try { await fetch(BASE + '/', { signal: AbortSignal.timeout(800) }); return true; } catch { return false; } };
  if (await alive()) return;
  child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); if (await alive()) return; }
  throw new Error(`本地服务未能在 ${PORT} 端口启动`);
}
function stopServer() { if (child) { try { child.kill(); } catch {} child = null; } }
await ensureServer();
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

const man = JSON.parse(fs.readFileSync(path.join('www', 'data', 'manifest.json'), 'utf8'));
const meta = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join('www', 'data', 'meta.json.gz'))).toString('utf8'));
const sceneId = Object.keys(meta.scenes || {})[0] || 'dengding';
const groupId = Object.keys(meta.groups || {})[0] || 'aiqing';
const jqId = (meta.jq || [])[0] ? meta.jq[0].id : 'bailu';

async function get(p) {
  const t0 = Date.now();
  const r = await fetch(BASE + p);
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, ms: Date.now() - t0, buf, text: buf.toString('utf8'), type: r.headers.get('content-type') || '' };
}

console.log(`\n【阶段H 端到端冒烟】${BASE}`);

/* ── 1. 路由可达（7.1 分类页收录主体） ── */
console.log('\n▍1 路由可达');
const routes = [
  ['/', '首页'], ['/search/', '搜索跳转'],
  ['/scenes/', '场景索引'], ['/moods/', '心情索引'], ['/places/', '地点索引'], ['/authors/', '作者索引'],
  ['/xiehouyu/', '歇后语列表'], ['/chengyu/', '成语典故列表'], ['/mingyan/', '名言警句列表'], ['/duilian/', '对联库列表'], ['/yanyu/', '谚语与惯用语列表'], ['/daily/', '每日好句'],
  ['/xiehouyu/xy-001/', '歇后语详情'], ['/chengyu/cy-001/', '成语典故详情'], ['/mingyan/my-001/', '名言警句详情'], ['/duilian/dl-001/', '对联详情'],
  ['/?view=about', '关于(查询串)'], ['/?view=jq', '节气索引(查询串)'],
  [`/scenes/?id=${sceneId}`, '场景详情(查询串)'],
  [`/scenes/?type=g&id=${groupId}`, '大类详情(场景区)'],
  [`/scenes/?type=jq&id=${jqId}`, '节气详情(场景区)'],
  [`/?type=g&id=${groupId}`, '大类详情(旧根路径兼容)'],
  [`/?type=jq&id=${jqId}`, '节气详情(旧根路径兼容)']
];
for (const [p, label] of routes) {
  const r = await get(p);
  ok(r.status === 200 && /<\/html>/.test(r.text), `${label} ${p} → ${r.status} · ${(r.buf.length / 1024).toFixed(0)}KB · ${r.ms}ms`);
}
const r404 = await get('/this-page-does-not-exist/');
ok(r404.status === 404, `不存在的路径 → 404（不是白屏 200）`);
for (const p of ['/works/', '/works/?w=test', '/games/', '/games/?g=daily', '/data/works.json.gz', '/data/games.json.gz', '/data/puzz.json.gz']) {
  const r = await get(p);
  ok(r.status === 410 && /栏目已下线/.test(r.text), `${p} → 410 明确下线`);
}

/* ── 2. 首页零数据秒开（7.2 / 6.1） ── */
console.log('\n▍2 首页零数据秒开（7.2 / 6.1）');
const home = await get('/');
// 逐个量内联脚本：整段词句语料若被塞进 HTML，这里立刻会爆（节气小表 ~3KB 属正常页面内容）
const inlines = [...home.text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const biggest = inlines.reduce((a, s) => Math.max(a, s.length), 0);
const inlineTotal = inlines.reduce((a, s) => a + s.length, 0);
ok(biggest < 10000 && inlineTotal < 20000,
  `首页 HTML ${(home.buf.length / 1024).toFixed(1)}KB，内联脚本 ${inlines.length} 段/最大 ${biggest} 字符/合计 ${inlineTotal} 字符——无语料内联`);
ok(!/shard\.[0-9a-f]+\.mpack/.test(home.text), '首页 HTML 不引用任何分片（分片仅后台加载）');
const critical = [...home.text.matchAll(/<link rel="(?:stylesheet|modulepreload|preload)"[^>]*href="\.\/([^"]+)"/g)].map(m => m[1]);
let criticalBytes = 0, criticalMiss = [];
for (const c of critical) {
  const r = await get('/' + c);
  if (r.status !== 200) criticalMiss.push(c); else criticalBytes += r.buf.length;
}
ok(criticalMiss.length === 0, `首屏关键资源 ${critical.length} 个全部可取（缺失 ${criticalMiss.join(',') || '无'}）`);
ok(criticalBytes < 400 * 1024, `首屏关键路径合计 ${(criticalBytes / 1024).toFixed(0)}KB（未压缩），无数据负担`);

/* ── 3. 数据链路（2.4 / 3.4） ── */
console.log('\n▍3 数据链路（2.4 / 3.4）');
const mr = await get('/data/manifest.json');
ok(mr.status === 200 && JSON.parse(mr.text).ver === man.ver, `manifest.json 可取，版本 ${man.ver}`);
{
  const r = await get(`/data/${man.index.n}.gz`);
  ok(r.status === 200 && r.buf.length === man.index.gz,
    `索引 .gz 可取且字节数与 manifest 一致（${(r.buf.length / 1024).toFixed(0)}KB）`);
}
const s0 = await get(`/data/${man.shards[0].n}.gz`);
const sLast = await get(`/data/${man.shards[man.shards.length - 1].n}.gz`);
ok(s0.status === 200 && sLast.status === 200, `首片与末片均可取（${(s0.buf.length / 1024).toFixed(0)}KB / ${(sLast.buf.length / 1024).toFixed(0)}KB）`);
const ghost = await get('/data/shard.deadbeefdead.mpack.gz');
ok(ghost.status === 404, '不存在的分片返回 404（前端据此重试/降级，不静默挂起）');

/* ── 4. 离线外壳齐备（7.7） ── */
console.log('\n▍4 离线外壳（5.2 / 7.7）');
const sw = await get('/sw.js');
ok(sw.status === 200 && /text\/javascript/.test(sw.type), `sw.js 可取且 MIME 正确（${sw.type.split(';')[0]}）`);
const shell = ((sw.text.match(/const SHELL=\[([^\]]*)\]/) || [])[1] || '')
  .split(',').map(s => s.trim().replace(/^'\.\//, '').replace(/'$/, '')).filter(Boolean);
let shellMiss = [];
for (const s of shell) { const r = await get('/' + s); if (r.status !== 200) shellMiss.push(s); }
ok(shellMiss.length === 0, `SW 预缓存清单 ${shell.length} 项全部可取（缺失 ${shellMiss.join(',') || '无'}）——离线壳装得上`);
ok(!shell.some(s => /\.mpack/.test(s)), '外壳清单不含数据文件（5.3）');

/* ── 5. PWA 安装物料（5.1） ── */
console.log('\n▍5 PWA 物料（5.1）');
const wm = await get('/assets/manifest.webmanifest');
ok(wm.status === 200, 'webmanifest 可取');
const icons = JSON.parse(wm.text).icons.map(i => i.src);
let iconMiss = [];
for (const i of icons) { const r = await get(i.startsWith('/') ? i : '/' + i); if (r.status !== 200) iconMiss.push(i); }
ok(iconMiss.length === 0, `清单声明的 ${icons.length} 个图标全部可取（缺失 ${iconMiss.join(',') || '无'}）`);
const ati = await get('/assets/apple-touch-icon.png');
ok(ati.status === 200 && ati.type === 'image/png', `apple-touch-icon.png 可取（${(ati.buf.length / 1024).toFixed(1)}KB）`);

/* ── 6. SEO 物料（4.1 / 4.3 / 7.1） ── */
console.log('\n▍6 SEO 物料（4.1 / 4.3）');
const sm = await get('/sitemap.xml');
const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const countIndex = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return n + countIndex(p);
  return n + (e.name === 'index.html' ? 1 : 0);
}, 0);
const expectedLocs = 11 + countIndex('www/gushi');
ok(sm.status === 200 && locs.length === expectedLocs && expectedLocs >= 130, `sitemap.xml 可取，${locs.length} 条（核心入口 + 故事馆全量）`);
// 全部 sitemap 条目实测可访问，确认无死链
let dead = [];
for (const u of locs) {
  const p = u.replace('https://ciju.diuci.com', '');
  const r = await get(p);
  if (r.status !== 200) dead.push(p);
}
ok(dead.length === 0, `sitemap 全部 ${locs.length} 条 200（死链 ${dead.join(',') || '无'}）`);
const rb = await get('/robots.txt');
ok(rb.status === 200 && /Sitemap:/i.test(rb.text), 'robots.txt 可取且声明 sitemap');
ok(!locs.some(u => /^\/(?:works|games)\//.test(new URL(u).pathname)), 'sitemap 不含已下线栏目');
const scenes = await get('/scenes/');
ok(/href="[^"]*\?id=/.test(scenes.text), '分类枢纽页以查询串入口呈现详情（4.2）');
ok(/class="cat-nav"/.test(scenes.text), '分类页含全分类互链（4.2）');
const about = await get('/?view=about');
ok(about.status === 200 && /view-about/.test(about.text), '关于视图可经查询串访问（?view=about）');
const jq = await get('/?view=jq');
ok(jq.status === 200 && /view-jq/.test(jq.text), '节气索引可经查询串访问（?view=jq）');

console.log(`\n  通过 ${pass} / 失败 ${fail}`);
stopServer();
process.exit(fail ? 1 : 0);


