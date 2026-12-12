import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CONTENT_ROOT = path.resolve(ROOT, process.env.CONTENT_ROOT || '../chinese-language-k12')
const SUPPLEMENT_PATH = path.join(CONTENT_ROOT, 'data', 'ciju-supplement.json')

if (!fs.existsSync(SUPPLEMENT_PATH)) {
  throw new Error(`缺少内容仓辅助数据：${SUPPLEMENT_PATH}\n请先在 chinese-language-k12 运行 npm run build，或设置 CONTENT_ROOT。`)
}

const data = JSON.parse(fs.readFileSync(SUPPLEMENT_PATH, 'utf8'))
export const JQ = data.solarTerms
export const WORLD_HISTORY = data.worldHistory
export const GAZETTEER = data.gazetteer.places
export const BLOCK_PHRASES = data.gazetteer.blockPhrases
