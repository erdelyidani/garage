// Exporting the log: a CSV for spreadsheets and a designed PDF report, then saving or sharing the file.
import { jsPDF } from 'jspdf'
import regular from '@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?inline'
import bold from '@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?inline'
import { fuelSeries, monthKey, CATS } from './data.js'

// Inside the Claude preview, files are saved through the page's `downloads` capability.
let viewerSaveP
const viewerSave = () => (viewerSaveP ||= globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : null) || Promise.resolve(null)
viewerSave()

// The fonts arrive either inlined (the single-file preview) or as separate files (the hosted app).
const fontCache = new Map()
function fontData(src) {
  if (src.startsWith('data:')) return Promise.resolve(src.split(',')[1])
  if (!fontCache.has(src)) {
    fontCache.set(src, fetch(src).then((r) => { if (!r.ok) throw new Error(`font ${r.status}`); return r.arrayBuffer() }).then((buf) => {
      const b = new Uint8Array(buf); let out = ''
      for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode(...b.subarray(i, i + 0x8000))
      return btoa(out)
    }).catch((e) => { fontCache.delete(src); throw e }))
  }
  return fontCache.get(src)
}

export const canShare = () => {
  try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }) } catch { return false }
}

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// Returns 'saved', 'shared', 'declined' or 'failed'.
// Phones only allow sharing and saving straight from a tap, so the file must be ready before this is called
// and nothing may be awaited before the share sheet or the download starts.
export function deliver(filename, blob, how) {
  // On iPhone and iPad the share sheet is the dependable way to save a file ("Save to Files").
  if (how === 'share' || (isIOS() && canShare())) {
    let p
    try { p = navigator.share({ files: [new File([blob], filename, { type: blob.type })], title: filename }) }
    catch (e) { console.error(e); return Promise.resolve('failed') }
    return p.then(() => 'shared', (e) => { if (e?.name !== 'AbortError') console.error(e); return e?.name === 'AbortError' ? 'declined' : 'failed' })
  }
  const link = () => {
    try {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = filename
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      return 'saved'
    } catch (e) { console.error(e); return 'failed' }
  }
  if (!globalThis.claude?.use) return Promise.resolve(link())
  return viewerSave().then((dl) => (dl ? dl.save({ filename, data: blob }).then(() => 'saved', (e) => (e?.code === 'declined' ? 'declined' : 'failed')) : link()))
}

export function selectEntries(entries, { from, to, cats }) {
  return entries.filter((e) => cats.includes(e.cat) && (!from || e.date >= from) && (!to || e.date <= to))
}

const details = (e, t) => (e.type === 'fuel'
  ? [e.station, e.full === false && t.log.partial].filter(Boolean).join(', ')
  : [e.workshop, e.note].filter(Boolean).join(', '))
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function buildCsv(rows, { t, lang, car }) {
  const hu = lang === 'hu'
  const sep = hu ? ';' : ','
  const n = (v, d = 2) => (v == null ? '' : hu ? v.toFixed(d).replace('.', ',') : v.toFixed(d))
  const q = (s) => { s = String(s ?? ''); return s.includes(sep) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const X = t.exp.cols
  const head = [X.date, X.car, X.category, X.type, X.details, X.odo, X.litres, X.ppl, X.full, X.amount, X.lat, X.lng]
  const lines = rows.map((e) => [
    iso(e.date), `${car.make} ${car.name}`, t.cat[e.cat], t.kind[e.kind], details(e, t), e.odo ?? '',
    e.litres > 0 && !e.litresEst ? n(e.litres) : '', e.litres > 0 && !e.litresEst ? n(e.amount / e.litres, 1) : '',
    e.type === 'fuel' && e.full != null ? (e.full ? X.yes : X.no) : '', e.amount, e.loc ? n(e.loc.lat, 5) : '', e.loc ? n(e.loc.lng, 5) : '',
  ].map(q).join(sep))
  return new Blob(['﻿' + [head.map(q).join(sep), ...lines].join('\r\n')], { type: 'text/csv' })
}

function palette(theme) {
  // The report is always printed on white, so it takes the light version of the active design.
  const el = document.createElement('i')
  el.dataset.theme = theme; el.dataset.mode = 'light'
  document.body.appendChild(el)
  const cs = getComputedStyle(el)
  const rgb = (name) => { const h = cs.getPropertyValue(name).trim().replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
  const p = { accent: rgb('--accent'), ink: rgb('--ink'), ink2: rgb('--ink-2'), line: rgb('--line'), soft: rgb('--surface-2'), fuel: rgb('--c-fuel'), maint: rgb('--c-maint'), fixed: rgb('--c-fixed'), other: rgb('--c-other') }
  el.remove()
  return p
}

const asDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob) })
const sizeOf = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = rej; i.src = url })

// Every attached photo and PDF page becomes a page image, with a caption saying which entry it belongs to.
async function pageImages(files, tools) {
  const out = []
  for (const f of files) {
    try {
      if (f.kind === 'image') out.push({ f, url: await asDataUrl(await tools.blobOf(f)) })
      else {
        const doc = await tools.openPdf(await tools.blobOf(f))
        for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
          const c = document.createElement('canvas')
          await tools.renderPage(doc, n, 900, c)
          out.push({ f, url: c.toDataURL('image/jpeg', 0.82), page: doc.numPages > 1 ? n : null })
        }
      }
    } catch { /* an unreadable file is left out of the report */ }
  }
  for (const o of out) o.size = await sizeOf(o.url)
  return out
}

export async function buildPdf(rows, { t, fmt, car, from, to, cats, theme, all, files, tools }) {
  const images = files?.length ? await pageImages(files, tools) : []
  const X = t.exp
  const c = palette(theme)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const [fr, fb] = await Promise.all([fontData(regular), fontData(bold)])
  doc.addFileToVFS('Inter-Regular.ttf', fr); doc.addFont('Inter-Regular.ttf', 'Inter', 'normal')
  doc.addFileToVFS('Inter-Bold.ttf', fb); doc.addFont('Inter-Bold.ttf', 'Inter', 'bold')
  const W = 210, H = 297, M = 14, IW = W - 2 * M
  const clean = (s) => String(s).replace(/[  ]/g, ' ').replace(/−/g, '-')
  const text = (s, x, y, o = {}) => {
    doc.setFont('Inter', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 9); doc.setTextColor(...(o.color || c.ink))
    doc.text(clean(s), x, y, { align: o.align || 'left', baseline: 'alphabetic' })
  }
  const fit = (s, w, size) => {
    doc.setFont('Inter', 'normal'); doc.setFontSize(size)
    s = clean(s)
    if (doc.getTextWidth(s) <= w) return s
    while (s.length > 1 && doc.getTextWidth(`${s}…`) > w) s = s.slice(0, -1)
    return `${s.trimEnd()}…`
  }

  // header band
  doc.setFillColor(...c.accent); doc.rect(0, 0, W, 40, 'F')
  text('Garage', M, 15, { size: 11, bold: true, color: [255, 255, 255] })
  text(X.report, W - M, 15, { size: 9, color: [255, 255, 255], align: 'right' })
  text(`${car.make} ${car.name}`, M, 28, { size: 22, bold: true, color: [255, 255, 255] })
  const period = `${from ? fmt.date(from) : (rows[0] ? fmt.date(rows[0].date) : '')} – ${fmt.date(to || new Date())}`
  text([car.year, car.plate].filter(Boolean).join(", "), M, 35, { size: 9, color: [255, 255, 255] })
  text(period, W - M, 35, { size: 9, color: [255, 255, 255], align: 'right' })

  // summary
  const total = rows.reduce((a, e) => a + e.amount, 0)
  const fuel = rows.filter((e) => e.type === 'fuel')
  const litres = fuel.reduce((a, e) => a + (e.litres || 0), 0)
  const ids = new Set(rows.map((e) => e.id))
  const measured = fuelSeries(all || rows).filter((f) => ids.has(f.id) && f.cons != null)
  const odos = rows.filter((e) => e.odo).map((e) => e.odo)
  const dist = odos.length > 1 ? Math.max(...odos) - Math.min(...odos) : 0
  const cons = measured.length ? measured.reduce((a, f) => a + f.cons, 0) / measured.length : null
  const stats = [
    [X.total, fmt.money(total)], [X.entries, fmt.int(rows.length)],
    [X.distance, dist ? `${fmt.int(dist)} km` : '–'],
    fuel.length ? [X.avgCons, cons != null ? `${fmt.n1(cons)} l/100 km` : '–'] : [X.perEntry, rows.length ? fmt.money(total / rows.length) : '–'],
  ]
  let y = 50
  const bw = (IW - 9) / 4
  stats.forEach(([k, v], i) => {
    const x = M + i * (bw + 3)
    doc.setFillColor(...c.soft); doc.roundedRect(x, y, bw, 19, 2.5, 2.5, 'F')
    text(k, x + 4, y + 7, { size: 7.5, color: c.ink2 })
    text(v, x + 4, y + 14.5, { size: 12, bold: true })
  })
  y += 27

  // category split
  const byCat = CATS.filter((k) => cats.includes(k)).map((k) => [k, rows.filter((e) => e.cat === k).reduce((a, e) => a + e.amount, 0)]).filter(([, v]) => v > 0)
  if (total > 0) {
    let x = M
    byCat.forEach(([k, v], i) => {
      const w = Math.max(1.2, (v / total) * (IW - (byCat.length - 1) * 0.8))
      doc.setFillColor(...c[k]); doc.rect(x, y, w, 3.2, 'F'); x += w + 0.8
    })
    y += 8.5
    x = M
    byCat.forEach(([k, v]) => {
      doc.setFillColor(...c[k]); doc.roundedRect(x, y - 2.4, 2.6, 2.6, 0.6, 0.6, 'F')
      const label = `${t.cat[k]}  `
      text(label, x + 4, y, { size: 8, color: c.ink2 })
      const lw = doc.getTextWidth(clean(label))
      text(fmt.money(v), x + 4 + lw, y, { size: 8, bold: true })
      x += 4 + lw + doc.getTextWidth(clean(fmt.money(v))) + 7
    })
    y += 8
  }

  // spending by month
  const months = new Map()
  for (const e of rows) months.set(monthKey(e.date), (months.get(monthKey(e.date)) || 0) + e.amount)
  const keys = [...months.keys()].sort().slice(-24)
  if (keys.length > 1) {
    text(X.byMonth, M, y + 3, { size: 9, bold: true })
    y += 7
    const ch = 26, top = Math.max(...keys.map((k) => months.get(k)))
    const slot = IW / keys.length, bar = Math.min(9, slot * 0.62)
    doc.setDrawColor(...c.line); doc.setLineWidth(0.2); doc.line(M, y + ch, W - M, y + ch)
    keys.forEach((k, i) => {
      const h = Math.max(0.6, (months.get(k) / top) * (ch - 5))
      doc.setFillColor(...c.accent)
      doc.roundedRect(M + i * slot + (slot - bar) / 2, y + ch - h, bar, h, 0.8, 0.8, 'F')
      if (keys.length <= 14 || i % 2 === (keys.length - 1) % 2) text(k.endsWith('-01') ? k.slice(0, 4) : fmt.month(k), M + i * slot + slot / 2, y + ch + 4, { size: 6.5, color: c.ink2, align: 'center', bold: k.endsWith('-01') })
    })
    text(fmt.money(top), W - M, y + 2, { size: 6.5, color: c.ink2, align: 'right' })
    y += ch + 11
  }

  // table
  const C = X.cols
  const cols = [[C.date, 27, 'left'], [C.type, 36, 'left'], [C.details, 57, 'left'], [C.odo, 24, 'right'], [C.litres, 14, 'right'], [C.amount, 24, 'right']]
  const header = () => {
    doc.setFillColor(...c.soft); doc.rect(M, y, IW, 7.5, 'F')
    let x = M
    for (const [label, w, al] of cols) { text(label, al === 'right' ? x + w - 2 : x + 2, y + 5, { size: 7.5, bold: true, color: c.ink2, align: al }); x += w }
    y += 7.5
  }
  header()
  const RH = 7.4
  for (const e of [...rows].reverse()) {
    if (y + RH > H - 16) { doc.addPage(); y = 16; header() }
    const cells = [fmt.dmy(e.date), t.kind[e.kind], fit(details(e, t), 53, 8.5), e.odo ? fmt.int(e.odo) : '', e.litres > 0 ? `${e.litresEst ? '≈ ' : ''}${fmt.n1(e.litres)}` : '', fmt.money(e.amount)]
    let x = M
    doc.setFillColor(...c[e.cat]); doc.circle(x + 28.6, y + RH / 2 - 0.2, 0.9, 'F')
    cols.forEach(([, w, al], i) => {
      const pad = i === 1 ? 4 : 2
      text(cells[i], al === 'right' ? x + w - 2 : x + pad, y + RH / 2 + 1.1, { size: 8.5, align: al, bold: i === 5, color: i === 2 ? c.ink2 : c.ink })
      x += w
    })
    doc.setDrawColor(...c.line); doc.setLineWidth(0.15); doc.line(M, y + RH, W - M, y + RH)
    y += RH
  }
  if (y + 10 > H - 16) { doc.addPage(); y = 16 }
  text(X.total, M + 2, y + 6.5, { size: 9, bold: true })
  text(fmt.money(total), W - M - 2, y + 6.5, { size: 10, bold: true, align: 'right' })
  if (litres) text(`${fmt.n1(litres)} l`, M + 27 + 36 + 57 + 24 + 14 - 2, y + 6.5, { size: 8.5, align: 'right', color: c.ink2 })

  if (images.length) {
    const byId = new Map(rows.map((e) => [e.id, e]))
    for (const im of images) {
      doc.addPage()
      const e = byId.get(im.f.entryId)
      text(t.more.attachments, M, 16, { size: 9, bold: true, color: c.ink2 })
      text(`${fmt.dmy(e.date)}, ${t.kind[e.kind]}, ${fmt.money(e.amount)}`, M, 23, { size: 12, bold: true })
      text(fit(`${im.f.name}${im.page ? `, ${im.page}` : ''}`, IW, 8), M, 28.5, { size: 8, color: c.ink2 })
      const maxW = IW, maxH = H - 34 - 18, k = Math.min(maxW / im.size[0], maxH / im.size[1])
      doc.addImage(im.url, 'JPEG', M, 34, im.size[0] * k, im.size[1] * k, undefined, 'FAST')
    }
  }
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    text(X.footer(fmt.date(new Date())), M, H - 8, { size: 7, color: c.ink2 })
    text(`${p} / ${pages}`, W - M, H - 8, { size: 7, color: c.ink2, align: 'right' })
  }
  return doc.output('blob')
}
