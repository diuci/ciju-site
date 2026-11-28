// build/run-ui.mjs — UI 测试包装器（根治 Node22/Windows 下 process.exit 静默失效）
// 原理：测试断言全过后同步写「通过标记文件」，包装器按标记判定退出码——
//   测试正常退出(0)          → 标记在 → exit 0
//   测试断言失败(exit 1)     → 标记不在 → exit 1
//   测试 process.exit 失效    → 2s 杀手强杀(1) → 标记已在 → exit 0 ✅ 不再误判失败
//   测试崩溃/超时            → 标记不在 → exit 1（由 CI 重试兜底）
// 用法：node build/run-ui.mjs build/product-ui.test.mjs [timeout秒=150]
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const test = process.argv[2];
const timeoutSec = Number(process.argv[3] || 150);
const marker = path.join(os.tmpdir(), 'ciju-pass-' + process.pid);

const child = spawn(process.execPath, [test], {
  stdio: 'inherit',
  env: { ...process.env, CIJU_PASS: marker },
  windowsHide: true,
});

let timedOut = false;
const killer = setTimeout(() => {
  timedOut = true;
  try { spawn('cmd', ['/c', 'taskkill /F /T /PID ' + child.pid], { stdio: 'ignore', windowsHide: true }); } catch {}
}, timeoutSec * 1000);

child.on('exit', () => {
  clearTimeout(killer);
  const pass = !timedOut && fs.existsSync(marker);
  try { fs.rmSync(marker, { force: true }); } catch {}
  process.exit(pass ? 0 : 1);
});
child.on('error', () => {
  clearTimeout(killer);
  try { fs.rmSync(marker, { force: true }); } catch {}
  process.exit(1);
});
