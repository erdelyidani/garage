import { suggestedPlan } from './serviceplans.js'
// Demo data and all calculations. When Supabase is connected, only `loadCars` changes:
// the calculation functions below work on plain entry arrays wherever they come from.

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate())
export const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
export const isoDay = (d) => `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`
export const parseDay = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))

export const newId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)))

export const CATS = ['fuel', 'maint', 'fixed', 'other']
export const KIND_CAT = {
  oil: 'maint', tyres: 'maint', brakes: 'maint', battery: 'maint', inspection: 'maint', repair: 'maint',
  insurance: 'fixed', tax: 'fixed', vignette: 'fixed', parking: 'other', wash: 'other', misc: 'other',
}

// Approximate positions for the demo stations, so the map has something to show.
const STATION_LOC = {
  'MOL Budaörs': [47.4621, 18.953], 'OMV Hungária krt.': [47.4925, 19.106], 'Shell M7': [47.233, 18.654],
  'MOL Balatonlelle': [46.783, 17.676], 'Orlen Érd': [47.378, 18.913], 'Shell Bartók Béla út': [47.477, 19.045],
}

const CAR_DEFS = [
  {
    id: 'c220', name: 'C220 CDI', make: 'Mercedes-Benz', year: 2006, plate: 'ABC-123', fuelType: 'diesel', tank: 62,
    startOdo: 236400, daily: 45, base: 6.75, priceBase: 606, seed: 220, inspectionDue: [2027, 8, 14],
    stations: ['MOL Budaörs', 'OMV Hungária krt.', 'Shell M7', 'MOL Balatonlelle', 'Orlen Érd'],
    costs: [
      ['oil', [2025, 2, 14], 46800, 'Olaj + szűrők'], ['inspection', [2025, 8, 9], 38900, ''],
      ['tyres', [2025, 10, 18], 132000, 'Téli gumi, 4 db'], ['battery', [2026, 0, 21], 41900, ''],
      ['oil', [2026, 2, 12], 49500, 'Olaj + szűrők'], ['brakes', [2026, 5, 24], 86400, 'Első betétek és tárcsák'],
      ['insurance', [2025, 1, 1], 49800, ''], ['insurance', [2026, 1, 1], 53200, ''],
      ['tax', [2025, 2, 17], 27600, ''], ['tax', [2026, 2, 16], 27600, ''],
      ['vignette', [2025, 0, 6], 57260, ''], ['vignette', [2026, 0, 5], 59210, ''],
    ],
  },
  {
    id: 'swift', name: 'Swift', make: 'Suzuki', year: 2019, plate: 'XYZ-789', fuelType: 'petrol', tank: 37,
    startOdo: 61200, daily: 24, base: 5.35, priceBase: 598, seed: 77, inspectionDue: [2027, 3, 22],
    stations: ['MOL Budaörs', 'Shell Bartók Béla út', 'OMV Hungária krt.'],
    costs: [
      ['oil', [2025, 4, 8], 32400, ''], ['inspection', [2025, 3, 22], 36500, ''],
      ['tyres', [2025, 10, 4], 78000, 'Téli gumi, 4 db'], ['oil', [2026, 4, 12], 34900, ''],
      ['insurance', [2025, 5, 1], 38400, ''], ['insurance', [2026, 5, 1], 40100, ''],
      ['tax', [2025, 2, 17], 15800, ''], ['tax', [2026, 2, 16], 15800, ''],
      ['vignette', [2026, 6, 2], 6620, '10 napos'],
    ],
  },
]

function genCar(def, now) {
  const r = rng(def.seed)
  const fuel = []
  let d = new Date(2024, 11, 3 + Math.floor(r() * 4))
  let odo = def.startOdo
  let carry = 0
  let first = true
  let n = 0
  while (d <= now) {
    const t = (d - new Date(2024, 11, 1)) / 864e5
    const price = def.priceBase + 16 * Math.sin(t / 95) - 9 * Math.cos(t / 210) + (r() - 0.5) * 14
    let litres
    let full = true
    if (first) {
      litres = def.tank * (0.62 + r() * 0.2)
    } else {
      const gap = fuel.gapDays
      const dist = Math.round(gap * def.daily * (0.78 + r() * 0.44))
      odo += dist
      const season = Math.cos((d.getMonth() / 12) * Math.PI * 2) * 0.42
      const cons = def.base + season + (r() - 0.5) * 0.7
      const need = (dist * cons) / 100 + carry
      full = r() > 0.1
      litres = full ? need : need * (0.4 + r() * 0.2)
      carry = need - litres
    }
    litres = Math.round(litres * 100) / 100
    const station = def.stations[Math.floor(r() * def.stations.length)]
    const [lat, lng] = STATION_LOC[station]
    fuel.push({
      id: `${def.id}-f${n++}`, type: 'fuel', kind: 'fuel', cat: 'fuel', date: d, odo, litres, full,
      amount: Math.round(litres * price), station, loc: { lat, lng, src: 'demo' },
    })
    first = false
    fuel.gapDays = 10 + Math.floor(r() * 8)
    d = addDays(d, fuel.gapDays)
  }
  const odoAt = (date) => {
    let o = def.startOdo
    for (const f of fuel) { if (f.date <= date) o = f.odo; else break }
    return o
  }
  const costs = []
  for (const [kind, [y, m, day], amount, note] of def.costs) {
    const date = new Date(y, m, day)
    if (date > now) continue
    costs.push({ id: `${def.id}-${kind}-${isoDay(date)}`, type: KIND_CAT[kind] === 'maint' ? 'service' : 'cost', kind, cat: KIND_CAT[kind], date, amount, note, odo: odoAt(date) })
  }
  for (let m = new Date(2024, 11, 1); m <= now; m = addMonths(m, 1)) {
    const k = 1 + Math.floor(r() * 3)
    for (let i = 0; i < k; i++) {
      const date = new Date(m.getFullYear(), m.getMonth(), 2 + Math.floor(r() * 26))
      if (date > now) continue
      costs.push({ id: `${def.id}-parking-${isoDay(date)}-${i}`, type: 'cost', kind: 'parking', cat: 'other', date, amount: 600 + Math.round(r() * 9) * 200, note: '', odo: odoAt(date) })
    }
    if (r() > 0.55) {
      const date = new Date(m.getFullYear(), m.getMonth(), 5 + Math.floor(r() * 20))
      if (date <= now) costs.push({ id: `${def.id}-wash-${isoDay(date)}`, type: 'cost', kind: 'wash', cat: 'other', date, amount: 3990, note: '', odo: odoAt(date) })
    }
  }
  const { costs: _c, stations: _s, ...meta } = def
  return { ...meta, entries: [...fuel, ...costs] }
}

export function loadCars(now) { return CAR_DEFS.map((d) => genCar(d, now)) }

export function mergeEntries(car, added) {
  const extra = (added || []).map((e) => ({ ...e, date: parseDay(e.date), type: e.type || 'fuel', kind: e.kind || 'fuel', cat: e.cat || 'fuel', mine: true }))
  return [...car.entries, ...extra].sort((a, b) => a.date - b.date || (a.odo || 0) - (b.odo || 0))
}

// Fill-ups with price per litre, distance since the previous one, and full-to-full consumption.
// The reading that stands now is the newest dated one. The figure given when the car was added only
// counts until a reading has been logged, so a wrong starting figure cannot outvote the log.
export function currentOdo(car, entries) {
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].odo > 0) return entries[i].odo
  return car.startOdo || 0
}

// A full-to-full figure far from what this car usually does is a logging slip (a wrong or estimated
// odometer reading, a fill-up that was never logged), not a consumption. It is left out of every average
// and marked on the entry. "Usual" is the figure the owner gives, or else the middle of the log's own values.
export function consBand(typical) {
  return typical > 0 ? [Math.max(2, typical * 0.6), Math.min(30, typical * 1.7)] : [2, 30]
}
function rawCons(entries) {
  const out = []
  let lastFull = null, acc = 0
  for (const e of entries) {
    if (e.type !== 'fuel') continue
    if (!(e.litres > 0) || !(e.odo > 0)) { lastFull = null; acc = 0; continue }
    if (e.full) { if (lastFull != null && e.odo > lastFull) out.push(((acc + e.litres) / (e.odo - lastFull)) * 100); lastFull = e.odo; acc = 0 } else acc += e.litres
  }
  return out
}
export function typicalCons(entries) {
  if (entries.typ > 0) return entries.typ
  const v = rawCons(entries).filter((c) => c >= 2 && c <= 30).sort((a, b) => a - b)
  return v.length >= 4 ? v[Math.floor(v.length / 2)] : null
}

// The log is walked many times for one screen (every chart, every comparison period). The result for a
// given list of entries never changes, so it is kept for as long as that list is in use.
const seriesCache = new WeakMap()
export function fuelSeries(entries) {
  const hit = seriesCache.get(entries)
  if (hit && hit.typ === (entries.typ || 0)) return hit.out
  const out = computeSeries(entries)
  seriesCache.set(entries, { typ: entries.typ || 0, out })
  return out
}
function computeSeries(entries) {
  const out = []
  const [lo, hi] = consBand(typicalCons(entries))
  const plausible = (c) => c >= lo && c <= hi
  let prev = null, lastFullOdo = null, acc = 0, est = false
  for (const e of entries) {
    if (e.type !== 'fuel') continue
    // Older records may hold only the amount paid. They count as spending, but not towards price or consumption.
    const hasL = e.litres > 0, hasO = e.odo > 0
    const row = { ...e, ppl: hasL && !e.litresEst ? e.amount / e.litres : null, dist: prev && hasO && e.odo > prev.odo ? e.odo - prev.odo : null, cons: null }
    if (!hasL || !hasO) { lastFullOdo = null; acc = 0; est = false; out.push(row); continue }
    if (e.litresEst) est = true
    if (e.full) {
      if (lastFullOdo != null && e.odo > lastFullOdo) {
        const c = ((acc + e.litres) / (e.odo - lastFullOdo)) * 100
        if (plausible(c)) { row.cons = c; row.consEst = est; row.consL = acc + e.litres; row.consKm = e.odo - lastFullOdo } else { row.consOdd = c; row.oddFrom = lastFullOdo; row.oddL = acc + e.litres }
      } else if (lastFullOdo != null) row.consOdd = Infinity
      lastFullOdo = e.odo; acc = 0; est = false
    } else acc += e.litres
    out.push(row); prev = e
  }
  return out
}

export function monthsBetween(from, to) {
  const out = []
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = addMonths(d, 1)) out.push(monthKey(d))
  return out
}

export function rangeMonths(range, entries, now) {
  const first = entries.length ? entries[0].date : now
  if (range === 'all') return monthsBetween(first, now)
  if (range === 'ytd') return monthsBetween(new Date(now.getFullYear(), 0, 1), now)
  const n = range === '6m' ? 6 : 12
  const start = new Date(now.getFullYear(), now.getMonth() - (n - 1), 1)
  return monthsBetween(start > first ? start : new Date(first.getFullYear(), first.getMonth(), 1), now)
}

const aggCache = new WeakMap()
export function aggregate(entries, months) {
  const key = `${months[0]}|${months[months.length - 1]}|${months.length}|${entries.typ || 0}`
  let per = aggCache.get(entries)
  if (!per) aggCache.set(entries, (per = new Map()))
  if (!per.has(key)) { if (per.size > 60) per.clear(); per.set(key, computeAggregate(entries, months)) }
  return per.get(key)
}
function computeAggregate(entries, months) {
  const idx = new Map(months.map((k, i) => [k, i]))
  const fs = fuelSeries(entries)
  const rows = months.map((k) => ({ key: k, fuel: 0, maint: 0, fixed: 0, other: 0, dist: 0, litres: 0, fills: [] }))
  for (const e of entries) {
    const i = idx.get(monthKey(e.date))
    if (i == null) continue
    rows[i][e.cat] += e.amount
  }
  for (const f of fs) {
    const i = idx.get(monthKey(f.date))
    if (i == null) continue
    rows[i].fills.push(f)
    rows[i].litres += f.litres || 0
    if (f.dist) rows[i].dist += f.dist
  }
  const sum = (fn) => rows.reduce((a, r) => a + fn(r), 0)
  const fills = rows.flatMap((r) => r.fills)
  const measured = fills.filter((f) => f.cons != null)
  // Average consumption is litres over distance across measured intervals, not a mean of ratios.
  let litresM = 0, distM = 0
  for (const f of measured) { litresM += f.consL; distM += f.consKm }
  const totals = { fuel: sum((r) => r.fuel), maint: sum((r) => r.maint), fixed: sum((r) => r.fixed), other: sum((r) => r.other) }
  return {
    rows, fills, measured, totals,
    dist: sum((r) => r.dist),
    avgCons: distM ? (litresM / distM) * 100 : null,
    best: measured.length ? Math.min(...measured.map((f) => f.cons)) : null,
    worst: measured.length ? Math.max(...measured.map((f) => f.cons)) : null,
  }
}

export function forecast(entries, now) {
  const y = now.getFullYear()
  const months = Array.from({ length: 12 }, (_, m) => `${y}-${String(m + 1).padStart(2, '0')}`)
  const lastMonths = months.map((k) => `${y - 1}${k.slice(4)}`)
  const tot = (r) => r.fuel + r.maint + r.fixed + r.other
  const cur = aggregate(entries, months).rows.map(tot)
  const last = aggregate(entries, lastMonths).rows.map(tot)
  const prev12 = monthsBetween(new Date(y, now.getMonth() - 12, 1), new Date(y, now.getMonth() - 1, 1))
  const avg = aggregate(entries, prev12).rows.map(tot).reduce((a, b) => a + b, 0) / 12
  const m = now.getMonth()
  const actual = [], projected = [], lastCum = []
  let c = 0, l = 0
  for (let i = 0; i < 12; i++) {
    l += last[i]; lastCum.push(l)
    if (i < m) { c += cur[i]; actual.push(c); projected.push(null) }
    else if (i === m) { actual.push(c + cur[i]); projected.push(c + cur[i]); c += Math.max(cur[i], avg) }
    else { actual.push(null); c += avg; projected.push(c) }
  }
  return { months, actual, projected, lastCum, yearEnd: c, soFar: actual[m], hasLast: l > 0, year: y }
}

// A maintenance plan: jobs that come round by distance, by time, or both. The intervals are common
// starting values, not a factory schedule for one exact model, and each can be changed or switched off.
// `match` finds the job in the notes of the log, in English or Hungarian.
export const PLAN = [
  { id: 'oil', match: /olajcsere|motorolaj|oil change|engine oil/i, kind: 'oil' },
  { id: 'gearoil', match: /váltó ?olaj|gear(box)? ?oil|transmission (oil|fluid)|\batf\b/i },
  { id: 'diffoil', match: /differenciál|diffi? ?olaj|hátsó ?híd|differential|rear axle/i },
  { id: 'brakefluid', match: /fékfolyadék|brake ?fluid/i },
  { id: 'airfilter', match: /levegőszűrő|légszűrő|air ?filter/i },
  { id: 'fuelfilter', match: /üzemanyagszűrő|gázolajszűrő|fuel ?filter/i },
  { id: 'cabinfilter', match: /pollenszűrő|utastér ?szűrő|cabin ?filter|pollen ?filter/i },
  { id: 'coolant', match: /hűtőfolyadék|fagyálló|coolant|antifreeze/i },
]
export function servicePlan(car, entries, now, over = {}, gearbox) {
  const odo = currentOdo(car, entries)
  const sug = suggestedPlan(car, gearbox).items
  // A job logged without a reading gets one from the readings around its date: in between by proportion,
  // before the first or after the last one by the log's overall pace.
  const known = entries.filter((e) => e.odo > 0)
  const odoAt = (date) => {
    if (!known.length) return null
    const a = [...known].reverse().find((e) => e.date <= date), b = known.find((e) => e.date > date)
    if (a && b) return Math.round(a.odo + ((b.odo - a.odo) * (date - a.date)) / (b.date - a.date))
    const first = known[0], last = known[known.length - 1]
    const pace = last.date > first.date ? (last.odo - first.odo) / (last.date - first.date) : 0
    if (a) return a.odo
    return pace > 0 ? Math.max(0, Math.round(b.odo - pace * (b.date - date))) : null
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return PLAN.map((p) => {
    const o = over[p.id] || {}, d = sug[p.id] || {}
    let km = o.km !== undefined ? o.km : d.km, months = o.months !== undefined ? o.months : d.months
    // An automatic gearbox always has an interval: an emptied field falls back to the suggestion.
    const must = p.id === 'gearoil' && gearbox === 'auto'
    if (must && !km && !months) { km = d.km; months = d.months }
    const hit = [...entries].reverse().find((e) => e.type === 'service' && ((p.kind && e.kind === p.kind) || p.match.test(`${e.note || ''} ${e.workshop || ''}`)))
    const manual = o.done ? { date: parseDay(o.done.date), odo: o.done.odo } : null
    const last = manual && (!hit || manual.date > hit.date) ? manual : hit ? { date: hit.date, odo: hit.odo > 0 ? hit.odo : odoAt(hit.date), entry: hit } : null
    const item = { id: `plan-${p.id}`, plan: p.id, km: km || null, months: months || null, off: must ? false : o.off !== undefined ? !!o.off : !!d.off, must, src: o.km !== undefined || o.months !== undefined ? 'own' : d.src, last, status: 'unknown', frac: 0 }
    if (!last || item.off || (!item.km && !item.months)) return item
    const fr = []
    if (item.km && last.odo) { item.kmLeft = last.odo + item.km - odo; fr.push((odo - last.odo) / item.km) }
    if (item.months) { item.due = addMonths(last.date, item.months); item.daysLeft = Math.round((item.due - today) / 864e5); fr.push((now - last.date) / (item.due - last.date)) }
    if (!fr.length) return item
    item.frac = Math.min(1.05, Math.max(0, ...fr))
    item.status = (item.daysLeft != null && item.daysLeft < 0) || (item.kmLeft != null && item.kmLeft < 0) ? 'overdue' : item.frac > 0.85 ? 'soon' : 'ok'
    return item
  })
}

// When to change between summer and winter tyres: winter from 1 November, summer from 15 April.
export function tyreSeason(tyres, now) {
  const sw = [...(tyres?.swaps || [])].sort((a, b) => a.odo - b.odo)
  const on = sw.length ? sw[sw.length - 1].to : null
  if (!on) return null
  const y = now.getFullYear(), m = now.getMonth()
  const winterTime = m >= 9 || m <= 2   // October to March
  if (on === 'summer' && winterTime) return { to: 'winter', due: new Date(m <= 2 ? y - 1 : y, 10, 1) }
  if (on === 'winter' && !winterTime) return { to: 'summer', due: new Date(y, 3, 15) }
  return null
}

// Which document names stand for which reminder.
const DOC_KIND = {
  insurance: /insur|biztos[ií]t|kgfb|casco|kötelező/i,
  inspection: /műszaki|inspection|vizsga|\bmot\b/i,
  vignette: /matrica|vignette|sticker/i,
}

export function reminders(car, entries, now, docs = [], extra = {}) {
  docs = docs || []
  const odo = currentOdo(car, entries)
  const days = (d) => Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5)
  const out = []
  const span = (id, due, monthsBack) => {
    const start = addMonths(due, -monthsBack)
    out.push({ id, due, daysLeft: days(due), frac: (now - start) / (due - start) })
  }
  // A document with an expiry date is the better source: it replaces the date guessed from the last payment in the log.
  const covered = (id, due) => docs.some((d) => d.expiry && DOC_KIND[id].test(d.name) && parseDay(d.expiry) >= due)
  const from = (id, due, monthsBack, why) => { if (!covered(id, due)) { span(id, due, monthsBack); out[out.length - 1].why = why } }
  if (car.inspectionDue) { const [iy, im, id] = car.inspectionDue; from('inspection', new Date(iy, im, id), 24, { kind: 'car' }) }
  const ins = [...entries].reverse().find((e) => e.kind === 'insurance')
  if (ins) from('insurance', addMonths(ins.date, 12), 12, { kind: 'entry', entry: ins })
  const vig = [...entries].reverse().find((e) => e.kind === 'vignette' && e.amount > 20000)
  if (vig) from('vignette', new Date(vig.date.getFullYear() + 1, 0, 31), 13, { kind: 'entry', entry: vig })
  for (const d of docs) {
    if (!d.expiry) continue
    const due = parseDay(d.expiry)
    out.push({ id: `doc-${d.id}`, title: d.name, due, daysLeft: days(due), frac: (now - addMonths(due, -12)) / (due - addMonths(due, -12)), why: { kind: 'doc', doc: d } })
  }
  const ts = tyreSeason(extra.tyres, now)
  if (ts) { const start = addMonths(ts.due, -1); out.push({ id: `tyres-${ts.to}`, due: ts.due, daysLeft: days(ts.due), frac: (now - start) / (ts.due - start), why: { kind: 'tyres' } }) }
  const planned = extra.plan === false ? [] : servicePlan(car, entries, now, extra.plan || {}, extra.gearbox).filter((p) => p.status !== 'unknown' && !p.off && (p.due || p.kmLeft != null))
  for (const r of out) {
    r.frac = Math.min(1.05, Math.max(0, r.frac))
    r.status = r.daysLeft < 0 || (r.kmLeft != null && r.kmLeft < 0) ? 'overdue' : r.frac > 0.85 ? 'soon' : 'ok'
  }
  return { odo, list: [...out, ...planned].sort((a, b) => b.frac - a.frac) }
}

// Fill-ups grouped by place (about 100 m), for the map.
export function places(fills) {
  const m = new Map()
  for (const f of fills) {
    if (!f.loc) continue
    const key = `${f.loc.lat.toFixed(3)},${f.loc.lng.toFixed(3)}`
    const p = m.get(key) || { key, lat: f.loc.lat, lng: f.loc.lng, name: f.station || '', total: 0, litres: 0, priced: 0, count: 0 }
    p.total += f.amount; p.count += 1
    if (f.litres > 0 && !f.litresEst) { p.litres += f.litres; p.priced += f.amount }
    if (!p.name && f.station) p.name = f.station
    m.set(key, p)
  }
  for (const p of m.values()) p.ppl = p.litres ? p.priced / p.litres : null
  return [...m.values()].sort((a, b) => b.total - a.total)
}

// Entries that look like the same thing logged twice: same day, same kind and same amount.
// Fill-ups that repeat one exact amount three or more times on different days are listed too,
// because that pattern usually comes from copied or estimated rows.
export function duplicates(entries) {
  const day = new Map(), amt = new Map()
  for (const e of entries) {
    const k = `${isoDay(e.date)}|${e.kind}|${e.amount}`
    day.set(k, [...(day.get(k) || []), e])
    if (e.type === 'fuel') amt.set(e.amount, [...(amt.get(e.amount) || []), e])
  }
  const same = [...day.values()].filter((g) => g.length > 1).map((items) => ({ why: 'sameDay', items }))
  const seen = new Set(same.flatMap((g) => g.items.map((e) => e.id)))
  const repeat = [...amt.values()].filter((g) => g.length >= 3 && g.some((e) => !seen.has(e.id))).map((items) => ({ why: 'repeat', items }))
  return [...same, ...repeat]
}
