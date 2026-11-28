// Reading tables (CSV and Excel), turning their rows into log entries, and calendar files for reminders.
import JSZip from 'jszip'
import { isoDay, KIND_CAT, newId } from './data.js'
import { STR } from './i18n.js'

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

// An .xlsx file is a zip of XML parts. Only the first sheet is read; formulas come as their last saved value.
async function readXlsx(file) {
  const zip = await JSZip.loadAsync(file)
  const xml = async (path) => { const f = zip.file(path); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null }
  const shared = [...((await xml('xl/sharedStrings.xml'))?.getElementsByTagName('si') || [])].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join(''))
  const first = Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0]
  const sheet = first && await xml(first)
  if (!sheet) return []
  const colOf = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }
  return [...sheet.getElementsByTagName('row')].map((row) => {
    const out = []
    for (const c of row.getElementsByTagName('c')) {
      const type = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent
      const val = type === 's' ? shared[+v] ?? '' : type === 'inlineStr' ? c.getElementsByTagName('t')[0]?.textContent ?? '' : v ?? ''
      out[colOf(c.getAttribute('r') || '')] = type === 's' || type === 'inlineStr' || type === 'str' ? String(val).trim() : val === '' ? '' : +val
    }
    return Array.from(out, (x) => x ?? '')
  }).filter((r) => r.some((x) => x !== ''))
}

// Returns { head: [names], rows: [[cells]] } from a CSV or Excel file.
export async function readTable(file) {
  let rows
  if (/\.xlsx$/i.test(file.name) || /spreadsheetml/.test(file.type)) rows = await readXlsx(file)
  else {
    const lines = (await file.text()).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
    const sep = (lines[0]?.match(/;/g) || []).length > (lines[0]?.match(/,/g) || []).length ? ';' : (lines[0]?.match(/\t/g) || []).length > (lines[0]?.match(/,/g) || []).length ? '\t' : ','
    rows = lines.map((l) => splitLine(l, sep))
  }
  if (rows.length < 2) return null
  return { head: rows[0].map((h) => String(h).trim()), rows: rows.slice(1) }
}

export const FIELDS = ['date', 'amount', 'type', 'name', 'place', 'odo', 'litres', 'full', 'lat', 'lng']
const HEADS = {
  date: ['date', 'dátum', 'datum', 'nap'],
  amount: ['amount', 'összeg', 'total', 'price', 'cost', 'költség', 'fizetett', 'ár'],
  type: ['type', 'típus', 'category', 'kategória', 'kategoria'],
  name: ['name', 'név', 'megnevezés', 'tétel', 'description', 'leírás', 'note', 'megjegyzés'],
  place: ['place', 'helyszín', 'hely', 'station', 'töltőállomás', 'kút', 'workshop', 'szerviz', 'details', 'részletek'],
  odo: ['odometer', 'kilométeróra', 'óraállás', 'km', 'mileage'],
  litres: ['litres', 'liters', 'liter', 'mennyiség'],
  full: ['full tank', 'tele tank', 'full'],
  lat: ['latitude', 'szélesség', 'lat'], lng: ['longitude', 'hosszúság', 'lng', 'lon'],
}
// Best guess at which column holds what. Each column is used once.
export function guessMapping(head) {
  const low = head.map((h) => h.toLowerCase()), map = {}, used = new Set()
  for (const exact of [true, false]) for (const k of FIELDS) {
    if (map[k] != null) continue
    const i = low.findIndex((h, j) => !used.has(j) && HEADS[k].some((n) => (exact ? h === n : h.startsWith(n))))
    if (i >= 0) { map[k] = i; used.add(i) }
  }
  return map
}

const num = (v) => { if (typeof v === 'number') return Number.isFinite(v) ? v : null; const x = parseFloat(String(v || '').replace(/[\s  ]|ft|huf/gi, '').replace(',', '.')); return Number.isFinite(x) ? x : null }
function day(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? isoDay(new Date(Math.round((v - 25569) * 864e5) + 12 * 36e5)) : null   // Excel day number
  const s = String(v || '').trim()
  let m = /^(\d{4})[-./ ]+(\d{1,2})[-./ ]+(\d{1,2})/.exec(s)
  if (m) return isoDay(new Date(+m[1], +m[2] - 1, +m[3]))
  m = /^(\d{1,2})[-./ ]+(\d{1,2})[-./ ]+(\d{4})/.exec(s)
  return m ? isoDay(new Date(+m[3], +m[2] - 1, +m[1])) : null
}

// What kind of entry a row is, read from its category and its name, in English or Hungarian.
const RULES = [
  ['fuel', /tankol|üzemanyag|^fuel|fill-?up|benzin|gázolaj|diesel|petrol/],
  ['insurance', /biztos|insur|casco|kgfb/],
  ['inspection', /műszaki|inspection|mot\b/],
  ['vignette', /matrica|vignette|autópálya|toll/],
  ['tax', /\badó|\btax|illeték/],
  ['parking', /parkol|parking/],
  ['wash', /mosás|mosó|wash/],
]
const SERVICE = [
  ['oil', /olajcsere|motorolaj|olajszűrő|oil change|\bmotul\b/],
  ['tyres', /gumi|kerék|centír|centrír|felni|tyre|tire|wheel/],
  ['brakes', /fék(?!tisztító)|brake/],
  ['battery', /akku|battery/],
  ['repair', /javít|szerviz|csere|repair|service|alkatrész|munkadíj/],
]
export function classify(type, name, labels) {
  const a = String(type || '').toLowerCase().trim(), b = String(name || '').toLowerCase()
  const known = labels[a]
  if (known && known !== 'repair' && known !== 'misc') return known
  for (const [kind, re] of RULES) if (re.test(a)) return kind
  // A general "repair" or "service" category is narrowed down by what the row is called.
  if (known === 'repair' || /javít|szerviz|repair|service|maint|karbantart/.test(a)) {
    for (const [kind, re] of SERVICE) if (re.test(b)) return kind
    return 'repair'
  }
  // A vague or missing category: the name decides.
  for (const [kind, re] of RULES) if ((kind !== 'fuel' || !a) && re.test(b)) return kind
  if (!a) for (const [kind, re] of SERVICE) if (re.test(b)) return kind
  return 'misc'
}
const PURCHASE = /autóvásárlás|vételár|car purchase|purchase price/

// Rows of a table as log entries, following `map` (field -> column index).
export function tableToEntries(table, map) {
  const labels = {}
  for (const lang of ['en', 'hu']) for (const [k, v] of Object.entries(STR[lang].kind)) labels[v.toLowerCase()] = k
  const get = (r, k) => (map[k] != null && map[k] >= 0 ? r[map[k]] ?? '' : '')
  const out = []
  out.purchase = null   // buying the car is not a running cost; it belongs to the car's details
  for (const r of table.rows) {
    const date = day(get(r, 'date')), amount = num(get(r, 'amount'))
    if (!date || !(amount > 0)) continue
    const name = String(get(r, 'name')).trim(), place = String(get(r, 'place')).trim()
    if (PURCHASE.test((name || String(get(r, 'type'))).toLowerCase())) { out.purchase = { amount: Math.round(amount), date }; continue }
    const kind = classify(get(r, 'type'), name, labels)
    const odo = num(get(r, 'odo')), litres = num(get(r, 'litres')), lat = num(get(r, 'lat')), lng = num(get(r, 'lng'))
    const base = { id: newId(), date, amount: Math.round(amount), odo: odo > 0 ? Math.round(odo) : null, ...(lat && lng ? { loc: { lat, lng, src: 'manual' } } : {}) }
    if (kind === 'fuel') {
      const full = String(get(r, 'full')).trim()
      out.push({ ...base, type: 'fuel', kind, cat: 'fuel', litres: litres > 0 ? litres : null, full: full ? !/^(no|nem|0|false)$/i.test(full) : litres > 0 ? true : null, station: place || name.replace(/^(tankolás|fuel|fill-?up)$/i, '') })
    } else if (KIND_CAT[kind] === 'maint') out.push({ ...base, type: 'service', kind, cat: 'maint', workshop: place, note: labels[name.toLowerCase()] ? '' : name })
    else out.push({ ...base, type: 'cost', kind, cat: KIND_CAT[kind], note: [labels[name.toLowerCase()] ? '' : name, place].filter(Boolean).join(', ') })
  }
  return out
}

// Reminders as a calendar file: one all-day event per due date, with alerts two weeks and one day before.
export function remindersIcs(list, car, t) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
  const d = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`
  const esc = (s) => String(s).replace(/([\;,])/g, '\\$1').replace(/\n/g, '\\n')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Garage//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const r of list) {
    if (!(r.due instanceof Date) || Number.isNaN(+r.due)) continue
    const title = `${car.make} ${car.name}: ${r.title || (r.plan ? t.plan.items[r.plan] : t.rem[r.id])}`
    lines.push('BEGIN:VEVENT', `UID:garage-${car.id}-${r.id}@garage`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d(r.due)}`,
      `DTEND;VALUE=DATE:${d(new Date(r.due.getFullYear(), r.due.getMonth(), r.due.getDate() + 1))}`, `SUMMARY:${esc(title)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-P14D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return new Blob([lines.join('\r\n')], { type: 'text/calendar' })
}
