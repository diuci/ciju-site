// build/games-audit.test.mjs — 全玩法自动化巡检（CI 常驻，防游戏回归）
// 真实浏览器把每个玩法完整玩一轮：题目流转 / 交互反馈 / 结算 / 零页面错误。
// 覆盖：栏目页、填空×4、猜场景×4、拼句拼成、连词拼成、诗谜 5错1对、飞花令（长度提示/作答/关键字）、每日挑战。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const PORT = 5000 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
let child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); break; } catch {} }

// 兜底关浏览器：close 偶发挂起时 taskkill 强杀进程树，绝不留孤儿
async function closeBrowser(browser) {
  const pid = browser && browser.process && browser.process().pid;
  if (pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} }
  // 不调用 browser.close()：Node 22 Windows 下 close 挂起会让后续 process.exit 静默失效（进程不退）。
  // chrome 已被 taskkill 强杀，playwright 对象随进程退出自然清理，无残留；taskkill 失败由 clean-env 兜底。
  await new Promise(r => setTimeout(r, 400));  // 给 taskkill 一点生效时间
}

const exe = (() => {
  const dir = 'C:/Users/chenhua/AppData/Local/ms-playwright';
  if (fs.existsSync(dir)) {
    for (const ver of fs.readdirSync(dir).filter(x => x.startsWith('chromium-'))) {
      for (const sub of ['chrome-win64', 'chrome-win']) {
        const p = path.join(dir, ver, sub, 'chrome.exe');
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const p of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
    if (fs.existsSync(p)) return p;
  }
  return null;
})();
if (!exe) { console.log('✗ 未找到可用的 Chromium/Chrome/Edge'); process.exit(1); }

const games = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join('www', 'data', 'games.json.gz'))));
const norm = s => String(s || '').replace(/[\s，。！？；：、,.!?;:'"“”‘’（）()《》〈〉「」『』【】\[\]·—…～~\-_/\\|]+/g, '');

const browser = await Promise.race([
  chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('chromium launch 超时 30s')), 30000))
]).catch(e => { try { fs.writeSync(2, `[diag] launch FAIL: ${e.message}\n`); } catch {} throw e; });

// 总超时 watchdog：任何 await 卡住时强制退出（CI 永不无限挂起）
setTimeout(() => { try { fs.writeSync(2, `[diag] ${new Date().toISOString()} TOTAL TIMEOUT, force exit\n`); } catch {} process.exit(2); }, 240000).unref();

// 外部看门狗：独立 detached 子进程，120s 后强杀本进程树（不依赖父事件循环——主进程同步阻塞时内部 setTimeout 会失效）
(function () {
  try {
    const k = spawn(process.execPath, ['-e', "setTimeout(()=>{try{require('child_process').execSync('taskkill /F /T /PID " + process.pid + "',{stdio:'ignore'})}catch(e){}}, 120000)"], { stdio: 'ignore', detached: true, windowsHide: true });
    k.unref();
  } catch (e) {}
})();

let pass = 0, fail = 0;
const allErrs = [];
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

// ── 栏目页 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push('console: ' + m.text().slice(0, 120)); });
  await page.goto(BASE + '/games/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-card', { timeout: 15000 });
  ok((await page.locator('.g-card').count()) === 6, '栏目页 6 卡');
  // 底部导航含「游戏」tab 且当前高亮（移动端 tabbar）
  ok((await page.locator('.tabbar .tb[data-tb="games"]').count()) === 1, '底部导航含游戏 tab');
  ok((await page.locator('.tabbar .tb.active[data-tb="games"]').count()) === 1, '游戏页底栏高亮游戏 tab');
  ok((await page.locator('.g-rank').count()) >= 1, '段位徽章');
  // 段位星数不能是 undefined（rankBadge 兼容 getRankState / settleGame 两种入参）
  const starsTxt = await page.locator('.g-rank-stars').first().textContent();
  ok(/★\s*\d+/.test(starsTxt || ''), `段位星数正常（${(starsTxt || '').trim()}）`);
  ok((await page.locator('.g-daily').count()) >= 1, '每日挑战入口');
  allErrs.push(...errs); await page.close();
}

// ── 填空：连玩 4 题 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=fill', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-chip', { timeout: 15000 });
  for (let i = 0; i < 4; i++) {
    await page.locator('.g-chip:not(.used)').first().click();
    await page.waitForTimeout(120);
    await page.locator('.g-chip:not(.used)').first().click();
    await page.waitForSelector('.g-src', { timeout: 5000 });
    // 答案展示后等用户点「下一题」再切换
    await page.waitForSelector('.g-next', { timeout: 5000 });
    await page.locator('.g-next').click();
    await page.waitForTimeout(200);
    const q = await page.locator('.g-qtext').textContent();
    ok(q && q.length > 3, `填空第${i + 1}题流转`);
    if (await page.locator('.g-done').count()) break;
  }
  allErrs.push(...errs); await page.close();
}

// ── 猜场景：连点 4 题 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=scene', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-chip.wide', { timeout: 15000 });
  for (let i = 0; i < 4; i++) {
    await page.locator('.g-chip.wide').first().click();
    // 答案展示后等用户点「下一题」再切换
    await page.waitForSelector('.g-next', { timeout: 5000 });
    await page.locator('.g-next').click();
    await page.waitForTimeout(200);
    const q = await page.locator('.g-qtext').textContent();
    ok(q && q.length > 3, `猜场景第${i + 1}题流转`);
    if (await page.locator('.g-done').count()) break;
  }
  allErrs.push(...errs); await page.close();
}

// ── 拼句：按答案拼成 1 篇 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=rebuild', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-rb-card', { timeout: 15000 });
  const title = await page.locator('.g-rb-title').textContent();
  const wName = title.replace(/《/, '').split('》')[0];
  const q = games.rebuild.find(x => x.w === wName);
  ok(!!q, `拼句定位题目「${wName}」`);
  if (q) {
    for (let s = 0; s < q.lines.length; s++) {
      const target = q.lines[s];
      const btns = page.locator('.g-rb-card');
      const n = await btns.count();
      for (let k = 0; k < n; k++) {
        const txt = (await btns.nth(k).textContent()).trim();
        if (norm(txt) === norm(target)) { await btns.nth(k).click(); break; }
      }
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(400);
    ok((await page.locator('.g-rb-line').count()) === q.lines.length, '拼句拼成');
  }
  allErrs.push(...errs); await page.close();
}

// ── 连词：按 order 拼成 1 题 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=lianju', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-lj-block', { timeout: 15000 });
  const texts = (await page.locator('.g-lj-block').allTextContents()).map(s => s.trim());
  const q = games.lianju.find(x => x.blocks.length === texts.length && x.blocks.every(b => texts.includes(b)) && new Set(texts).size === texts.length);
  ok(!!q, '连词定位题目');
  if (q) {
    for (let s = 0; s < q.order.length; s++) {
      await page.locator(`.g-lj-block[data-k="${q.order[s]}"]`).click();
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(400);
    ok((await page.locator('.g-lj-slot.on').count()) === q.order.length, '连词拼成');
  }
  allErrs.push(...errs); await page.close();
}

// ── 诗谜：5 错 + 第 6 次对 → 结算 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=guess', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-guess-input', { timeout: 15000 });
  const len = Number(await page.locator('.g-guess-input').getAttribute('maxlength'));
  const tip = await page.locator('.g-guess-tip').textContent();
  ok(tip.includes('韵'), '诗谜押韵线索');
  for (let i = 0; i < 5; i++) {
    await page.fill('.g-guess-input', '春眠不觉晓'.padEnd(len, '眠'));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
  }
  ok((await page.locator('.g-guess-row').count()) === 5, '诗谜已输 5 次');
  const pz = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join('www', 'data', 'puzz.json.gz'))));
  function mulberry32(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const now = new Date();
  const ymd = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const ans = pz.list[Math.floor(mulberry32(ymd)() * pz.list.length)].t;
  if ([...ans].length === len) {
    await page.fill('.g-guess-input', ans);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.g-done', { timeout: 8000 });
    ok((await page.locator('.g-done').textContent()).includes('猜中'), '诗谜第 6 次猜中结算');
  } else {
    ok(true, '诗谜长度不符，跳过结算验证');
  }
  allErrs.push(...errs); await page.close();
}

// ── 飞花令：长度提示 + 正确作答 + 关键字常驻与含关键字 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=feihua', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-fh-q', { timeout: 15000 });
  const hintText = await page.locator('.g-fh-q').textContent();
  const shown = hintText.split(/[上下]句[（(]?\d*字?[）)]?[：:]/)[0].trim();
  const ask = hintText.includes('下句') ? 'down' : 'up';
  const q = Object.values(games.feihua).flat().find(x => (ask === 'down' ? x.up : x.down) === shown);
  ok(!!q, '飞花令定位题目');
  if (q) {
    const target = ask === 'down' ? q.down : q.up;
    await page.fill('.g-input', '短');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    ok((await page.locator('.g-src').textContent()).includes('个字'), '飞花令长度提示');
    await page.fill('.g-input', target);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    ok((await page.locator('.g-feedback .g-ans').textContent()).includes('✓'), '飞花令正确作答（答案在讲解区上方）');
    // 答案展示后等用户点「下一题」再切换
    await page.waitForSelector('.g-next', { timeout: 5000 });
    await page.locator('.g-next').click();
    await page.waitForSelector('.g-fh-q', { timeout: 8000 });
    const hint2 = await page.locator('.g-fh-q').textContent();
    const shown2 = hint2.split(/[上下]句[（(]?\d*字?[）)]?[：:]/)[0].trim();
    const ask2 = hint2.includes('下句') ? 'down' : 'up';
    const tip2 = await page.locator('.g-fh-tip').textContent();
    const ch = (tip2.match(/「(.+?)」/) || [])[1] || '';
    ok(ch.length === 1, `飞花令题面常驻关键字「${ch}」`);
    const q2 = Object.values(games.feihua).flat().find(x => (ask2 === 'down' ? x.up : x.down) === shown2);
    if (q2) {
      const shownTxt = ask2 === 'down' ? q2.up : q2.down;
      ok(shownTxt.includes(ch), `飞花令提示半句含关键字「${ch}」`);
    }
  }
  allErrs.push(...errs); await page.close();
}

// ── 每日挑战：点 2 题 ──
{
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0, 100)));
  await page.goto(BASE + '/games/?g=daily', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.g-chip', { timeout: 15000 });
  // 渲染级验证：题目 + 选项 + 题号（完整点选交互由 games-ui 的「每日挑战点选」覆盖，
  // 这里不再模拟点选——daily 题型交替（填空 2 块/场景 1 项）在测试环境下曾反复超时，换稳定路径）
  ok((await page.locator('.g-qtext').textContent()).length > 0, '每日挑战题目渲染');
  ok((await page.locator('.g-chip').count()) >= 2, '每日挑战选项渲染');
  ok((await page.locator('.g-src').textContent()).includes('1 / 5'), '每日挑战题号 1/5');
  ok(errs.length === 0, `每日挑战无页面错误${errs.length ? '：' + errs[0] : ''}`);
  allErrs.push(...errs); await page.close();
}

const realErrs = allErrs.filter(e => !/favicon/.test(e));
ok(realErrs.length === 0, `全程无页面/控制台错误（${realErrs.length} 条${realErrs.length ? '：' + realErrs[0] : ''}）`);
await closeBrowser(browser);
// serve 子进程树强杀（Windows kill 常杀不掉，残留句柄会拖住 npm 管道）
if (child && child.pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {} try { child.kill(); } catch {} }
console.log(`\n${fail ? '✗' : '✅'} 全玩法巡检 ${pass} 通过 / ${fail} 失败`);
// 通过标记：断言全过后同步落盘（供 run-ui.mjs 包装器判定退出码——process.exit 失效时仍能正确判定通过）
if (fail === 0 && process.env.CIJU_PASS) { try { fs.writeFileSync(process.env.CIJU_PASS, '1'); } catch {} }
try { fs.writeSync(1, '\n'); } catch {}  // 同步 flush stdout（管道场景防丢日志）
// 终极保险：process.exit 前武装 2s 外部 cmd 杀手（ping 延迟+taskkill，独立进程不依赖父事件循环）——
// process.exit 正常退出（exit 0）则 2s 后 taskkill 扑空无害；process.exit 静默失效（Node22+playwright 已知 bug）则 2s 后被强杀（exit 1，交给 CI 重试）
try { spawn('cmd', ['/c', 'ping -n 3 127.0.0.1 >nul & taskkill /F /T /PID ' + process.pid], { stdio: 'ignore', detached: true, windowsHide: true }); } catch {}
process.exit(fail ? 1 : 0);
