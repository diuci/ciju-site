// 简繁切换 浏览器端实测：DOM 出口转换 + 切换往返精确还原 + 刷新持久化 + 繁体检索归一 + 无页面错误。
// 这是 lang.test.mjs（纯函数级）之外的真机层验证——覆盖 walkConvert/restoreWalk/observer/开关流程。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 5000 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;

async function closeBrowser(browser) {
  const pid = browser && browser.process && browser.process().pid;
  if (pid) { try { spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} }
  await new Promise(r => setTimeout(r, 400));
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
      for (const p of [path.join(dir, v, 'chrome-win64', 'chrome.exe'), path.join(dir, v, 'chrome-win', 'chrome.exe')]) {
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const p of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']) {
    if (fs.existsSync(p)) return p;
  }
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
setTimeout(() => { try { fs.writeSync(2, `[diag] TOTAL TIMEOUT, force exit\n`); } catch {} process.exit(2); }, 240000).unref();
(function () {
  try {
    const k = spawn(process.execPath, ['-e', "setTimeout(()=>{try{require('child_process').execSync('taskkill /F /T /PID " + process.pid + "',{stdio:'ignore'})}catch(e){}}, 90000)"], { stdio: 'ignore', detached: true, windowsHide: true });
    k.unref();
  } catch (e) {}
})();

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  /* ── 1) 首页初始为简体 ── */
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.brand-text', { timeout: 15000 });
  await page.waitForTimeout(1200);  // 等首页数据渲染稳定，作为还原基线
  const lang0 = await page.evaluate(() => document.documentElement.lang);
  const brand0 = (await page.locator('.brand-text b').textContent()).trim();
  const btn0 = (await page.locator('[data-lang-toggle]').textContent()).trim();
  const baseline = await page.evaluate(() => document.body.innerText);
  ok(lang0 === 'zh-CN' && brand0 === '词句' && btn0 === '繁', `初始简体：lang=${lang0} 品牌=${brand0} 开关=${btn0}`);

  /* ── 2) 切到繁体：DOM 出口整站转换 ── */
  await page.click('[data-lang-toggle]');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-TW', null, { timeout: 15000 });
  await page.waitForTimeout(800);  // 等 opencc 懒加载 + 全树转换完成
  const lang1 = await page.evaluate(() => document.documentElement.lang);
  const brand1 = (await page.locator('.brand-text b').textContent()).trim();
  const btn1 = (await page.locator('[data-lang-toggle]').textContent()).trim();
  const aria1 = await page.locator('[data-lang-toggle]').getAttribute('aria-label');
  const h1Text = (await page.locator('h1').textContent()).trim();
  ok(lang1 === 'zh-TW', `繁体已生效：html lang=${lang1}`);
  ok(brand1 === '詞句', `品牌文案已转繁体：${brand1}`);
  ok(h1Text === '此刻，說句好的', `H1 已转繁体：${h1Text}`);
  ok(btn1 === '简' && /简体/.test(aria1), `开关已指向简体：${btn1}/${aria1}`);
  const stillResp = await page.evaluate(() => { const t = document.querySelector('h1'); return t ? t.textContent : 'missing'; });
  ok(stillResp === '此刻，說句好的', '页面未卡死（observer 无成环），H1 仍可读');

  /* ── 3) 切回简体：逐字精确还原 ── */
  await page.click('[data-lang-toggle]');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN', null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const lang2 = await page.evaluate(() => document.documentElement.lang);
  const brand2 = (await page.locator('.brand-text b').textContent()).trim();
  const btn2 = (await page.locator('[data-lang-toggle]').textContent()).trim();
  const restored = await page.evaluate(() => document.body.innerText);
  ok(lang2 === 'zh-CN' && brand2 === '词句' && btn2 === '繁', `切回简体：lang=${lang2} 品牌=${brand2} 开关=${btn2}`);
  ok(restored === baseline, `全页文本逐字还原（innerText 与初始基线完全一致，${restored.length} 字符）`);

  /* ── 4) 刷新持久化：上次选了繁体，重开仍是繁体 ── */
  await page.click('[data-lang-toggle]');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-TW', null, { timeout: 15000 });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.lang === 'zh-TW', null, { timeout: 20000 });
  await page.waitForTimeout(800);
  const brandReload = (await page.locator('.brand-text b').textContent()).trim();
  ok(brandReload === '詞句', `刷新后保持繁体：品牌=${brandReload}`);

  /* ── 5) 繁体检索归一：繁体查询能命中简体索引 ── */
  await page.goto(BASE + '/search/?q=' + encodeURIComponent('舉頭望明月'), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-status], .search-status, .list-wrap', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(3500);  // 等分片到位收敛
  const found = await page.evaluate(() => document.body.innerText.includes('舉頭望明月') || document.body.innerText.includes('低头思故乡'));
  ok(found, '繁体查询「舉頭望明月」经归一命中简体索引并渲染');

  /* ── 6) 无页面错误 ── */
  const noErrors = errors.filter(e => !/favicon|net::|404/.test(e));
  ok(noErrors.length === 0, `全程无页面错误（${noErrors.length ? noErrors.join(' | ') : '干净'}）`);

  /* ── 清理：切回简体，避免影响同源其他测试 ── */
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  const curLang = await page.evaluate(() => document.documentElement.lang);
  if (curLang === 'zh-TW') { await page.click('[data-lang-toggle]').catch(() => {}); }
  await page.close();
} catch (e) {
  console.log('  ✗ 测试异常:', e.message);
  fail++;
}

await closeBrowser(browser);
stopServer();

console.log(`\n简繁切换浏览器实测：${pass} 通过 · ${fail} 失败`);
if (fail === 0 && process.env.CIJU_PASS) { try { fs.writeFileSync(process.env.CIJU_PASS, '1'); } catch {} }
process.exit(fail ? 1 : 0);
