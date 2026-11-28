// Calculations behind the convenience features: notices, range, tyres, ownership cost, year review, tags, import.
import { aggregate, fuelSeries, monthsBetween, places, parseDay, isoDay, KIND_CAT } from './data.js'
import { STR } from './i18n.js'

const sumRow = (r) => r.fuel + r.maint + r.fixed + r.other
const last12 = (now) => monthsBetween(new Date(now.getFullYear(), now.getMonth() - 11, 1), now)

export function nextDate(iso, every) {
  const d = parseDay(iso)
  return isoDay(every === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, d.getDate()) : new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()))
}

export function insights(car, entries, now, st) {
  const a = aggregate(entries, last12(now))
  const fs = fuelSeries(entries)
  const measured = fs.filter((f) => f.cons != null)
  const out = { warn: null, range: null, budget: null, due: [] }
  if (measured.length >= 6 && a.avgCons) {
    const l3 = measured.slice(-3).reduce((x, f) => x + f.cons, 0) / 3
    if (l3 > a.avgCons * 1.08) out.warn = { pct: Math.round((l3 / a.avgCons - 1) * 100), last: l3, usual: a.avgCons }
  }
  const last = fs[fs.length - 1]
  if (last?.full && a.avgCons) {
    const perDay = a.dist / 365
    const used = ((now - last.date) / 864e5) * perDay
    out.range = Math.max(0, Math.round(((car.tank / a.avgCons) * 100 - used) / 10) * 10)
  }
  const b = st.budget?.[car.id]
  if (b > 0) { const spent = sumRow(a.rows[a.rows.length - 1]); out.budget = { limit: b, spent, frac: spent / b } }
  out.due = (st.recur || []).filter((r) => r.carId === car.id && parseDay(r.next) <= now)
  return out
}

export function tyreKm(tyres, odo) {
  const km = { summer: 0, winter: 0 }
  const sw = [...(tyres?.swaps || [])].sort((x, y) => x.odo - y.odo)
  sw.forEach((s, i) => { km[s.to] += (sw[i + 1]?.odo ?? odo) - s.odo })
  return { km, on: sw.length ? sw[sw.length - 1].to : null, last: sw[sw.length - 1] }
}

export function trueCost(info, entries, now) {
  if (!info?.price || !info?.bought || info.value == null || info.value === '') return null
  const years = Math.max(0.25, (now - parseDay(info.bought)) / (365.25 * 864e5))
  const dep = Math.max(0, (info.price - info.value) / years)
  const a = aggregate(entries, last12(now))
  const running = a.rows.reduce((x, r) => x + sumRow(r), 0)
  return { years, dep, running, perYear: dep + running, perKm: a.dist ? (dep + running) / a.dist : null }
}

export function yearReview(entries, year, now) {
  const span = (y) => monthsBetween(new Date(y, 0, 1), y === now.getFullYear() ? now : new Date(y, 11, 31))
  const a = aggregate(entries, span(year)), p = aggregate(entries, monthsBetween(new Date(year - 1, 0, 1), new Date(year - 1, 11, 31)))
  const total = a.rows.reduce((x, r) => x + sumRow(r), 0), prev = p.rows.reduce((x, r) => x + sumRow(r), 0)
  if (!total) return null
  const spots = places(a.fills).filter((s) => s.count >= 2 && s.name).map((s) => ({ ...s, ppl: s.total / s.litres })).sort((x, y) => x.ppl - y.ppl)
  const inYear = entries.filter((e) => e.date.getFullYear() === year)
  const biggest = inYear.filter((e) => e.type !== 'fuel').sort((x, y) => y.amount - x.amount)[0]
  const best = [...a.measured].sort((x, y) => x.cons - y.cons)[0]
  const top = a.rows.reduce((x, r) => (sumRow(r) > sumRow(x) ? r : x), a.rows[0])
  return {
    total, delta: prev ? total / prev - 1 : null, dist: a.dist, fills: a.fills.length, litres: a.fills.reduce((x, f) => x + f.litres, 0), cons: a.avgCons,
    cheapest: spots[0], priciest: spots.length > 1 ? spots[spots.length - 1] : null, biggest, best, top: { key: top.key, total: sumRow(top) },
  }
}

export function tagStats(entries, months) {
  const keys = new Set(months), m = new Map()
  const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  const fs = new Map(fuelSeries(entries).map((f) => [f.id, f]))
  for (const e of entries) {
    if (!e.tag || !keys.has(k(e.date))) continue
    const t = m.get(e.tag) || { tag: e.tag, total: 0, count: 0, dist: 0 }
    t.total += e.amount; t.count += 1; t.dist += fs.get(e.id)?.dist || 0
    m.set(e.tag, t)
  }
  return [...m.values()].sort((x, y) => y.total - x.total)
}

export function compareCars(cars, entriesOf, months) {
  return cars.map((c) => {
    const a = aggregate(entriesOf(c), months)
    const total = a.rows.reduce((x, r) => x + sumRow(r), 0)
    return { id: c.id, name: `${c.make} ${c.name}`, total, dist: a.dist, cons: a.avgCons, perKm: a.dist ? total / a.dist : null }
  })
}

// Reads a CSV made by Garage's own export, or any table with recognisable date and amount columns.
const HEADS = {
  date: ['date', 'dátum', 'datum'], odo: ['odometer', 'kilométeróra', 'km', 'mileage'], litres: ['litres', 'liters', 'liter'],
  amount: ['amount', 'összeg', 'total', 'price', 'cost', 'költség', 'fizetett'], details: ['details', 'részletek', 'station', 'töltőállomás', 'note', 'megjegyzés'],
  type: ['type', 'típus'], full: ['full tank', 'tele tank'], lat: ['latitude', 'szélesség'], lng: ['longitude', 'hosszúság'],
}
function splitLine(line, sep) {
  const out = []; let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch }
    else if (ch === '"') q = true
    else if (ch === sep) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}
const numLoose = (s) => { const v = parseFloat(String(s || '').replace(/[\s ]/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null }
function dateLoose(s) {
  let m = /^(\d{4})[-./ ]+(\d{1,2})[-./ ]+(\d{1,2})/.exec(s)
  if (m) return isoDay(new Date(+m[1], +m[2] - 1, +m[3]))
  m = /^(\d{1,2})[-./ ]+(\d{1,2})[-./ ]+(\d{4})/.exec(s)
  return m ? isoDay(new Date(+m[3], +m[2] - 1, +m[1])) : null
}
export function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return []
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ','
  const head = splitLine(lines[0], sep).map((h) => h.toLowerCase())
  const col = {}
  for (const [k, names] of Object.entries(HEADS)) col[k] = head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)))
  if (col.date < 0 || col.amount < 0) return []
  const kinds = {}
  for (const lang of ['en', 'hu']) for (const [k, v] of Object.entries(STR[lang].kind)) kinds[v.toLowerCase()] = k
  const get = (c, k) => (col[k] >= 0 ? c[col[k]] : '')
  const out = []
  lines.slice(1).forEach((line, i) => {
    const c = splitLine(line, sep)
    const date = dateLoose(get(c, 'date')), amount = numLoose(get(c, 'amount'))
    if (!date || !amount) return
    const litres = numLoose(get(c, 'litres')), odo = numLoose(get(c, 'odo'))
    const lat = numLoose(get(c, 'lat')), lng = numLoose(get(c, 'lng'))
    const base = { id: `imp-${Date.now()}-${i}`, date, amount: Math.round(amount), odo: odo || null, ...(lat && lng ? { loc: { lat, lng, src: 'manual' } } : {}) }
    if (litres && odo) out.push({ ...base, type: 'fuel', kind: 'fuel', cat: 'fuel', litres, full: !/^(no|nem)$/i.test(get(c, 'full')), station: get(c, 'details') })
    else {
      const kind = kinds[get(c, 'type').toLowerCase()] && kinds[get(c, 'type').toLowerCase()] !== 'fuel' ? kinds[get(c, 'type').toLowerCase()] : 'misc'
      out.push({ ...base, type: KIND_CAT[kind] === 'maint' ? 'service' : 'cost', kind, cat: KIND_CAT[kind], note: get(c, 'details') })
    }
  })
  return out
}
