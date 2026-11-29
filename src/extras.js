// Calculations behind the convenience features: notices, range, tyres, ownership cost, year review, tags, import.
import { aggregate, fuelSeries, monthsBetween, places, parseDay, isoDay, KIND_CAT, newId } from './data.js'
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
    if (l3 > a.avgCons * 1.08) out.warn = { pct: Math.round((l3 / a.avgCons - 1) * 100), last: l3, usual: a.avgCons, ids: measured.slice(-3).map((f) => f.id) }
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

// Everything paid for the car: the purchase price plus all logged costs from the day it was bought.
export function ownership(info, entries, now) {
  if (!info?.price) return null
  const from = info.bought ? parseDay(info.bought) : null
  const mine = from ? entries.filter((e) => e.date >= from) : entries
  const start = from || mine[0]?.date || now
  const a = aggregate(mine, monthsBetween(start, now))
  const running = Object.values(a.totals).reduce((x, v) => x + v, 0)
  const months = Math.max(1, Math.round((now - start) / (30.44 * 864e5)))
  return { price: info.price, totals: a.totals, running, total: info.price + running, from, months, perMonth: (info.price + running) / months }
}

export function yearReview(entries, year, now) {
  const span = (y) => monthsBetween(new Date(y, 0, 1), y === now.getFullYear() ? now : new Date(y, 11, 31))
  const a = aggregate(entries, span(year)), p = aggregate(entries, monthsBetween(new Date(year - 1, 0, 1), new Date(year - 1, 11, 31)))
  const total = a.rows.reduce((x, r) => x + sumRow(r), 0), prev = p.rows.reduce((x, r) => x + sumRow(r), 0)
  if (!total) return null
  const spots = places(a.fills).filter((s) => s.count >= 2 && s.name && s.ppl).sort((x, y) => x.ppl - y.ppl)
  const inYear = entries.filter((e) => e.date.getFullYear() === year)
  const biggest = inYear.filter((e) => e.type !== 'fuel').sort((x, y) => y.amount - x.amount)[0]
  const best = [...a.measured].sort((x, y) => x.cons - y.cons)[0]
  const top = a.rows.reduce((x, r) => (sumRow(r) > sumRow(x) ? r : x), a.rows[0])
  return {
    total, delta: prev ? total / prev - 1 : null, dist: a.dist, fills: a.fills.length, litres: a.fills.reduce((x, f) => x + (f.litres || 0), 0), cons: a.avgCons,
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

