import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { slugify, authorSlugTable, charLen } from './util.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CONTENT_ROOT = path.resolve(ROOT, process.env.CONTENT_ROOT || '../chinese-language-k12')
const CONTENT_JSON = path.join(CONTENT_ROOT, 'data', 'ciju-public.json')

const CLASSIC_DYN = ['先秦','春秋','战国','秦','汉','西汉','东汉','新','三国','魏','蜀','吴','晋','西晋','东晋','南北朝','南朝','北朝','北魏','后秦','前秦','十六国','南齐','北齐','梁','陈','隋','唐','初唐','盛唐','中唐','晚唐','五代','五代十国','宋','北宋','南宋','辽','金','西夏','元','明','清','汉乐府','乐府','近代','魏晋','周','西周','东周','南朝梁','南朝宋','唐宋','北周']

function originOf(p) {
  if (p.o) return 'world'
  if (CLASSIC_DYN.includes(p.d)) return 'classic'
  if (/现代|当代/.test(p.d)) return 'modern'
  if (!p.d) return 'modern'
  return 'world'
}

export const FOLK_TYPES = new Set([
  '诗经', '儒家经典', '佛经', '道经', '兵书', '医典', '蒙学', '贤文', '古籍杂纂',
  '古诗十九首', '乐府民歌', '无名氏古诗', '农谚', '民谚', '谚语', '外国谚语',
  '节令时序语', '楹联', '小说戏曲', '祝颂贺语', '题赠书信语', '网络流行语', '歌词',
  '现代格言', '现代无名短句'
])
export const FOLK_FALLBACK = '现代无名短句'

export function eraOf(p) {
  const d = (p.d || '').trim()
  if (/近代|现代|当代/.test(d)) return '近现代'
  if (p.origin === 'world') return '外国'
  if (/先秦|春秋|战国|周|西周|东周/.test(d)) return '先秦'
  if (/秦|汉|西汉|东汉|三国|魏|蜀|吴|晋|西晋|东晋|南北朝|南朝|北朝|北魏|南齐|北齐|梁|陈|魏晋|南朝梁|南朝宋|十六国|前秦|后秦|北周/.test(d)) return '汉魏六朝'
  if (/隋|唐|初唐|盛唐|中唐|晚唐|五代|五代十国/.test(d)) return '隋唐'
  if (/宋|北宋|南宋|辽|金|西夏/.test(d)) return '两宋'
  if (/元|明|清/.test(d)) return '元明清'
  if (!d) return '未知'
  return '其他'
}

function buildIndices(pieces, scenes, moods, places) {
  const bySceneMap = Object.fromEntries(scenes.map(s => [s.id, []]))
  for (const p of pieces) for (const id of p.s) bySceneMap[id]?.push(p)
  for (const list of Object.values(bySceneMap)) list.sort((a, b) => a.len - b.len)

  const byMoodMap = Object.fromEntries(moods.map(m => [m.id, []]))
  for (const p of pieces) for (const id of p.m) byMoodMap[id]?.push(p)

  const byPlaceMap = Object.fromEntries(places.map(pl => [pl.id, []]))
  for (const p of pieces) for (const id of p.pl) byPlaceMap[id]?.push(p)
  for (const list of Object.values(byPlaceMap)) list.sort((a, b) => a.len - b.len)
  return { bySceneMap, byMoodMap, byPlaceMap }
}

export async function loadAll() {
  if (!fs.existsSync(CONTENT_JSON)) {
    throw new Error(`缺少文本内容仓产物：${CONTENT_JSON}\n请先在 chinese-language-k12 运行 npm run build，或设置 CONTENT_ROOT。`)
  }
  const data = JSON.parse(fs.readFileSync(CONTENT_JSON, 'utf8'))
  const warnings = []
  const groups = (data.groups || []).map(g => ({ id: g.id, name: g.name, tag: g.tag || '' }))
  const scenes = (data.scenes || []).map(s => ({ id: s.id, g: s.group, name: s.name, desc: s.description || '', kw: s.keywords || [] }))
  const moods = (data.moods || []).map(m => ({ id: m.id, name: m.name, desc: m.description || '', aliases: m.aliases || [] }))
  const places = (data.places || []).map(p => ({ id: p.id, name: p.name, desc: p.description || '' }))
  const sceneMap = Object.fromEntries(scenes.map(s => [s.id, s]))
  const moodMap = Object.fromEntries(moods.map(m => [m.id, m]))
  const placeMap = Object.fromEntries(places.map(p => [p.id, p]))
  const groupMap = Object.fromEntries(groups.map(g => [g.id, g]))
  const scenesByGroup = groups.map(g => ({ ...g, scenes: scenes.filter(s => s.g === g.id) }))
  const authorInfo = new Map((data.authorProfiles || []).map(a => [a.name, {
    dyn: a.dynasty || '', years: a.years || '', zi: a.courtesy_name || '',
    home: a.home || '', desc: a.description || '', aliases: a.aliases || ''
  }]))

  // 出处延伸：只挂标题、作者都能与仓内诗文精确对上的原篇（不泛推荐）
  const poemMap = new Map()
  const poemsFile = path.join(CONTENT_ROOT, 'data', 'poems.json')
  if (fs.existsSync(poemsFile)) {
    for (const p of JSON.parse(fs.readFileSync(poemsFile, 'utf8')).poems || []) {
      if (!p.title || !p.author || !p._path) continue
      const k = p.author + '|' + p.title
      poemMap.set(k, poemMap.has(k) ? null : p)
    }
  }
  let poemLinked = 0

  const pieces = (data.pieces || [])
    .slice()
    .sort((a, b) => (a.source?.row || 0) - (b.source?.row || 0))
    .map(p => {
      const author = p.author || '佚名'
      const poem = poemMap.get(author + '|' + String(p.work || '').trim()) || null
      if (poem) poemLinked++
      return {
        id: p.id,
        t: p.text,
        a: author,
        authorSlug: slugify(author, authorSlugTable),
        w: p.work || '',
        d: p.era || '',
        s: p.scenes || [],
        m: p.moods || [],
        pl: p.places || [],
        n: p.note || '',
        warn: p.avoid || '',
        poem: poem ? { title: poem.title, author: poem.author, url: 'https://k12.diuci.com/' + encodeURI(String(poem._path).replace(/\.md$/, '')) } : null,
        o: p.original || '',
        x: p.translation || '',
        origin: originOf({ o: p.original, d: p.era }),
        rec: p.recommendationEligible !== false,
        len: charLen(p.text),
        l: charLen(p.text),
        sceneRefs: (p.scenes || []).map(id => sceneMap[id]).filter(Boolean)
      }
    })
  // 出处延伸是正常能力，不计入数据告警（warnings 只留给场景覆盖等问题）

  const authorMap = new Map()
  for (const p of pieces) {
    const folk = FOLK_TYPES.has(p.a)
    if (!authorMap.has(p.authorSlug)) authorMap.set(p.authorSlug, {
      slug: p.authorSlug, name: p.a, d: folk ? '' : (p.d || ''),
      pieces: [], folk, era: folk ? '' : eraOf(p)
    })
    authorMap.get(p.authorSlug).pieces.push(p)
  }
  const authors = [...authorMap.values()].sort((a, b) => b.pieces.length - a.pieces.length)
  const { bySceneMap, byMoodMap, byPlaceMap } = buildIndices(pieces, scenes, moods, places)
  const empties = scenes.filter(s => !bySceneMap[s.id].length).map(s => s.id)
  if (empties.length) warnings.push(`空场景（无任何词句）：${empties.join(', ')}`)
  const thin = scenes.filter(s => bySceneMap[s.id].length > 0 && bySceneMap[s.id].length < 8).map(s => `${s.id}(${bySceneMap[s.id].length})`)
  if (thin.length) warnings.push(`偏少场景（<8 句）：${thin.join(', ')}`)

  return {
    pieces, scenes, groups, moods, places, authors, authorInfo,
    sceneMap, groupMap, moodMap, placeMap, scenesByGroup,
    bySceneMap, byMoodMap, byPlaceMap, warnings, poemLinked, mergedDups: 0, ROOT,
    contentVersion: data.contentVersion, sourceFingerprint: data.sourceFingerprint
  }
}
