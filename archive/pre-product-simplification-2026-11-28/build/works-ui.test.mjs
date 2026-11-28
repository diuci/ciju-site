// 原文库新页面无头验证：/works/ 栏目页渲染 + /works/?w= 详情页渲染
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 5000 + Math.floor(Math.random() * 500);  // 随机端口：防 serve 子进程残留导致端口冲突
const BASE = `http://localhost:${PORT}`;

// 兜底关浏览器：close 偶发挂起时（headless 残留是 CI 挂起根因）taskkill 强杀进程树，绝不留孤儿
async function closeBrowser(browser) {
  const pid = browser && browser.process && browser.process().pid;
  if (pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} }
  // 不调用 browser.close()：Node 22 Windows 下 close 挂起会让后续 process.exit 静默失效（进程不退）。
  // chrome 已被 taskkill 强杀，playwright 对象随进程退出自然清理，无残留；taskkill 失败由 clean-env 兜底。
  await new Promise(r => setTimeout(r, 400));  // 给 taskkill 一点生效时间
}

let child = null;
async function ensureServer() {
  const alive = async () => { try { await fetch(BASE + '/', { signal: AbortSignal.timeout(800) }); return true; } catch { return false; } };
  if (await alive()) return;
  child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); if (await alive()) return; }
  throw new Error('本地服务未启动');
}
function stopServer() { if (child) { try { child.kill(); } catch {} child = null; } }

const exe = (() => {
  const dir = 'C:/Users/chenhua/AppData/Local/ms-playwright';
  if (fs.existsSync(dir)) {
    const ver = fs.readdirSync(dir).filter(d => d.startsWith('chromium-'));
    if (ver.length) {
      const v = ver.sort().pop();
      const p = path.join(dir, v, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(p)) return p;
      const p2 = path.join(dir, v, 'chrome-win', 'chrome.exe');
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

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

await ensureServer();
if (!exe) { console.log('✗ 未找到无头 Chromium'); process.exit(1); }

const browser = await Promise.race([
  chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('chromium launch 超时 30s')), 30000))
]).catch(e => { try { fs.writeSync(2, `[diag] launch FAIL: ${e.message}\n`); } catch {} throw e; });
// 总超时 watchdog：任何 await 卡住时强制退出（CI 永不无限挂起）
setTimeout(() => { try { fs.writeSync(2, `[diag] ${new Date().toISOString()} TOTAL TIMEOUT, force exit\n`); } catch {} process.exit(2); }, 240000).unref();

// 外部看门狗：独立 detached 子进程，120s 后强杀本进程树（不依赖父事件循环——主进程同步阻塞时内部 setTimeout 会失效）
(function () {
  try {
    const k = spawn(process.execPath, ['-e', "setTimeout(()=>{try{require('child_process').execSync('taskkill /F /T /PID " + process.pid + "',{stdio:'ignore'})}catch(e){}}, 60000)"], { stdio: 'ignore', detached: true, windowsHide: true });
    k.unref();
  } catch (e) {}
})();

try {
  // ── 栏目页 /works/ ──
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '/works/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.w-card', { timeout: 20000 });
  const cardCount = await page.locator('.w-card').count();
  const statText = await page.locator('[data-works-stat]').textContent();
  ok(cardCount > 100, `栏目页渲染出卡片 ${cardCount} 张`);
  ok(/原文库共 \d+ 篇/.test(statText), `统计条正常：${statText.slice(0, 40)}`);
  // Tab 切换
  await page.click('[data-wtab="author"]');
  await page.waitForTimeout(300);
  const authorGroups = await page.locator('.w-group-h').count();
  ok(authorGroups > 10, `按作者 Tab 分组 ${authorGroups} 组`);
  // 类型筛选
  await page.click('[data-wtype="词"]');
  await page.waitForTimeout(300);
  const wordCards = await page.locator('.w-card').count();
  ok(wordCards > 100 && wordCards < cardCount, `类型筛「词」剩 ${wordCards} 张`);
  // 检索（先切回「全部」类型，避免词筛选干扰）
  await page.click('[data-wtype=""]');
  await page.waitForTimeout(300);
  await page.fill('#wq', '望岳');
  await page.waitForTimeout(500);
  const qCards = await page.locator('.w-card').count();
  ok(qCards >= 1, `检索「望岳」命中 ${qCards} 张`);
  // 点进详情
  await page.click('.w-card >> nth=0');
  await page.waitForSelector('.wd-body', { timeout: 15000 });
  const hasText = await page.locator('.q-work-text').count();
  ok(hasText === 1, '详情页渲染原文主体');
  // 朗读全文按钮：存在 + 点击切换 on 状态 + 再点恢复
  const speakBtn = page.locator('[data-work-speak]');
  ok((await speakBtn.count()) === 1, '原文详情页有朗读按钮');
  if ((await speakBtn.count()) === 1) {
    await speakBtn.click();
    await page.waitForTimeout(300);
    ok((await page.locator('[data-work-speak].on').count()) === 1, '朗读按钮点击进入朗读态');
    await speakBtn.click();
    await page.waitForTimeout(200);
    ok((await speakBtn.textContent()).includes('朗读'), '再次点击停止并恢复文案');
  }
  const noErrors = errors.filter(e => !/favicon|net::/.test(e));
  ok(noErrors.length === 0, `无页面错误（${noErrors.length ? noErrors.join(' | ') : '干净'}）`);
  await page.close();

  // ── 详情页 /works/?w=望岳 直连 ──
  const page2 = await browser.newPage();
  const errs2 = [];
  page2.on('pageerror', e => errs2.push(String(e)));
  await page2.goto(BASE + '/works/?w=' + encodeURIComponent('望岳'), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page2.waitForSelector('.wd-body', { timeout: 20000 });
  const body = await page2.locator('.q-work-text').textContent();
  ok(body.includes('会当凌绝顶'), '望岳全文包含「会当凌绝顶」');
  const pieces = await page2.locator('.w-piece').count();
  ok(pieces >= 3, `同篇拆句渲染 ${pieces} 条`);
  const title = await page2.title();
  ok(/望岳/.test(title), `页面标题 ${title}`);
  ok(errs2.filter(e => !/favicon/.test(e)).length === 0, `详情页无错误（${errs2.length}）`);
  await page2.close();

  // ── 不存在作品 404 提示 ──
  const page3 = await browser.newPage();
  await page3.goto(BASE + '/works/?w=' + encodeURIComponent('不存在之篇'), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page3.waitForSelector('#detail-root h1', { timeout: 20000 });
  const h1 = await page3.locator('#detail-root h1').textContent();
  ok(/没有找到/.test(h1), `未知作品显示「${h1.trim()}」`);
  await page3.close();
} catch (e) {
  console.log('  ✗ 异常：' + e.message);
  fail++;
} finally {
  try { fs.writeSync(2, `[diag] ${new Date().toISOString()} close browser\n`); } catch {}
  await closeBrowser(browser);
  try { fs.writeSync(2, `[diag] ${new Date().toISOString()} browser closed\n`); } catch {}
  // serve 子进程树强杀（Windows kill 常杀不掉，残留句柄会拖住 npm 管道）
  if (child && child.pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {} try { child.kill(); } catch {} }
  stopServer();
}

console.log(`\n${fail ? '✗' : '✅'} 原文库无头验证 ${pass} 通过 / ${fail} 失败`);
// 通过标记：断言全过后同步落盘（供 run-ui.mjs 包装器判定退出码——process.exit 失效时仍能正确判定通过）
if (fail === 0 && process.env.CIJU_PASS) { try { fs.writeFileSync(process.env.CIJU_PASS, '1'); } catch {} }
try { fs.writeSync(1, '\n'); } catch {}  // 同步 flush stdout（管道场景防丢日志）
// 终极保险：process.exit 前武装 2s 外部 cmd 杀手（ping 延迟+taskkill，独立进程不依赖父事件循环）——
// process.exit 正常退出（exit 0）则 2s 后 taskkill 扑空无害；process.exit 静默失效（Node22+playwright 已知 bug）则 2s 后被强杀（exit 1，交给 CI 重试）
try { spawn('cmd', ['/c', 'ping -n 3 127.0.0.1 >nul & taskkill /F /T /PID ' + process.pid], { stdio: 'ignore', detached: true, windowsHide: true }); } catch {}
process.exit(fail ? 1 : 0);
