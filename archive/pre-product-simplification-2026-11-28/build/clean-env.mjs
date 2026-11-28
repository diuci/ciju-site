// build/clean-env.mjs — CI 前环境净化（根治「残留进程堆积导致后续测试卡死」）
// 杀三类残留：①headless chrome（历史 CI 强杀/失败漏掉的孤儿）②残留 serve.mjs（除 4321 预览）③残留 UI 测试进程。
// 全部用异步 spawn + 5s 兜底，绝不 execSync（Windows 上同步 taskkill 会阻塞事件循环）。
const { spawn } = await import('node:child_process');

const run = (cmd, args) => new Promise(res => {
  let done = false;
  const finish = () => { if (!done) { done = true; res(); } };
  try {
    const c = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
    c.on('exit', finish); c.on('error', finish);
    setTimeout(finish, 5000);   // 兜底：命令本身卡住也不阻塞 CI
  } catch { finish(); }
});

const KILL_HEADLESS = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match 'headless' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
const KILL_SERVE = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'serve\\.mjs' -and $_.CommandLine -notmatch '4321' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
const KILL_TESTS = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match '(works-ui|works-e2e|games-ui|games-audit)\\.test\\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;

await run('powershell', ['-NoProfile', '-Command', KILL_HEADLESS]);
await run('powershell', ['-NoProfile', '-Command', KILL_SERVE]);
await run('powershell', ['-NoProfile', '-Command', KILL_TESTS]);
await new Promise(r => setTimeout(r, 600));  // 等 TerminateProcess 生效
console.log('[clean-env] 残留 headless chrome / serve / 测试进程已清理');
