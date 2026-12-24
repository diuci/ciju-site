// 产品浏览器验收：统一八站外壳、简体、今日/随机、繁体查询归一与 retired 410。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 5200 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
let pass = 0, fail = 0, child = null, browser = null;
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

async function ensureServer() {
  try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); return; } catch {}
  child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 150));
    try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); return; } catch {}
  }
  throw new Error('本地服务未启动');
}
function findChromium() {
  const dir = 'C:/Users/chenhua/AppData/Local/ms-playwright';
  if (fs.existsSync(dir)) {
    const versions = fs.readdirSync(dir).filter(d => d.startsWith('chromium-')).sort();
    if (versions.length) for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const exe = path.join(dir, versions.at(-1), rel);
      if (fs.existsSync(exe)) return exe;
    }
  }
  for (const exe of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

await ensureServer();
const exe = findChromium();
if (!exe) { console.error('✗ 未找到 Chromium'); process.exit(1); }
try {
  browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] });
  const context = await browser.newContext();
  await context.addInitScript(() => { try { localStorage.setItem('ciju.lang', 't'); } catch {} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.dc-brand-t', { timeout: 15000 });
  ok((await page.locator('.dc-brand-t').textContent()).trim() === '积累馆', '顶栏品牌为积累馆');
  ok(await page.locator('.dc-nav-group').count() === 4, '桌面顶栏四个分组');
  ok(await page.locator('.dc-nav-site').count() === 7, '桌面顶栏七个分站入口');
  ok(!(await page.locator('body').innerText()).includes('月冕') && !(await page.locator('body').innerText()).includes('大作战'), '月冕和大作战不进入导航');
  ok(await page.locator('.ciju-subnav').count() === 1, '站内栏目作为二级导航');
  ok(await page.locator('[data-lang-toggle]').count() === 0 && await page.locator('html').getAttribute('lang') === 'zh-CN', '旧繁体偏好不生效，界面统一简体');
  ok((await page.locator('h1').textContent()).includes('想说的话，这儿有一句'), '简体文案未转换');
  await page.waitForFunction(() => { const el = document.querySelector('[data-today]'); return el && !el.hidden && el.textContent.trim(); }, null, { timeout: 30000 });
  ok((await page.locator('[data-today]').innerText()).includes('历史上的今天'), '首页今日与历史上的今天保留');
  await page.locator('[data-random]').first().click();
  await page.waitForFunction(() => { const el = document.querySelector('[data-random-box]'); return el && !el.hidden && el.querySelector('.q-text'); }, null, { timeout: 30000 });
  ok((await page.locator('[data-random-box] .q-text').textContent()).trim().length > 0, '随机一句可用');
  ok(await page.locator('[data-random-box] .btn-copy').count() >= 2, '复制与带出处复制按钮保留');
  const theme0 = await page.locator('html').getAttribute('data-theme');
  await page.locator('#themeBtn').click();
  ok(await page.locator('html').getAttribute('data-theme') !== theme0, '统一主题开关可用');

  await page.setViewportSize({ width: 390, height: 844 });
  ok(await page.locator('.dc-tabbar').isVisible(), '移动端全局底栏显示');
  ok(await page.locator('.dc-tab').count() === 5, '移动底栏为五格');
  ok((await page.locator('.dc-tab.on .tx').textContent()).trim() === '好句', '本站底栏高亮好句');
  const tabHrefs = await page.locator('.dc-tab').evaluateAll(els => els.map(e => e.href));
  ok(!tabHrefs.some(href => href.includes('ciju.diuci.com/games')), '积累馆底栏不包含已下线游戏路由');

  ok((await page.locator('.hero-search').getAttribute('action')) === 'https://diuci.com/search/', '首页搜索统一提交主站');
  ok(await page.locator('.ciju-subnav a[href="search/"]').count() === 0, '站内导航不再保留独立搜索');
  const retiredSearch = await page.request.get(BASE + '/search/?q=' + encodeURIComponent('舉頭望明月'));
  const retiredBody = await retiredSearch.text();
  ok(retiredBody.includes('https://diuci.com/search/') && !retiredBody.includes('data-search-form'), '旧搜索页跳转主站且不再渲染独立搜索');
  for (const p of ['/works/?w=test', '/games/?g=daily']) {
    const r = await page.request.get(BASE + p);
    ok(r.status() === 410, `${p} 浏览器请求返回 410`);
  }
  ok(errors.length === 0, `全程无页面脚本错误（${errors.join(' | ') || '干净'}）`);
  await context.close();
} catch (e) {
  fail++;
  console.log('  ✗ 测试异常:', e.stack || e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child) child.kill();
}
console.log(`\n产品浏览器验收：${pass} 通过 · ${fail} 失败`);
if (fail === 0 && process.env.CIJU_PASS) fs.writeFileSync(process.env.CIJU_PASS, '1');
process.exit(fail ? 1 : 0);
