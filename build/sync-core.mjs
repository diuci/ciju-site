// 构建时从锁定的 vendor/diuci-core 同步统一外壳到 www/assets/core。
// 只发布运行所需文件；不把 Vue 组件或开发源码带入产物。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.join(ROOT, 'vendor', 'diuci-core');
const FILES = [
  'styles/tokens.css',
  'styles/chrome.css',
  'styles/ui.css',
  'runtime/navigation.mjs',
  'runtime/theme.mjs',
  'runtime/progress.mjs',
];

export function syncCore(outDir) {
  for (const rel of FILES) {
    const src = path.join(CORE, rel);
    if (!fs.existsSync(src)) throw new Error(`缺少 vendor/diuci-core/${rel}；请先运行 npm run sync:core`);
    const dest = path.join(outDir, 'assets', 'core', path.basename(rel));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  const license = path.join(CORE, 'LICENSE');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(outDir, 'assets', 'core', 'LICENSE'));
  return FILES.map(rel => 'assets/core/' + path.basename(rel));
}
