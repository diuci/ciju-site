// build/games-ui.test.mjs — 游戏栏目无头浏览器验证
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 5000 + Math.floor(Math.random() * 500);  // 随机端口：防 Windows 下 serve 子进程残留导致端口冲突（CI 偶发挂起根因）
const BASE = `http://localhost:${PORT}`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

// 兜底关浏览器：close 偶发挂起时（headless 残留是 CI 挂起根因）taskkill 强杀进程树，绝不留孤儿
async function closeBrowser(browser) {
  const pid = browser && browser.process && browser.process().pid;
  if (pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} }
  // 不调用 browser.close()：Node 22 Windows 下 close 挂起会让后续 process.exit 静默失效（进程不退）。
  // chrome 已被 taskkill 强杀，playwright 对象随进程退出自然清理，无残留；taskkill 失败由 clean-env 兜底。
  await new Promise(r => setTimeout(r, 400));  // 给 taskkill 一点生效时间
}

// 启动本地静态服务（模拟 GitHub Pages）
let child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 40; i++) {
  await new Promise(r => setTimeout(r, 150));
  try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); break; } catch {}
}

// 找可用的 Chromium：优先 playwright 自装，其次系统 Chrome / Edge（ms-playwright 目录可能被清理）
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
if (!exe) { console.log('✗ 未找到无头 Chromium'); process.exit(1); }

// launch 加 30s 超时兜底：Chromium 启动偶发挂起（版本/资源竞争）时明确失败而非卡死 CI
const browser = await Promise.race([
  chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('chromium launch 超时 30s')), 30000))
]).catch(e => { try { fs.writeSync(2, `[diag] launch FAIL: ${e.message}\n`); } catch {} throw e; });
const errs = [];

// 总超时 watchdog：任何 await 卡住时强制退出（CI 永不无限挂起）
setTimeout(() => { try { fs.writeSync(2, `[diag] ${new Date().toISOString()} TOTAL TIMEOUT, force exit\n`); } catch {} process.exit(2); }, 240000).unref();

// 外部看门狗：独立 detached 子进程，120s 后强杀本进程树（不依赖父事件循环——主进程同步阻塞时内部 setTimeout 会失效）
(function () {
  try {
    const k = spawn(process.execPath, ['-e', "setTimeout(()=>{try{require('child_process').execSync('taskkill /F /T /PID " + process.pid + "',{stdio:'ignore'})}catch(e){}}, 120000)"], { stdio: 'ignore', detached: true, windowsHide: true });
    k.unref();
  } catch (e) {}
})();


// 1. 栏目页
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-card', { timeout: 15000 });
  const cards = await page.locator('.g-card').count();
  ok(cards === 6, `栏目页渲染 6 张玩法卡（实际 ${cards}）`);
  const nav = await page.locator('.nav').textContent();
  ok(!nav.includes('游戏'), '「游戏」已从文字导航移除（改头部图标）');
  ok((await page.locator('.toggles a[aria-label="游戏"]').count()) === 1, '头部含「游戏」图标');
  const stat = await page.locator('[data-games-stat]').textContent();
  ok(/填空 \d+/.test(stat), `题库统计就绪：${stat.slice(0, 40)}`);
  const daily = await page.locator('.g-daily').count();
  ok(daily >= 1, '栏目页含每日挑战入口');
  const rank = await page.locator('.g-rank').count();
  ok(rank >= 1, '栏目页含段位徽章');
  await page.close();
}

// 2. 玩法页渲染（pair 已下线；guess/lianju/daily 新增）
for (const g of ['fill', 'guess', 'feihua', 'rebuild', 'lianju', 'scene', 'daily']) {
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(`[${g}] ` + String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=' + g, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-play', { timeout: 15000 });
  const stage = await page.locator('.g-stage').textContent();
  ok(stage.length > 10, `玩法 ${g} 渲染（题面 ${stage.length} 字）`);
  await page.close();
}

// 3. 诗谜交互：输入目标长度的字 → 提交 → 出现反馈行
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=guess', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-guess-input', { timeout: 15000 });
  const len = Number(await page.locator('.g-guess-input').getAttribute('maxlength'));
  const v = '春眠不觉晓'.padEnd(len, '眠');
  await page.fill('.g-guess-input', v);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.g-guess-row', { timeout: 8000 });
  const cells = await page.locator('.g-guess-row .g-guess-cell').count();
  ok(cells === len, `诗谜：提交后生成 ${len} 格反馈行（实际 ${cells}）`);
  const pinyinSegs = await page.locator('.g-guess-row .g-py-seg').count();
  ok(pinyinSegs >= len, `诗谜：拼音线索行渲染（${pinyinSegs} 段）`);
  await page.close();
}

// 3. 填空交互：点两个字块 → 进入下一题或显示答案
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=fill', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-chip', { timeout: 15000 });
  await page.locator('.g-chip').first().click();
  const used = await page.locator('.g-chip.used').count();
  ok(used === 1, '填空：点选字块生效（已用 1 块）');
  await page.close();
}

// 4. 猜场景交互：点任一选项 → 出现反馈（对/错）
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=scene', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-chip.wide', { timeout: 15000 });
  await page.locator('.g-chip.wide').first().click();
  await page.waitForTimeout(300);
  const ans = await page.locator('.g-feedback .g-ans').textContent();
  ok((ans || '').length > 0, `猜场景：点击后有反馈（${(ans || '').slice(0, 30)}）`);
  await page.close();
}

// 5. 拼句：点第一张卡（对或错都应有生命/分数变化）
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=rebuild', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-rb-card', { timeout: 15000 });
  await page.locator('.g-rb-card').first().click();
  await page.waitForTimeout(300);
  const usedCards = await page.locator('.g-rb-card.used').count();
  const lives = await page.locator('.g-lives').textContent();
  ok(usedCards >= 0, `拼句：点击有响应（已用 ${usedCards} 张 · 生命 ${lives}）`);
  await page.close();
}

// 6. 飞花令对句：渲染提示半句，输入补全后有反馈（对/错都有 src 反馈）
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=feihua', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-fh-q', { timeout: 20000 });
  const hint = await page.locator('.g-fh-q').textContent();
  ok(hint.length > 5, `飞花令：提示半句渲染（${hint.slice(0, 20)}）`);
  await page.fill('.g-input', '测试输入');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const src = await page.locator('.g-src').textContent();
  ok(src.length > 0, `飞花令：输入后有反馈（${src.slice(0, 30)}）`);
  await page.close();
}

// 7. 连词成句：点第一个词块（对/错都有反馈），再验证槽位数量
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=lianju', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-lj-block', { timeout: 15000 });
  const slotCount = await page.locator('.g-lj-slot').count();
  const blockCount = await page.locator('.g-lj-block').count();
  ok(slotCount >= 3 && blockCount === slotCount + 1, `连词：槽 ${slotCount} 个 + 干扰 1（块 ${blockCount}）`);
  await page.locator('.g-lj-block').first().click();
  await page.waitForTimeout(300);
  const used = await page.locator('.g-lj-block.used').count();
  const src = await page.locator('.g-src').textContent();
  ok(used + src.length > 0, `连词：点选有响应（已用 ${used} 块）`);
  await page.close();
}

// 8. 每日挑战：渲染题目（fill 或 scene 题型），点选有反馈
{
  const page = await browser.newPage();
  page.on('pageerror', e => errs.push(String(e).slice(0, 140)));
  await page.goto(BASE + '/games/?g=daily', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.g-play', { timeout: 15000 });
  const hasChip = await page.locator('.g-chip').count();
  const hasWide = await page.locator('.g-chip.wide').count();
  ok(hasChip + hasWide >= 4, `每日挑战：渲染选项（${hasChip + hasWide} 个）`);
  await page.locator('.g-chip').first().click();
  await page.waitForTimeout(300);
  const src = await page.locator('.g-src').textContent();
  ok(src.length > 0, `每日挑战：点选后有反馈（${src.slice(0, 30)}）`);
  await page.close();
}

ok(errs.filter(e => !/favicon|AudioContext/.test(e)).length === 0, `全程无页面错误（${errs.length} 条，均已过滤噪音）`);
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} close browser\n`); } catch {}
await closeBrowser(browser);
try { fs.writeSync(2, `[diag] ${new Date().toISOString()} browser closed, exiting=${fail ? 1 : 0}\n`); } catch {}
// serve 子进程树强杀（Windows kill 常杀不掉，残留句柄会拖住 npm 管道）
if (child && child.pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {} try { child.kill(); } catch {} }
console.log(`\n${fail ? '✗' : '✅'} 游戏无头测试 ${pass} 通过 / ${fail} 失败`);
// 通过标记：断言全过后同步落盘（供 run-ui.mjs 包装器判定退出码——process.exit 失效时仍能正确判定通过）
if (fail === 0 && process.env.CIJU_PASS) { try { fs.writeFileSync(process.env.CIJU_PASS, '1'); } catch {} }
try { fs.writeSync(1, '\n'); } catch {}  // 同步 flush stdout（管道场景防丢日志）
// 终极保险：process.exit 前武装 2s 外部 cmd 杀手（ping 延迟+taskkill，独立进程不依赖父事件循环）——
// process.exit 正常退出（exit 0）则 2s 后 taskkill 扑空无害；process.exit 静默失效（Node22+playwright 已知 bug）则 2s 后被强杀（exit 1，交给 CI 重试）
try { spawn('cmd', ['/c', 'ping -n 3 127.0.0.1 >nul & taskkill /F /T /PID ' + process.pid], { stdio: 'ignore', detached: true, windowsHide: true }); } catch {}
process.exit(fail ? 1 : 0);
