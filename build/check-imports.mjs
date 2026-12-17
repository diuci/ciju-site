// 前端 ES 模块导入校验（架构复查）：任何 `import { x } from './y.js'` 必须能在 y.js 的
// 导出集合（含 `export ... from` 传递 re-export）里找到 x；默认导入要求 y 有 `export default`。
// 纯静态解析，不进浏览器——能在 CI 阶段抓出「错把 datacache 的导出从 worker-client 引入」
// 这类会让整个入口模块静默崩掉、进而所有交互失灵的回归。
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve('assets/js');
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.js'));
const CORE_DIR = path.resolve('assets/core');
const CORE_DIST = path.resolve('vendor/diuci-core/runtime');
const coreFileSet = new Set();
for (const dir of [CORE_DIR, CORE_DIST]) {
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.mjs')) coreFileSet.add(f);
}
const coreFiles = [...coreFileSet];
const coreDirOf = f => (fs.existsSync(path.join(CORE_DIR, f)) ? CORE_DIR : CORE_DIST);;

// 1) 收集每文件的导出（直接 + re-export 描述）。core 运行模块由构建同步，未构建时直读 core dist 校验。
const raw = {};
for (const f of files) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim(); if (!t) continue;
      const as = t.split(/\s+as\s+/); names.add((as[1] || as[0]).trim());
    }
  }
  if (/export\s+default/.test(src)) names.add('default');
  const re = [];
  for (const m of src.matchAll(/export\s+(?:\*|(?:\{([^}]*)\}))\s+from\s+['"]([^'"]+)['"]/g)) {
    re.push({ names: m[1] ? m[1] : '*', target: m[2] });
  }
  raw[f] = { names, re };
}
for (const f of coreFiles) {
  const src = fs.readFileSync(path.join(coreDirOf(f), f), 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) {
    const t = part.trim(); if (t) { const as = t.split(/\s+as\s+/); names.add((as[1] || as[0]).trim()); }
  }
  raw[f] = { names, re: [] };
}
if (!raw['navigation.mjs']) {
  const f = 'navigation.mjs', src = fs.readFileSync(path.join(CORE_DIST, f), 'utf8');
  raw[f] = { names: new Set([...src.matchAll(/export\s+function\s+([A-Za-z0-9_$]+)/g)].map(m => m[1])), re: [] };
}
if (!raw['theme.mjs']) {
  const f = 'theme.mjs', src = fs.readFileSync(path.join(CORE_DIST, f), 'utf8');
  raw[f] = { names: new Set([...src.matchAll(/export\s+(?:function|const)\s+([A-Za-z0-9_$]+)/g)].map(m => m[1])), re: [] };
}

// 2) 传递解析导出集合（处理 export * / export {..} from）
const resolved = {};
function resolve(file, seen = new Set()) {
  if (resolved[file]) return resolved[file];
  if (seen.has(file)) return new Set();
  seen.add(file);
  const { names, re } = raw[file];
  const out = new Set(names);
  for (const r of re) {
    if (!r.target.startsWith('.')) continue;
    const tf = path.basename(r.target);
    if (!raw[tf]) continue;
    const tset = resolve(tf, seen);
    if (r.names === '*') { for (const n of tset) out.add(n); }
    else for (const part of r.names.split(',')) {
      const t = part.trim(); if (!t) continue;
      const as = t.split(/\s+as\s+/); const orig = (as[0] || '').trim();
      if (tset.has(orig)) out.add((as[1] || as[0]).trim());
    }
  }
  resolved[file] = out;
  return out;
}
for (const f of [...files, ...coreFiles, 'navigation.mjs', 'theme.mjs']) resolve(f);

// 3) 校验每个文件的 import
let errors = 0;
const warn = (msg) => { console.error('✗ ' + msg); errors++; };
for (const f of files) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  for (const m of src.matchAll(/import\s+(?:([A-Za-z0-9_$]+)\s*,?\s*)?(?:\*\s+as\s+([A-Za-z0-9_$]+)\s*)?(?:\{([^}]*)\})?\s+from\s+['"]([^'"]+)['"]/g)) {
    const def = m[1], ns = m[2], named = m[3], target = m[4];
    if (!target.startsWith('.')) continue;
    const tf = path.basename(target);
    if (!resolved[tf]) { warn(`${f}: 找不到模块 ${target}`); continue; }
    const exp = resolved[tf];
    if (named) for (const part of named.split(',')) {
      const t = part.trim(); if (!t) continue;
      const name = t.split(/\s+as\s+/)[0].trim();
      const local = (t.split(/\s+as\s+/)[1] || name).trim();
      if (!exp.has(name) && name !== 'default') { warn(`${f}: 从 ${target} 导入了不存在的导出 "${name}"`); continue; }
      // 未使用检测：local 名在 import 行之后不再出现 → 死导入
      const rest = src.slice(m.index + m[0].length);
      if (!new RegExp('\\b' + local + '\\b').test(rest)) warn(`${f}: 导入了未使用的 "${local}"（来自 ${target}）`);
    }
    if (ns) {
      const rest = src.slice(m.index + m[0].length);
      if (!new RegExp('\\b' + ns + '\\b').test(rest)) warn(`${f}: 导入了未使用的命名空间 "${ns}"`);
    }
    if (def && !exp.has('default')) { warn(`${f}: 从 ${target} 默认导入，但 ${target} 未 export default`); }
    else if (def) {
      const rest = src.slice(m.index + m[0].length);
      if (!new RegExp('\\b' + def + '\\b').test(rest)) warn(`${f}: 导入了未使用的默认 "${def}"（来自 ${target}）`);
    }
  }
}

if (errors) { console.error(`\n前端导入校验失败：${errors} 处`); process.exit(1); }
console.log(`✓ 前端模块导入校验通过（${files.length} 个站内文件 + ${coreFiles.length || 2} 个 core 文件，无悬空导入）`);
