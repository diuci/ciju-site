// 故事馆 2.0 浏览器实测：故事自动记已读、首页接着读、清空、路线下一站与回看。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright-core'

const PORT = 5700 + Math.floor(Math.random() * 300)
const BASE = `http://localhost:${PORT}`
let pass = 0, fail = 0, child = null, browser = null
const ok = (c, msg) => { if (c) { pass++; console.log('  ✓ ' + msg) } else { fail++; console.log('  ✗ ' + msg) } }
const KEY = 'ciju.gushi.read.v1'

async function ensureServer() {
  try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); return } catch {}
  child = spawn(process.execPath, [path.join('build', 'serve.mjs'), String(PORT)], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 150))
    try { await fetch(BASE + '/', { signal: AbortSignal.timeout(500) }); return } catch {}
  }
  throw new Error('本地服务未启动')
}
function findChromium() {
  const local = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')
  if (fs.existsSync(local)) {
    const versions = fs.readdirSync(local).filter(d => d.startsWith('chromium-')).sort()
    if (versions.length) for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const exe = path.join(local, versions.at(-1), rel)
      if (fs.existsSync(exe)) return exe
    }
  }
  for (const exe of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
    if (fs.existsSync(exe)) return exe
  }
  return null
}

await ensureServer()
const exe = findChromium()
if (!exe) { console.error('✗ 未找到 Chromium'); process.exit(1) }
try {
  browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'] })
  const context = await browser.newContext({ viewport: { width: 1180, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

  // 1. 故事详情页自动写入本机已读，并出现甲骨/成语接龙延伸入口
  await page.goto(`${BASE}/gushi/wan-bi-gui-zhao/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('.gs-article', { timeout: 15000 })
  const read1 = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), KEY)
  ok(Array.isArray(read1) && read1.includes('wan-bi-gui-zhao'), '读完故事详情自动记入本机已读')
  const jiaguHref = await page.locator('.gs-jiagu a').first().getAttribute('href').catch(() => null)
  ok(Boolean(jiaguHref && jiaguHref.includes('jiagu.diuci.com')), '故事页出现「认一个字 · 看甲骨字形」入口')
  const cyHref = await page.locator('.gs-card-more a[href*="play.diuci.com/chengyu"]').first().getAttribute('href').catch(() => null)
  ok(Boolean(cyHref), '故事页出现成语接龙玩法入口')

  // 2. 故事馆首页：接着读跳过已读、显示本机已读 1 篇、卡片显示已读标记
  await page.goto(`${BASE}/gushi/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('#gsContinueCard', { timeout: 15000 })
  const homeState = await page.evaluate(k => ({
    read: JSON.parse(localStorage.getItem(k) || '[]'),
    count: document.getElementById('gsContinueCount')?.textContent || '',
    href: document.getElementById('gsContinue')?.getAttribute('href') || '',
    title: document.getElementById('gsContinueTitle')?.textContent || '',
    trailProgress: document.querySelector('[data-gs-trail-slugs*="wan-bi-gui-zhao"] [data-gs-trail-progress]')?.textContent || ''
  }), KEY)
  ok(homeState.read.includes('wan-bi-gui-zhao'), '首页读取同一份本机已读')
  ok(homeState.count.includes('本机已读 1 篇'), '首页显示「本机已读 1 篇」')
  ok(homeState.href && !homeState.href.endsWith('/gushi/wan-bi-gui-zhao/'), '接着读跳到未读故事而不是刚读过的')
  ok(homeState.trailProgress.includes('已读 1 / 4 站'), '首页路线卡显示「战国风云」进度 1 / 4 站')

  // 2b. 全部故事页：已读故事卡真正点亮「已读」标记
  await page.goto(`${BASE}/gushi/quanbu/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForFunction(() => document.readyState === 'complete' && !!window.DiuciGushiRead, null, { timeout: 30000 })
  const allState = await page.evaluate(() => {
    const card = document.querySelector('a[data-gs-slug="wan-bi-gui-zhao"]')
    return { read: card?.classList.contains('is-read') || false, markShown: card?.querySelector('[data-gs-read]')?.hidden === false }
  })
  ok(allState.read && allState.markShown, '全部故事页的已读故事卡点亮「已读」标记')
  await page.goto(`${BASE}/gushi/`, { waitUntil: 'networkidle', timeout: 30000 })

  // 3. 清空本机进度
  await page.click('#gsContinueClear')
  const cleared = await page.evaluate(k => ({ raw: localStorage.getItem(k), count: document.getElementById('gsContinueCount')?.textContent || '' }), KEY)
  ok(cleared.raw === null && cleared.count.includes('还没有已读记录'), '清空按钮清掉本机已读并复位文案')

  // 4. 路线页：读完第一站后，下一站按钮指向第二站，进度 1 / 4，已读站标记出现
  await page.evaluate(() => { localStorage.removeItem('ciju.gushi.read.v1') })
  await page.goto(`${BASE}/gushi/mao-sui-zi-jian/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.goto(`${BASE}/gushi/lu/trail-zhanguo-fengyun/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.waitForSelector('#gsNextStep', { timeout: 15000 })
  const trailState = await page.evaluate(() => ({
    text: document.getElementById('gsNextStep')?.textContent || '',
    href: document.getElementById('gsNextStep')?.getAttribute('href') || '',
    progress: document.getElementById('gsProgressText')?.textContent || '',
    firstRead: document.querySelector('.gs-trail-step[data-step="mao-sui-zi-jian"]')?.classList.contains('is-read') || false,
    readCount: document.querySelectorAll('.gs-trail-step.is-read').length
  }))
  ok(trailState.progress.includes('已读 1 / 4 站') && trailState.readCount === 1 && trailState.firstRead, '路线页只标记真正读过的那一站')
  ok(trailState.href.includes('/gushi/wan-bi-gui-zhao/') && trailState.text.includes('继续第 2 站'), '路线页下一站按钮指向第二站「完璧归赵」')
  await page.click('#gsProgressClear')
  const trailCleared = await page.evaluate(() => ({ raw: localStorage.getItem('ciju.gushi.read.v1'), text: document.getElementById('gsProgressText')?.textContent || '', readCount: document.querySelectorAll('.gs-trail-step.is-read').length }))
  ok(trailCleared.raw === null && trailCleared.text.includes('已读 0 / 4 站') && trailCleared.readCount === 0, '路线页清空按钮清掉进度并复位')

  // 4b. 离线学习包 2.0：路线页一键保存本路线 → 显示已缓存页面与占用 → 可清理
  const off0 = await page.locator('#gsOfflineState').textContent()
  ok((off0 || '').includes('还没有保存离线包'), '路线页初始显示尚未保存离线包')
  await page.click('#gsOfflineSave')
  await page.waitForFunction(() => /已保存|部分页面/.test(document.getElementById('gsOfflineState')?.textContent || ''), { timeout: 25000 })
  const off1 = await page.evaluate(async () => ({
    state: document.getElementById('gsOfflineState')?.textContent || '',
    caches: await caches.keys(),
    clearHidden: document.getElementById('gsOfflineClear')?.hidden
  }))
  ok(off1.state.includes('已保存 5 个页面') && off1.state.includes('KB'), '离线保存路线页与 4 篇故事并显示占用大小')
  ok(off1.caches.includes('ciju-offline-pack-v1') && off1.clearHidden === false, '离线包写入独立缓存并出现清理按钮')
  await page.click('#gsOfflineClear')
  await page.waitForFunction(() => /已清理/.test(document.getElementById('gsOfflineState')?.textContent || ''), { timeout: 10000 })
  const off2 = await page.evaluate(async () => ({ state: document.getElementById('gsOfflineState')?.textContent || '', caches: await caches.keys() }))
  ok(off2.state.includes('已清理') && !off2.caches.includes('ciju-offline-pack-v1'), '清理按钮删除离线包并复位状态')

  // 4c. 阅读标签：全部故事页支持按读法筛选，故事详情页展示读法建议
  await page.goto(`${BASE}/gushi/quanbu/`, { waitUntil: 'networkidle', timeout: 30000 })
  await page.selectOption('#gsMode', '低年级亲子共读')
  const modeState = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.gs-story-grid a[data-gs-slug]')].filter(a => !a.hidden)
    return { count: cards.length, wrong: cards.filter(a => a.getAttribute('data-mode') !== '低年级亲子共读').length, url: location.search }
  })
  ok(modeState.count > 0 && modeState.wrong === 0 && modeState.url.includes('mode='), '全部故事页按「低年级亲子共读」筛选只显示对应故事并写入 URL')
  await page.goto(`${BASE}/gushi/chen-tai-qiu-yu-you-qi-xing/`, { waitUntil: 'networkidle', timeout: 30000 })
  const modeMeta = await page.locator('.gs-mode-tag').first().textContent().catch(() => '')
  ok((modeMeta || '').includes('亲子共读') || (modeMeta || '').includes('自主阅读'), '故事详情页展示阅读建议标签')

  // 5. 三档视口无横向溢出、无脚本错误
  for (const width of [1180, 820, 390]) {
    const p = await context.newPage()
    const errs = []
    p.on('pageerror', e => errs.push(String(e)))
    await p.setViewportSize({ width, height: 900 })
    for (const url of ['/gushi/', '/gushi/wan-bi-gui-zhao/', '/gushi/lu/trail-yuyan-tixing/']) {
      await p.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
      ok(!overflow, `${width}px ${url} 无横向溢出`)
    }
    ok(errs.length === 0, `${width}px 故事馆页面无脚本错误`)
    await p.close()
  }
  ok(errors.length === 0, `无控制台/页面错误${errors.length ? '：' + errors.slice(0, 2).join('; ') : ''}`)
} finally {
  if (browser) await browser.close()
  if (child) child.kill()
}
console.log(`\n[gushi-ui] 通过 ${pass} 项，失败 ${fail} 项`)
if (fail) process.exit(1)