// 原文库最终链路验证：首页导航→原文库→详情(作者卡)→作者页→搜索跳转
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 5000 + Math.floor(Math.random() * 500);  // 随机端口：防 serve 子进程残留导致端口冲突
const BASE = `http://localhost:${PORT}`;
let child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); break; } catch {} }

// 兜底关浏览器：close 偶发挂起时（headless 残留是 CI 挂起根因）taskkill 强杀进程树，绝不留孤儿
async function closeBrowser(browser) {
  const pid = browser && browser.process && browser.process().pid;
  if (pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} }
  // 不调用 browser.close()：Node 22 Windows 下 close 挂起会让后续 process.exit 静默失效（进程不退）。
  // chrome 已被 taskkill 强杀，playwright 对象随进程退出自然清理，无残留；taskkill 失败由 clean-env 兜底。
  await new Promise(r => setTimeout(r, 400));  // 给 taskkill 一点生效时间
}

// 找可用的 Chromium：优先 playwright 自装，其次系统 Chrome / Edge
import fs from 'node:fs';
const exe = (() => {
  const dir = 'C:/Users/chenhua/AppData/Local/ms-playwright';
  if (fs.existsSync(dir)) {
    for (const ver of fs.readdirSync(dir).filter(x => x.startsWith('chromium-'))) {
      const p = path.join(dir, ver, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(p)) return p;
      const p2 = path.join(dir, ver, 'chrome-win', 'chrome.exe');
      if (fs.existsSync(p2)) return p2;
    }
  }
  const sys = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
  ];
  for (const p of sys) if (fs.existsSync(p)) return p;
  return null;
})();
if (!exe) { console.log('✗ 未找到可用的 Chromium/Chrome/Edge'); process.exit(1); }
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} launching\n`); } catch {}
// launch 加 30s 超时兜底：Chromium 启动偶发挂起（版本/资源竞争）时明确失败而非卡死 CI
const browser = await Promise.race([
  chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('chromium launch 超时 30s')), 30000))
]).catch(e => { try { fs.writeSync(2, `[diag] launch FAIL: ${e.message}\n`); } catch {} throw e; });
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} launched\n`); } catch {}
// 总超时 watchdog：任何 await 卡住时强制退出（CI 永不无限挂起）
setTimeout(() => { try { fs.writeSync(2, `[diag] ${new Date().toISOString()} TOTAL TIMEOUT, force exit\n`); } catch {} process.exit(2); }, 240000).unref();

// 外部看门狗：独立 detached 子进程，120s 后强杀本进程树（不依赖父事件循环——主进程同步阻塞时内部 setTimeout 会失效）
(function () {
  try {
    const k = spawn(process.execPath, ['-e', "setTimeout(()=>{try{require('child_process').execSync('taskkill /F /T /PID " + process.pid + "',{stdio:'ignore'})}catch(e){}}, 120000)"], { stdio: 'ignore', detached: true, windowsHide: true });
    k.unref();
  } catch (e) {}
})();

const page = await browser.newPage();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0, 120)));

// 注意：首页 prefetchAll 后台下载全量数据，networkidle 会被拖到超时 → 用 domcontentloaded + 显式等待
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.nav', { timeout: 15000 });
const navText = await page.locator('.nav').textContent();
ok(navText.includes('查原文'), '「查原文」已回到文字导航');
ok(navText.indexOf('查原文') > navText.indexOf('按作者'), '「查原文」排在「按作者」之后');
ok((await page.locator('.toggles a[aria-label="原文"], .toggles a[aria-label="查原文"]').count()) === 0, '「查原文」不再是头部图标');

await page.goto(BASE + '/works/', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.w-card', { timeout: 20000 });
ok((await page.locator('.w-card').count()) > 1000, '原文库渲染卡片');

await page.goto(BASE + '/works/?w=' + encodeURIComponent('将进酒'), { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.wd-body', { timeout: 20000 });
const bodyText = await page.locator('.wd-body').textContent();
ok(bodyText.includes('天生我材必有用'), '将进酒全文');
const hasAuthor = await page.locator('.wd-author').count();
ok(hasAuthor === 1, '详情页含作者档案卡');
const authorDesc = await page.locator('.wd-author-desc').textContent().catch(() => '');
ok(authorDesc.includes('诗仙') || authorDesc.includes('唐代'), '作者简介内容正确');

await page.goto(BASE + '/authors/?id=libai', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.a-info', { timeout: 20000 });
const aInfo = await page.locator('.a-info').textContent();
ok(aInfo.includes('701-762'), '作者页显示生卒年 701-762');

await page.goto(BASE + '/search/?q=天生我材', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('.q-work', { timeout: 25000 });
const href = await page.locator('.q-work').first().getAttribute('href');
ok(href && href.includes('works/?w='), '搜索卡片「查看原文」为超链接');

await page.click('.q-work >> nth=0');
await page.waitForSelector('.wd-body', { timeout: 15000 });
ok(true, '超链接跳转详情页成功');

ok(errs.filter(e => !/favicon/.test(e)).length === 0, '全程无页面错误（' + errs.length + '）');
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} close browser\n`); } catch {}
await closeBrowser(browser);
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} browser closed\n`); } catch {}
// serve 子进程树强杀（Windows kill 常杀不掉，残留句柄会拖住 npm 管道）
if (child && child.pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {} try { child.kill(); } catch {} }
console.log(`\n${fail ? '✗' : '✅'} 最终验证 ${pass} 通过 / ${fail} 失败`);
// 通过标记：断言全过后同步落盘（供 run-ui.mjs 包装器判定退出码——process.exit 失效时仍能正确判定通过）
if (fail === 0 && process.env.CIJU_PASS) { try { fs.writeFileSync(process.env.CIJU_PASS, '1'); } catch {} }
try { fs.writeSync(1, '\n'); } catch {}  // 同步 flush stdout（管道场景防丢日志）
// 终极保险：process.exit 前武装 2s 外部 cmd 杀手（ping 延迟+taskkill，独立进程不依赖父事件循环）——
// process.exit 正常退出（exit 0）则 2s 后 taskkill 扑空无害；process.exit 静默失效（Node22+playwright 已知 bug）则 2s 后被强杀（exit 1，交给 CI 重试）
try { spawn('cmd', ['/c', 'ping -n 3 127.0.0.1 >nul & taskkill /F /T /PID ' + process.pid], { stdio: 'ignore', detached: true, windowsHide: true }); } catch {}
process.exit(fail ? 1 : 0);
