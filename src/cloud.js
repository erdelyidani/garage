// Accounts and cloud storage (Firebase). Used only by the hosted app; the review preview keeps demo data.
// The database is read and written through the "lite" client: plain requests, no hidden queue of its own.
// The outbox below decides what happens without a connection.
import { initializeApp } from 'firebase/app'
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, updatePassword, deleteUser, signOut as fbSignOut,
} from 'firebase/auth'
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, query, where, arrayUnion, arrayRemove, deleteField, Bytes } from 'firebase/firestore/lite'
import * as local from './files.js'
import { FIREBASE } from './fbconfig.js'

export const HOSTED = location.hostname.endsWith('github.io') || location.hostname === 'localhost' || location.hostname === '127.0.0.1'
export const HOME_URL = location.origin + location.pathname
const EMU = import.meta.env.VITE_FB_EMU   // tests only: address of a local sign-in emulator
const app = HOSTED ? initializeApp(EMU ? { apiKey: 'test', projectId: 'demo-garage', authDomain: 'localhost' } : FIREBASE) : null
const auth = app && getAuth(app)
const db = app && getFirestore(app)
if (auth && EMU) connectAuthEmulator(auth, EMU, { disableWarnings: true })

const err = (code) => Object.assign(new Error(code), { code })
export const isOffline = (e) => !navigator.onLine || /fetch|network|load failed|unavailable|offline/i.test(`${e?.message || ''} ${e?.code || ''}`)
const cacheKey = (uid) => `garage.cache.${uid}`
export const readCache = (uid) => { try { return JSON.parse(localStorage.getItem(cacheKey(uid)) || 'null') } catch { return null } }
export const writeCache = (uid, data) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify(data)) } catch { /* cache is optional */ } }

// ---------- sign-in ----------
// An account whose address is not confirmed yet counts as signed out.
export const watchUser = (cb) => onAuthStateChanged(auth, (u) => cb(u?.emailVerified ? { id: u.uid, email: (u.email || '').toLowerCase() } : null))
export const setAuthLang = (lang) => { if (auth) auth.languageCode = lang }
export async function signIn(email, password) {
  const { user } = await signInWithEmailAndPassword(auth, email, password)
  if (user.emailVerified) return
  await sendEmailVerification(user, { url: HOME_URL }).catch(() => {})
  await fbSignOut(auth)
  throw err('not confirmed')
}
export async function signUp(email, password) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password)
  try { await sendEmailVerification(user, { url: HOME_URL }) } finally { await fbSignOut(auth) }
}
export const resetPassword = (email) => sendPasswordResetEmail(auth, email, { url: HOME_URL })
export const signOut = () => fbSignOut(auth)
// Firebase only changes a password or removes an account shortly after signing in.
const needFresh = () => { if (Date.now() - new Date(auth.currentUser.metadata.lastSignInTime).getTime() > 4 * 60000) throw err('auth/requires-recent-login') }

// ---------- records ----------
const toRow = (e) => ({
  type: e.type || 'fuel', kind: e.kind || 'fuel', cat: e.cat || 'fuel', date: e.date, amount: +e.amount || 0,
  odo: e.odo ?? null, litres: e.litres ?? null, full_tank: e.full ?? null, station: e.station || null,
  workshop: e.workshop || null, note: e.note || null, tag: e.tag || null,
  lat: e.loc?.lat ?? null, lng: e.loc?.lng ?? null, loc_src: e.loc?.src ?? null,
})
const fromRow = (id, r) => ({
  id, by: r.owner, type: r.type, kind: r.kind, cat: r.cat, date: r.date, amount: +r.amount, odo: r.odo ?? undefined,
  litres: r.litres != null ? +r.litres : undefined, full: r.full_tank ?? undefined, station: r.station || '',
  workshop: r.workshop || '', note: r.note || '', tag: r.tag || undefined,
  loc: r.lat != null ? { lat: r.lat, lng: r.lng, src: r.loc_src || 'manual' } : undefined,
})
const carFrom = (id, r) => ({ ownerId: r.owner, id, name: r.name, make: r.make || '', year: r.year, plate: r.plate || '', fuelType: r.fuel_type, tank: +r.tank, startOdo: r.start_odo, photoPath: r.photo_path || null, entries: [] })
const carTo = (c) => ({ name: c.name, make: c.make || '', year: c.year || null, plate: c.plate || '', fuel_type: c.fuelType || 'petrol', tank: c.tank || 50, start_odo: c.startOdo || 0 })
const at = (...p) => doc(db, ...p)
const all = async (q) => (await getDocs(q)).docs
async function inBatches(list, step, size = 400) {
  for (let i = 0; i < list.length; i += size) {
    const b = writeBatch(db)
    list.slice(i, i + size).forEach((x) => step(b, x))
    await b.commit()
  }
}

// ---------- photos and PDFs ----------
// One document holds at most 1 MiB, so a file is stored in pieces: <path>.0, <path>.1 and so on.
const PIECE = 900 * 1024
async function putBlob(path, blob, uid) {
  const bytes = new Uint8Array(await blob.arrayBuffer()), of = Math.max(1, Math.ceil(bytes.length / PIECE))
  // The first piece goes last: while it is missing, an interrupted upload does not look like a finished one.
  for (let n = of - 1; n >= 0; n--) await setDoc(doc(db, `${path}.${n}`), { owner: uid, n, of, mime: blob.type || 'application/octet-stream', data: Bytes.fromUint8Array(bytes.subarray(n * PIECE, (n + 1) * PIECE)) })
}
async function getBlob(path) {
  const first = await getDoc(doc(db, `${path}.0`))
  if (!first.exists()) throw err('not-found')
  const { of, mime } = first.data()
  const rest = await Promise.all(Array.from({ length: of - 1 }, (_, i) => getDoc(doc(db, `${path}.${i + 1}`))))
  if (rest.some((d) => !d.exists())) throw err('not-found')
  return new Blob([first, ...rest].map((d) => d.data().data.toUint8Array()), { type: mime })
}
async function dropBlob(path) {
  const first = await getDoc(doc(db, `${path}.0`))
  const of = first.exists() ? first.data().of : 1
  for (let n = 0; n < of; n++) await deleteDoc(doc(db, `${path}.${n}`))
}

export function makeApi(user) {
  const uid = user.id
  let links = []   // this account's service-book links, kept up to date below
  const bookOf = (car, entries, withCost) => ({
    car: { name: car.name, make: car.make || '', year: car.year || null }, with_cost: !!withCost,
    entries: entries.filter((e) => e.cat === 'maint').sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((e) => ({ date: e.date, kind: e.kind, odo: e.odo ?? null, workshop: e.workshop || null, note: e.note || null, ...(withCost ? { amount: +e.amount } : {}) })),
  })
  const readEntries = async (carId) => (await all(collection(db, 'cars', carId, 'entries'))).map((d) => fromRow(d.id, d.data())).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1))
  // A link shows a copy of the maintenance history. Whenever the owner's app changes or reloads the log, the copy follows.
  const refreshBooks = async (carId, car, entries) => {
    for (const l of links.filter((x) => x.car_id === carId)) {
      const book = JSON.stringify(bookOf(car, entries, l.with_cost))
      if (book === l.book) continue
      await updateDoc(at('shares', l.token), { book })
      l.book = book
    }
  }
  const timers = {}
  const touched = (carId) => {
    if (!links.some((l) => l.car_id === carId)) return
    clearTimeout(timers[carId])
    timers[carId] = setTimeout(async () => {
      try { const c = await getDoc(at('cars', carId)); await refreshBooks(carId, c.data(), await readEntries(carId)) } catch { /* the next load brings it up to date */ }
    }, 2500)
  }
  const raw = {
    user,
    filePath: (carId, id) => `cars/${carId}/blobs/${id}`,
    async loadAll() {
      const [carDocs, me, shares] = await Promise.all([
        all(query(collection(db, 'cars'), where('members', 'array-contains', uid))),
        getDoc(at('users', uid)),
        all(query(collection(db, 'shares'), where('owner', '==', uid))),
      ])
      links = shares.map((d) => ({ token: d.id, ...d.data() }))
      // First visit: make the account findable for sharing.
      if (!me.exists()) await setDoc(at('users', uid), { settings: '{}', email: user.email })
      if (!me.exists() || !me.data().listed) { await setDoc(at('people', user.email), { uid }); await updateDoc(at('users', uid), { listed: true }) }
      carDocs.sort((a, b) => (a.data().created || 0) - (b.data().created || 0))
      const added = {}, files = [], people = []
      await Promise.all(carDocs.map(async (c) => {
        const [entries, fs] = await Promise.all([readEntries(c.id), all(collection(db, 'cars', c.id, 'files'))])
        added[c.id] = entries
        fs.forEach((d) => { const f = d.data(); files.push({ id: d.id, entryId: f.ref, name: f.name, kind: f.kind, pages: f.pages, size: f.size, path: raw.filePath(c.id, d.id), thumb: f.thumb, carId: c.id, at: f.created || 0 }) })
        const r = c.data()
        Object.entries(r.people || {}).forEach(([id, email]) => people.push({ carId: c.id, id, email, owner: id === r.owner }))
        if (r.owner === uid) refreshBooks(c.id, r, entries).catch(() => { /* tried again at the next load */ })
      }))
      files.sort((a, b) => a.at - b.at)
      const d = me.exists() ? me.data() : {}
      return {
        cars: carDocs.map((c) => carFrom(c.id, c.data())).map((c) => ({ ...c, shared: c.ownerId !== uid })),
        added, people, files, settings: JSON.parse(d.settings || '{}'), moving: d.moving,   // true: a copy was interrupted, false: decided, missing: not asked yet
      }
    },
    async people() {
      const out = []
      for (const c of await all(query(collection(db, 'cars'), where('members', 'array-contains', uid)))) Object.entries(c.data().people || {}).forEach(([id, email]) => out.push({ carId: c.id, id, email, owner: id === c.data().owner }))
      return out
    },
    async shareCar(carId, email) {
      const to = email.trim().toLowerCase()
      if (to === user.email) throw err('self')
      const p = await getDoc(at('people', to))
      if (!p.exists()) throw err('no_such_user')
      await updateDoc(at('cars', carId), { members: arrayUnion(p.data().uid), [`people.${p.data().uid}`]: to })
    },
    unshareCar: (carId, userId) => updateDoc(at('cars', carId), { members: arrayRemove(userId), [`people.${userId}`]: deleteField() }),
    bookLinks: async (carId) => links.filter((l) => l.car_id === carId).map(({ token, with_cost }) => ({ token, with_cost })),
    async addBookLink(carId, withCost, token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')) {
      const car = (await getDoc(at('cars', carId))).data()
      const l = { car_id: carId, with_cost: !!withCost, book: JSON.stringify(bookOf(car, await readEntries(carId), withCost)) }
      await setDoc(at('shares', token), { owner: uid, ...l })
      links = [...links.filter((x) => x.token !== token), { token, ...l }]
      return { token, with_cost: !!withCost }
    },
    async dropBookLink(token) { await deleteDoc(at('shares', token)); links = links.filter((l) => l.token !== token) },
    // Kept as text: settings hold nested lists, which a document field cannot.
    saveSettings: (settings) => setDoc(at('users', uid), { settings: JSON.stringify(settings) }, { merge: true }),
    setMoving: (moving) => setDoc(at('users', uid), { moving }, { merge: true }),
    addCar: (c) => setDoc(at('cars', c.id), { ...carTo(c), owner: uid, members: [uid], people: { [uid]: user.email }, created: c.created || Date.now(), photo_path: c.photoPath || null }),
    async updateCar(id, c) { await updateDoc(at('cars', id), carTo(c)); touched(id) },
    async deleteCar(id) {
      for (const l of links.filter((x) => x.car_id === id)) await raw.dropBookLink(l.token)
      // The car itself goes last: the rules look at it to decide who may delete the rest.
      for (const part of ['entries', 'files']) await inBatches(await all(collection(db, 'cars', id, part)), (b, d) => b.delete(d.ref))
      for (const d of await all(collection(db, 'cars', id, 'blobs'))) await deleteDoc(d.ref)
      await deleteDoc(at('cars', id))
    },
    async insertEntries(carId, list) { await inBatches(list, (b, e) => b.set(at('cars', carId, 'entries', e.id), { ...toRow(e), owner: e.by || uid })); touched(carId) },
    async updateEntry(e, carId) { await updateDoc(at('cars', carId, 'entries', e.id), toRow(e)); touched(carId) },
    async deleteEntry(id, carId) { await deleteDoc(at('cars', carId, 'entries', id)); touched(carId) },
    async uploadFile(rec, carId) {
      await putBlob(raw.filePath(carId, rec.id), rec.blob, uid)
      await setDoc(at('cars', carId, 'files', rec.id), { owner: uid, ref: rec.entryId, name: rec.name, kind: rec.kind, pages: rec.pages ?? null, size: rec.size ?? null, thumb: rec.thumb ?? null, created: rec.added || Date.now() })
    },
    async deleteFiles(list) {
      for (const f of list) { await dropBlob(f.path); await deleteDoc(doc(db, f.path.replace('/blobs/', '/files/'))) }
    },
    download: (path) => getBlob(path),
    avatarPath: `users/${uid}/blobs/avatar`,
    async setAvatar(dataUrl) {
      if (!dataUrl) return dropBlob(raw.avatarPath)
      await putBlob(raw.avatarPath, await (await fetch(dataUrl)).blob(), uid)
    },
    async setCarPhoto(carId, dataUrl) {
      const path = raw.filePath(carId, 'photo')
      await putBlob(path, await (await fetch(dataUrl)).blob(), uid)
      await updateDoc(at('cars', carId), { photo_path: path })
    },
    async changePassword(password) { needFresh(); await updatePassword(auth.currentUser, password) },
    async deleteAccount() {
      needFresh()   // before anything is removed, so that a refusal leaves everything in place
      for (const c of await all(query(collection(db, 'cars'), where('members', 'array-contains', uid)))) await (c.data().owner === uid ? raw.deleteCar(c.id) : raw.unshareCar(c.id, uid))
      await dropBlob(raw.avatarPath)
      await deleteDoc(at('people', user.email))
      await deleteDoc(at('users', uid))
      try { localStorage.removeItem(cacheKey(uid)); localStorage.removeItem(`garage.outbox.${uid}`) } catch { /* nothing cached */ }
      await deleteUser(auth.currentUser)
    },
    signOut,
  }

  // Outbox: a change made without a connection waits here and is sent, in order, once the connection is back.
  const qKey = `garage.outbox.${uid}`
  let queue = []
  try { queue = JSON.parse(localStorage.getItem(qKey) || '[]') } catch { /* start empty */ }
  const watchers = new Set()
  const persist = () => { try { localStorage.setItem(qKey, JSON.stringify(queue)) } catch { /* kept in memory */ } watchers.forEach((fn) => fn(queue.length)) }
  const exec = async (op) => {
    if (op.t === 'uploadFile') {
      const rec = op.rec.blob ? op.rec : { ...op.rec, blob: (await local.getOne(op.rec.id))?.blob }
      if (!rec.blob) return
      await raw.uploadFile(rec, op.carId)
      await local.remove(rec.id)
      return
    }
    return raw[op.t](...op.args)
  }
  const enqueue = async (op) => {
    if (op.t === 'saveSettings') queue = queue.filter((o) => o.t !== 'saveSettings')
    if (op.t === 'uploadFile') { await local.put(op.rec); op = { ...op, rec: { ...op.rec, blob: undefined } } }
    queue.push(op); persist()
  }
  let flushing = false
  const flush = async () => {
    if (flushing || !queue.length) return
    flushing = true
    while (queue.length) {
      try { await exec(queue[0]) } catch (e) { if (isOffline(e)) break }
      queue.shift(); persist()
    }
    flushing = false
  }
  const send = async (op) => {
    if (queue.length) { await enqueue(op); flush(); return 'queued' }
    try { await exec(op); return 'done' } catch (e) { if (!isOffline(e)) throw e; await enqueue(op); return 'queued' }
  }
  addEventListener('online', flush)
  setTimeout(flush, 1500)
  const via = (t) => (...args) => send({ t, args })
  return {
    ...raw, raw,
    saveSettings: via('saveSettings'), addCar: via('addCar'), updateCar: via('updateCar'),
    insertEntries: via('insertEntries'), updateEntry: via('updateEntry'), deleteEntry: via('deleteEntry'), deleteFiles: via('deleteFiles'),
    uploadFile: (rec, carId) => send({ t: 'uploadFile', rec, carId }),
    pending: () => queue.length,
    onPending: (fn) => { watchers.add(fn); return () => watchers.delete(fn) },
    flush,
  }
}

// The public, read-only service book behind a share link. No account needed.
export async function serviceBook(token) {
  const d = await getDoc(at('shares', token))
  return d.exists() ? JSON.parse(d.data().book) : null
}
export const bookUrl = (token) => `${HOME_URL}#book=${token}`
