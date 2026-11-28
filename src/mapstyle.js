// A minimal street map drawn in the colours of the active design.
// The map data and base style come from OpenFreeMap (free, no key, OpenStreetMap data). Every layer
// is then recoloured from the design tokens, points of interest and road shields are hidden,
// and what is left is land, water, streets and place names.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
let base = null
const loadBase = () => (base ||= fetch(STYLE_URL).then((r) => { if (!r.ok) throw new Error('style'); return r.json() }).catch((e) => { base = null; throw e }))

const rgb = (hex) => { const h = hex.trim().replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}` }

export function palette(el) {
  const cs = getComputedStyle(el)
  const v = (n) => cs.getPropertyValue(n).trim()
  const dark = cs.colorScheme === 'dark' || el.closest('[data-mode]')?.dataset.mode === 'dark'
  const land = v('--surface-2'), ink = v('--ink'), accent = v('--accent'), paper = v('--surface')
  return {
    land, land2: mix(ink, land, 0.03), green: mix(v('--c-other'), land, dark ? 0.1 : 0.08), water: mix(accent, land, dark ? 0.22 : 0.14),
    building: mix(ink, land, dark ? 0.07 : 0.05),
    road: dark ? mix(ink, land, 0.12) : paper, major: dark ? mix(ink, land, 0.22) : paper, motor: mix(accent, dark ? mix(ink, land, 0.22) : paper, dark ? 0.28 : 0.16),
    casing: mix(ink, land, dark ? 0.02 : 0.13), rail: mix(ink, land, 0.2), boundary: mix(ink, land, 0.35),
    label: mix(ink, land, 0.8), label2: mix(ink, land, 0.55), waterLabel: mix(accent, ink, 0.5),
  }
}

export async function themedStyle(el) {
  const style = structuredClone(await loadBase())
  const C = palette(el)
  for (const l of style.layers) {
    const sl = l['source-layer'] || '', id = l.id, key = `${id} ${JSON.stringify(l.filter || '')}`
    const p = (l.paint ||= {}), lay = (l.layout ||= {})
    if (l.type === 'background') p['background-color'] = C.land
    else if (l.type === 'fill') {
      delete p['fill-pattern']; delete p['fill-outline-color']
      p['fill-color'] = sl === 'water' ? C.water : sl === 'building' ? C.building : /wood|park|grass|forest|green|garden|cemetery|pitch/.test(key) ? C.green : C.land2
      if (sl === 'building') p['fill-outline-color'] = C.building
    } else if (l.type === 'line') {
      delete p['line-pattern']
      if (sl === 'waterway' || sl === 'water') p['line-color'] = C.water
      else if (sl === 'boundary') { p['line-color'] = C.boundary; p['line-opacity'] = 0.6 }
      else if (sl === 'transportation') {
        // the layer's own name says what kind of road it draws; its filter lists other classes too, so it is not consulted
        p['line-color'] = /rail|transit/.test(id) ? C.rail : /casing/.test(id) ? C.casing : /motorway|trunk/.test(id) ? C.motor : /primary|secondary|major/.test(id) ? C.major : C.road
      } else p['line-color'] = C.casing
    } else if (l.type === 'symbol') {
      if (sl === 'poi' || sl === 'aerodrome_label' || /shield|poi|oneway|airport|housenumber/.test(id)) { lay.visibility = 'none'; continue }
      p['text-color'] = sl === 'place' ? C.label : sl === 'water_name' || sl === 'waterway' ? C.waterLabel : C.label2
      p['text-halo-color'] = C.land; p['text-halo-width'] = 1.2; p['text-halo-blur'] = 0
      p['icon-opacity'] = 0
    } else if (l.type === 'fill-extrusion') lay.visibility = 'none'
  }
  return style
}
