import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SERVER_OUT = path.join(ROOT, '.build', 'server')
const CLIENT_OUT = path.join(ROOT, '.build', 'client')

export async function buildVueShell() {
  await build({
    root: ROOT,
    configFile: false,
    plugins: [vue()],
    build: {
      ssr: path.join(ROOT, 'src', 'entry-server.ts'),
      outDir: SERVER_OUT,
      emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: 'entry-server.js' } }
    }
  })
  await build({
    root: ROOT,
    configFile: false,
    plugins: [vue()],
    build: {
      outDir: CLIENT_OUT,
      emptyOutDir: true,
      rollupOptions: { input: path.join(ROOT, 'src', 'entry-client.ts'), output: { entryFileNames: 'main.js', assetFileNames: '[name][extname]' } }
    }
  })
  const entry = pathToFileURL(path.join(SERVER_OUT, 'entry-server.js')).href + `?t=${Date.now()}`
  return import(entry)
}

export function clientAssets() {
  if (!fs.existsSync(CLIENT_OUT)) return []
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
  return walk(CLIENT_OUT)
}
