// Attachments (photos and PDFs) for log entries.
// In this preview they are kept in the browser's IndexedDB; with Supabase they move to its
// private storage bucket, and only `listAll`, `put` and `remove` change.
import * as pdfjs from 'pdfjs-dist'
import { gps as readGps } from 'exifr'
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs'

// PDFs are parsed on the main thread: receipts and invoices are small, and this works in every
// context (installed app, sandboxed preview) without needing a separate worker file.
globalThis.pdfjsWorker = pdfWorker

import { newId } from './data.js'

// Files stored in the cloud are fetched the first time they are opened, then kept for the visit.
let downloader = null
export const setDownloader = (fn) => { downloader = fn }
export async function blobOf(a) {
  // A file added while offline is still waiting on this device; otherwise it comes from the account.
  if (!a.blob) a.blob = (await getOne(a.id).catch(() => null))?.blob
  if (!a.blob && a.path && downloader) a.blob = await downloader(a.path)
  return a.blob
}

export const MAX_BYTES = 15 * 1024 * 1024
const mem = new Map()
let dbp

function db() {
  return (dbp ||= new Promise((res, rej) => {
    try {
      const r = indexedDB.open('garage-files', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('att', { keyPath: 'id' })
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    } catch (e) { rej(e) }
  }))
}
async function tx(mode, fn) {
  const d = await db()
  return new Promise((res, rej) => {
    const t = d.transaction('att', mode)
    const req = fn(t.objectStore('att'))
    t.oncomplete = () => res(req.result)
    t.onerror = () => rej(t.error)
    t.onabort = () => rej(t.error)
  })
}
export async function getOne(id) { try { return await tx('readonly', (s) => s.get(id)) } catch { return mem.get(id) } }
export async function listAll() { try { return await tx('readonly', (s) => s.getAll()) } catch { return [...mem.values()] } }
export async function put(a) { mem.set(a.id, a); try { await tx('readwrite', (s) => s.put(a)) } catch { /* kept in memory for this visit */ } }
export async function remove(id) { mem.delete(id); try { await tx('readwrite', (s) => s.delete(id)) } catch { /* nothing stored */ } }

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
export async function openPdf(blob) {
  return withTimeout(pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise, 12000)
}
export async function renderPage(doc, n, cssWidth, canvas) {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const vp = page.getViewport({ scale: (cssWidth / base.width) * Math.min(2, devicePixelRatio || 1) })
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height)
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise
}

function loadImage(file) {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = rej
    img.src = URL.createObjectURL(file)
  })
}
function draw(img, max) {
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c
}

// Turns a picked file into an attachment record: photos are scaled down, PDFs get a first-page thumbnail.
export async function prepare(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  const isImg = file.type.startsWith('image/')
  if (!isPdf && !isImg) return { error: 'type', name: file.name }
  if (file.size > MAX_BYTES) return { error: 'size', name: file.name }
  const rec = { id: newId(), name: file.name, kind: isPdf ? 'pdf' : 'image', added: Date.now() }
  if (isImg) {
    // Read where the photo was taken before it is re-encoded: scaling it down drops that information.
    try { const g = await readGps(file); if (g && Number.isFinite(g.latitude) && Number.isFinite(g.longitude)) rec.gps = { lat: g.latitude, lng: g.longitude } } catch { /* no location in this photo */ }
    const img = await loadImage(file)
    rec.blob = await new Promise((r) => draw(img, 2000).toBlob(r, 'image/jpeg', 0.85))
    rec.thumb = draw(img, 240).toDataURL('image/jpeg', 0.75)
    URL.revokeObjectURL(img.src)
  } else {
    rec.blob = file.slice(0, file.size, 'application/pdf')
    try {
      const doc = await openPdf(rec.blob)
      rec.pages = doc.numPages
      const c = document.createElement('canvas')
      await renderPage(doc, 1, 120, c)
      rec.thumb = c.toDataURL('image/jpeg', 0.75)
    } catch { /* no thumbnail: the file is still attached */ }
  }
  rec.size = rec.blob.size
  return rec
}
