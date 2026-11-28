// Reads a fuel or service receipt on the device: the photo is turned into text (Tesseract, running
// in the browser), then the total, litres, price per litre, date and station are picked out of it.
// Nothing is sent anywhere. The result is a suggestion for the person to check, never saved by itself.
import { HOSTED } from './cloud.js'

export const CAN_SCAN = HOSTED
const BASE = new URL('ocr/', document.baseURI).href
let workerP = null
let report = () => {}

async function getWorker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = await import('tesseract.js')
      return createWorker(['hun', 'eng'], 1, {
        workerPath: `${BASE}worker.min.js`, corePath: BASE, langPath: BASE, gzip: true,
        logger: (m) => { if (m.status === 'recognizing text') report(m.progress) },
      })
    })().catch((e) => { workerP = null; throw e })
  }
  return workerP
}

// Receipts are small, low-contrast print. Scaling up and greying the photo helps the reader noticeably.
async function prepareImage(blob) {
  const img = await createImageBitmap(blob)
  const k = Math.min(2.2, Math.max(1, 1800 / img.width))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d')
  g.filter = 'grayscale(1) contrast(1.35)'
  g.drawImage(img, 0, 0, c.width, c.height)
  return c
}

export async function readReceipt(blob, onProgress) {
  report = onProgress || (() => {})
  const worker = await getWorker()
  const { data } = await worker.recognize(await prepareImage(blob))
  return { text: data.text, ...parseReceipt(data.text) }
}

// ---- picking the numbers out of the text ----
export const CURRENCIES = ['HUF', 'EUR', 'CZK', 'PLN', 'RON', 'CHF', 'GBP', 'USD']
const CUR_SIGNS = [['HUF', /\bft\b|\bhuf\b|forint/i], ['EUR', /€|\beur\b|\beuro\b/i], ['CZK', /\bkč\b|\bkc\b|\bczk\b/i], ['PLN', /\bzł\b|\bzl\b|\bpln\b/i],
  ['RON', /\bron\b|\blei\b/i], ['CHF', /\bchf\b/i], ['GBP', /£|\bgbp\b/i], ['USD', /\busd\b|\$/i]]
const NUM = /\d{1,3}(?:[  .,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,3})?/g
// An amount of money: the last separator followed by one or two digits is the decimal mark, others group thousands.
function money(s) {
  s = s.replace(/[\s ]/g, '')
  const m = /^(.*?)[.,](\d{1,2})$/.exec(s)
  const v = m ? parseFloat(`${m[1].replace(/[.,]/g, '')}.${m[2]}`) : parseFloat(s.replace(/[.,]/g, ''))
  return Number.isFinite(v) ? v : null
}
// A measured quantity or unit price ("41,30", "1.579"): the separator is always the decimal mark.
const dec = (s) => { const v = parseFloat(s.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null }
const amounts = (line) => (line.match(NUM) || []).map(money).filter((v) => v != null)
const BRANDS = ['MOL', 'OMV', 'Shell', 'Orlen', 'Lukoil', 'Avia', 'Auchan', 'Tesco', 'Mobil Petrol', 'Envi', 'Aral', 'Esso', 'Eni', 'Agip', 'INA', 'Slovnaft', 'Petrom', 'Rompetrol', 'JET', 'BP',
  'Total', 'TotalEnergies', 'Petrol', 'Tifon', 'Crodux', 'Benzina', 'Circle K', 'Q8', 'Tamoil', 'Turmöl', 'Eurooil', 'Repsol', 'Cepsa', 'Gazprom', 'NIS', 'EKO', 'Socar', 'Migrol', 'Coop', 'Texaco']
const UNIT = '(?:liter|litre|litri|litrů|litrov|ltr|lit|l)'
// On receipt print a lone lowercase "l" is very often read as 1, I or |, so next to an x or a slash those count as the unit too.
const UNIT_ISH = `(?:${UNIT}|[1I|]{1,2})`
const TOTAL_WORDS = [
  /fizetend/i, /v[ée]g[öo0]sszeg/i, /[öo0]sszesen/i,
  /zu\s*zahlen|gesamtbetrag|endbetrag|rechnungsbetrag/i, /\bsumme\b|\bgesamt\b|\bbetrag\b/i,
  /amount\s*due|grand\s*total|\btotale?\b|\bimporto\b|\bmontant\b|\bnet\s*[àa]\s*payer/i,
  /ukupno|skupaj|za\s*pla[cč]ilo|znesek/i, /\bspolu\b|celkem|k\s*[úu]hrad[ěe]/i, /\bsuma\b|\brazem\b|do\s*zap[łl]aty|\bde\s*plat[ăa]\b/i,
  /bankk[áa]rtya|k[ée]szp[ée]nz|\bkarte\b|\bcard\b|\bkartica\b/i, /[öo0]sszeg|\bamount\b/i,
]
const NOT_TOTAL = /netto|mwst|ust\b|\bvat\b|[áa]fa\b|\btax\b|sub\s*total|zwischensumme|\bpdv\b|\bdph\b|\btva\b|\biva\b/i

export function parseReceipt(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out = {}
  const okL = (v) => v > 1 && v < 200, okP = (v) => v > 0.4 && v < 1500

  // litres and unit price together ("41,30 l x 627,1" or "1,579 EUR/l x 39,55 l"), else each on its own
  for (const l of lines) {
    const m = new RegExp(`(\\d{1,4}[.,]\\d{1,3}|\\d{3,4})\\s*(?:[a-z€]{1,4}\\s*/\\s*)?${UNIT_ISH}?\\s*[x×*]\\s*(\\d{1,4}[.,]\\d{1,3}|\\d{3,4})`, 'i').exec(l)
    if (!m) continue
    let a = dec(m[1]), b = dec(m[2])
    const firstIsPrice = new RegExp(`^\\s*(?:[a-z€]{1,4}\\s*)?/\\s*${UNIT_ISH}`, 'i').test(l.slice(m.index + m[1].length)) || (a < 4 && b > 4)
    if (firstIsPrice) [a, b] = [b, a]
    if (okL(a) && okP(b)) { out.litres = a; out.ppl = b; break }
  }
  if (out.litres == null) for (const l of lines) {
    const m = new RegExp(`(\\d{1,3}[.,]\\d{1,3})\\s*${UNIT}\\b`, 'i').exec(l)
    if (m && okL(dec(m[1])) && !/\/\s*$/.test(l.slice(0, m.index + m[1].length))) { out.litres = dec(m[1]); break }
  }
  if (out.ppl == null) for (const l of lines) {
    const m = new RegExp(`(\\d{1,4}(?:[.,]\\d{1,3})?)\\s*(?:[a-zč€ł]{1,4})?\\s*/\\s*${UNIT_ISH}(?![a-z0-9])`, 'i').exec(l)
    if (m && okP(dec(m[1]))) { out.ppl = dec(m[1]); break }
  }

  // currency: a sign printed on the receipt, else guessed from the size of the unit price
  const found = CUR_SIGNS.map(([c, re]) => [c, (text.match(new RegExp(re.source, 'gi')) || []).length]).filter(([, n]) => n).sort((x, y) => y[1] - x[1])
  out.currency = found[0]?.[0] || (out.ppl && out.ppl < 10 ? 'EUR' : 'HUF')
  const whole = out.currency === 'HUF'

  for (const w of TOTAL_WORDS) {
    for (let i = 0; i < lines.length; i++) {
      if (!w.test(lines[i]) || NOT_TOTAL.test(lines[i])) continue
      let v = amounts(lines[i])
      if (!v.length) v = amounts(lines[i + 1] || '')
      v = v.filter((x) => (whole ? x >= 100 : x >= 1) && x < 5000000)
      if (v.length) { out.total = whole ? Math.round(Math.max(...v)) : Math.max(...v); break }
    }
    if (out.total != null) break
  }

  const r2 = (v) => Math.round(v * 100) / 100
  if (out.total == null && out.litres && out.ppl) { out.total = whole ? Math.round(out.litres * out.ppl) : r2(out.litres * out.ppl); out.derived = 'total' }
  if (out.litres == null && out.total && out.ppl) { out.litres = r2(out.total / out.ppl); out.derived = 'litres' }
  if (out.total && out.litres && out.ppl) out.agrees = Math.abs(out.litres * out.ppl - out.total) / out.total < 0.03

  for (const l of lines) {
    let m = /(20\d{2})\s?[.\-/]\s?(\d{1,2})\s?[.\-/]\s?(\d{1,2})/.exec(l), y, mo, d
    if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]
    else if ((m = /\b(\d{1,2})\s?[.\-/]\s?(\d{1,2})\s?[.\-/]\s?(20\d{2})/.exec(l))) [d, mo, y] = [+m[1], +m[2], +m[3]]
    else if ((m = /\b(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2})\b/.exec(l))) [d, mo, y] = [+m[1], +m[2], 2000 + +m[3]]
    if (m && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, mo - 1, d)
      if (date <= new Date() && y >= 2015) { out.date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; break }
    }
  }
  const head = lines.slice(0, 12).join(' ')
  const has = (b, t) => new RegExp(`(^|[^a-z])${b.replace(/ /g, '\\s*')}([^a-z]|$)`, 'i').test(t)
  const brand = BRANDS.filter((b) => b !== 'Total' && b !== 'Petrol' && b !== 'Coop').find((b) => has(b, head)) || BRANDS.find((b) => b !== 'Total' && has(b, head))
  if (brand) out.station = brand
  return out
}

// Reads the odometer from a photo of the instrument cluster. Displays vary a lot, so this is a helper,
// not a certainty: the number offered is the one that fits best after the last logged reading.
export async function readOdometer(blob, last, onProgress) {
  report = onProgress || (() => {})
  const worker = await getWorker()
  const img = await createImageBitmap(blob)
  const seen = new Set()
  try {
    // Digits only, scattered anywhere on the picture.
    await worker.setParameters({ tessedit_char_whitelist: '0123456789. ', tessedit_pageseg_mode: '11' })
    for (const cut of [190, 165, 215, 140]) {
      const { data } = await worker.recognize(displayOnly(img, cut))
      const r = pickOdometer(data.text, last)
      r.seen.forEach((v) => seen.add(v))
      if (r.value) return { value: r.value, seen: [...seen] }
    }
  } finally {
    await worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' }).catch(() => {})
  }
  // Nothing fitted on the display-only pictures: read the photo as it is.
  const { data } = await worker.recognize(await prepareImage(blob))
  const r = pickOdometer(data.text, last)
  return { value: r.value, seen: [...new Set([...seen, ...r.seen])].sort((x, y) => y - x).slice(0, 5) }
}

// A cluster's display shows near-white characters, while the printed dial numbers are warm-coloured and
// the rest is dark. Keeping only pixels that are bright in all three channels leaves the display text;
// a slight blur joins the dots of a dot-matrix font into strokes. The result is black text on white.
function displayOnly(img, cut) {
  const k = Math.min(1, 1600 / img.width)
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, c.width, c.height)
  const px = g.getImageData(0, 0, c.width, c.height), d = px.data
  for (let i = 0; i < d.length; i += 4) { const v = Math.min(d[i], d[i + 1], d[i + 2]) > cut ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255 }
  g.putImageData(px, 0, 0)
  const out = document.createElement('canvas')
  out.width = c.width; out.height = c.height
  const o = out.getContext('2d', { willReadFrequently: true })
  o.filter = 'blur(1.5px)'
  o.drawImage(c, 0, 0)
  o.filter = 'none'
  const q = o.getImageData(0, 0, out.width, out.height), e = q.data
  for (let i = 0; i < e.length; i += 4) { const v = e[i] > 90 ? 0 : 255; e[i] = e[i + 1] = e[i + 2] = v }
  o.putImageData(q, 0, 0)
  return out
}
export function pickOdometer(text, last) {
  const found = new Set()
  for (const line of text.split(/\n/)) {
    const clean = line.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1')
    // digits possibly grouped as 393 421, 393.421 or 393,421, with an optional tenth after it
    for (const m of clean.matchAll(/\d{1,3}(?:[ .,]\d{3})+|\d{4,7}/g)) {
      const v = +m[0].replace(/\D/g, '')
      if (v >= 1000 && v < 2000000) found.add(v)
    }
  }
  const all = [...found]
  const fits = all.filter((v) => !last || (v >= last && v <= last + 30000)).sort((a, b) => a - b)
  return { value: fits[0] ?? null, seen: all.sort((a, b) => b - a).slice(0, 5) }
}
