import { GAZETTEER, BLOCK_PHRASES } from './content.mjs'

export { GAZETTEER, BLOCK_PHRASES }

export const ALIAS_TABLE = (() => {
  const rows = []
  for (const place of GAZETTEER) {
    for (const alias of place.alias) {
      if (alias && alias.length >= 2) rows.push({ a: alias, id: place.id })
    }
  }
  return rows.sort((a, b) => b.a.length - a.a.length)
})()

export function geoClientJSON() {
  return GAZETTEER.map(place => ({
    i: place.id,
    n: place.name,
    c: place.city,
    y: +place.lat.toFixed(4),
    x: +place.lng.toFixed(4),
    r: place.region
  }))
}
