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
      return createWorker('hun', 1, {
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

const NUM = /\d{1,3}(?:[ . ]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,3})?/g
function toNum(s) {
  s = s.replace(/[\s ]/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '')
  const v = parseFloat(s.replace(',', '.'))
  return Number.isFinite(v) ? v : null
}
const nums = (line) => (line.match(NUM) || []).map(toNum).filter((v) => v != null)
const BRANDS = ['MOL', 'OMV', 'Shell', 'Orlen', 'Lukoil', 'Avia', 'Auchan', 'Tesco', 'Mobil Petrol', 'Envi', 'Aral', 'Esso', 'Eni', 'Agip', 'INA', 'Slovnaft', 'Petrom', 'Rompetrol', 'JET', 'BP']

export function parseReceipt(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out = {}

  // litres and price per litre, e.g. "41,30 l x 627,1 Ft/l" or separate "41,30 L" and "627,1 Ft/l"
  for (const l of lines) {
    const m = /(\d{1,3}[.,]\d{1,3})\s*(?:l|liter|ltr)?\s*[x×*]\s*(\d{3,4}(?:[.,]\d{1,2})?)/i.exec(l)
    if (m) { const a = toNum(m[1]), b = toNum(m[2]); if (a > 1 && a < 200 && b > 200 && b < 1500) { out.litres = a; out.ppl = b; break } }
  }
  if (out.litres == null) for (const l of lines) {
    const m = /(\d{1,3}[.,]\d{1,3})\s*(?:liter|ltr|l)\b/i.exec(l)
    if (m) { const a = toNum(m[1]); if (a > 1 && a < 200) { out.litres = a; break } }
  }
  if (out.ppl == null) for (const l of lines) {
    const m = /(\d{3,4}(?:[.,]\d{1,2})?)\s*(?:ft|huf)?\s*\/\s*(?:liter|ltr|l)\b/i.exec(l)
    if (m) { const b = toNum(m[1]); if (b > 200 && b < 1500) { out.ppl = b; break } }
  }

  // total: the line that says so, strongest wording first; accents are often lost by the reader
  const words = [/fizetend/i, /v[ée]g[öo0]sszeg/i, /[öo0]sszesen/i, /\btotal\b/i, /bankk[áa]rtya|k[ée]szp[ée]nz/i, /[öo0]sszeg/i]
  for (const w of words) {
    const hit = lines.map((l, i) => ({ l, i })).filter(({ l }) => w.test(l))
    for (const { l, i } of hit) {
      const v = [...nums(l), ...(nums(l).length ? [] : nums(lines[i + 1] || ''))].filter((x) => x >= 100 && x < 2000000)
      if (v.length) { out.total = Math.round(Math.max(...v)); break }
    }
    if (out.total != null) break
  }

  // the three numbers should agree: fill a missing one, and flag a mismatch
  if (out.total == null && out.litres && out.ppl) { out.total = Math.round(out.litres * out.ppl); out.derived = 'total' }
  if (out.litres == null && out.total && out.ppl) { out.litres = Math.round((out.total / out.ppl) * 100) / 100; out.derived = 'litres' }
  if (out.total && out.litres && out.ppl) out.agrees = Math.abs(out.litres * out.ppl - out.total) / out.total < 0.03

  for (const l of lines) {
    let m = /(20\d{2})\s?[.\-/]\s?(\d{1,2})\s?[.\-/]\s?(\d{1,2})/.exec(l), y, mo, d
    if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]
    else if ((m = /\b(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})/.exec(l))) [d, mo, y] = [+m[1], +m[2], +m[3]]
    if (m && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y, mo - 1, d)
      if (date <= new Date()) { out.date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; break }
    }
  }
  const head = lines.slice(0, 12).join(' ')
  const brand = BRANDS.find((b) => new RegExp(`\\b${b}\\b`, 'i').test(head)) || BRANDS.find((b) => new RegExp(`\\b${b}\\b`, 'i').test(text))
  if (brand) out.station = brand
  return out
}
