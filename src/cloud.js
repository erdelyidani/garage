// Accounts and cloud storage (Supabase). Used only by the hosted app; the review preview keeps demo data.
// The address and the publishable key below are public by design: the database itself only lets a
// signed-in account reach its own rows and files.
import { createClient } from '@supabase/supabase-js'
import * as local from './files.js'

const URL = 'https://lxnhhkweucwmgbvulifs.supabase.co'
const KEY = 'sb_publishable_gY797r3I8NLMTXJscJ__fA_r0IsOcBX'

export const HOSTED = location.hostname.endsWith('github.io') || location.hostname === 'localhost' || location.hostname === '127.0.0.1'
export const sb = HOSTED ? createClient(URL, KEY) : null
export const HOME_URL = location.origin + location.pathname

const ok = async (q) => { const { data, error } = await q; if (error) throw error; return data }

const toRow = (e) => ({
  type: e.type || 'fuel', kind: e.kind || 'fuel', cat: e.cat || 'fuel', date: e.date, amount: e.amount,
  odo: e.odo ?? null, litres: e.litres ?? null, full_tank: e.full ?? null, station: e.station || null,
  workshop: e.workshop || null, note: e.note || null, tag: e.tag || null,
  lat: e.loc?.lat ?? null, lng: e.loc?.lng ?? null, loc_src: e.loc?.src ?? null,
})
const fromRow = (r) => ({
  id: r.id, by: r.owner, type: r.type, kind: r.kind, cat: r.cat, date: r.date, amount: +r.amount, odo: r.odo ?? undefined,
  litres: r.litres != null ? +r.litres : undefined, full: r.full_tank ?? undefined, station: r.station || '',
  workshop: r.workshop || '', note: r.note || '', tag: r.tag || undefined,
  loc: r.lat != null ? { lat: r.lat, lng: r.lng, src: r.loc_src || 'manual' } : undefined,
})
const carFrom = (r) => ({ ownerId: r.owner, id: r.id, name: r.name, make: r.make || '', year: r.year, plate: r.plate || '', fuelType: r.fuel_type, tank: +r.tank, startOdo: r.start_odo, photoPath: r.photo_path, entries: [] })
const carTo = (c) => ({ name: c.name, make: c.make || '', year: c.year || null, plate: c.plate || '', fuel_type: c.fuelType || 'petrol', tank: c.tank || 50, start_odo: c.startOdo || 0 })

export const isOffline = (e) => !navigator.onLine || /fetch|network|load failed/i.test(`${e?.message || ''}`)
const cacheKey = (uid) => `garage.cache.${uid}`
export const readCache = (uid) => { try { return JSON.parse(localStorage.getItem(cacheKey(uid)) || 'null') } catch { return null } }
export const writeCache = (uid, data) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify(data)) } catch { /* cache is optional */ } }

// One request returns at most 1000 rows, so long logs are read page by page. The id is a tie-breaker
// that keeps the order stable between pages.
async function allRows(table, order) {
  const size = 1000, out = []
  for (let from = 0; from < 200000; from += size) {
    const page = await ok(sb.from(table).select('*').order(order).order('id').range(from, from + size - 1))
    out.push(...(page || []))
    if (!page || page.length !== size) break   // a short page is the last one; a longer one means paging was ignored
  }
  return out
}

export function makeApi(user) {
  const uid = user.id
  const raw = {
    user,
    async loadAll() {
      const [cars, entries, files, profile] = await Promise.all([
        ok(sb.from('cars').select('*').order('created_at')),
        allRows('entries', 'date'),
        allRows('files', 'created_at'),
        ok(sb.from('profiles').select('settings').eq('id', uid).maybeSingle()),
      ])
      const added = {}
      for (const r of entries) (added[r.car_id] ||= []).push(fromRow(r))
      // Shared cars need the sharing add-on in the database. Without it everything else still works.
      const people = await raw.people().catch(() => [])
      return {
        cars: cars.map(carFrom).map((c) => ({ ...c, shared: c.ownerId !== uid })), added, people, settings: profile?.settings || {},
        files: files.map((f) => ({ id: f.id, entryId: f.ref, name: f.name, kind: f.kind, pages: f.pages, size: f.size, path: f.path, thumb: f.thumb, carId: f.car_id })),
      }
    },
    people: () => ok(sb.rpc('garage_people')).then((rows) => (rows || []).map((r) => ({ carId: r.car_id, id: r.user_id, email: r.email, owner: r.is_owner }))),
    shareCar: (carId, email) => ok(sb.rpc('share_car', { p_car: carId, p_email: email })),
    unshareCar: (carId, userId) => ok(sb.from('car_members').delete().eq('car_id', carId).eq('user_id', userId)),
    bookLinks: (carId) => ok(sb.from('car_shares').select('token, with_cost').eq('car_id', carId)),
    addBookLink: (carId, withCost) => ok(sb.from('car_shares').insert({ car_id: carId, with_cost: withCost }).select('token, with_cost').single()),
    dropBookLink: (token) => ok(sb.from('car_shares').delete().eq('token', token)),
    saveSettings: (settings) => ok(sb.from('profiles').upsert({ id: uid, settings, updated_at: new Date().toISOString() })),
    addCar: (c) => ok(sb.from('cars').upsert({ id: c.id, ...carTo(c) })),
    updateCar: (id, c) => ok(sb.from('cars').update(carTo(c)).eq('id', id)),
    async deleteCar(id, files) {
      const paths = files.map((f) => f.path).filter(Boolean)
      if (paths.length) await ok(sb.storage.from('files').remove(paths))
      await ok(sb.from('cars').delete().eq('id', id))
    },
    insertEntries: (carId, list) => ok(sb.from('entries').upsert(list.map((e) => ({ id: e.id, car_id: carId, ...toRow(e) })))),
    updateEntry: (e) => ok(sb.from('entries').update(toRow(e)).eq('id', e.id)),
    deleteEntry: (id) => ok(sb.from('entries').delete().eq('id', id)),
    async uploadFile(rec, carId) {
      const path = `${uid}/${rec.id}`
      await ok(sb.storage.from('files').upload(path, rec.blob, { contentType: rec.kind === 'pdf' ? 'application/pdf' : 'image/jpeg', upsert: true }))
      await ok(sb.from('files').upsert({ id: rec.id, car_id: carId, ref: rec.entryId, name: rec.name, kind: rec.kind, pages: rec.pages ?? null, size: rec.size ?? null, path, thumb: rec.thumb ?? null }))
      return path
    },
    async deleteFiles(list) {
      const paths = list.map((f) => f.path || `${uid}/${f.id}`)
      if (paths.length) await ok(sb.storage.from('files').remove(paths))
      await ok(sb.from('files').delete().in('id', list.map((f) => f.id)))
    },
    download: (path) => ok(sb.storage.from('files').download(path)),
    avatarPath: `${uid}/avatar`,
    async setAvatar(dataUrl) {
      if (!dataUrl) return ok(sb.storage.from('files').remove([`${uid}/avatar`]))
      const blob = await (await fetch(dataUrl)).blob()
      await ok(sb.storage.from('files').upload(`${uid}/avatar`, blob, { contentType: 'image/jpeg', upsert: true }))
    },
    async setCarPhoto(carId, dataUrl) {
      const path = `${uid}/car-${carId}`
      const blob = await (await fetch(dataUrl)).blob()
      await ok(sb.storage.from('files').upload(path, blob, { contentType: 'image/jpeg', upsert: true }))
      await ok(sb.from('cars').update({ photo_path: path }).eq('id', carId))
    },
    changePassword: (password) => ok(sb.auth.updateUser({ password })),
    async deleteAccount(paths) {
      for (let i = 0; i < paths.length; i += 100) await ok(sb.storage.from('files').remove(paths.slice(i, i + 100)))
      await ok(sb.rpc('delete_my_account'))
      try { localStorage.removeItem(cacheKey(uid)); localStorage.removeItem(qKey) } catch { /* nothing cached */ }
      await sb.auth.signOut()
    },
    signOut: () => sb.auth.signOut(),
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
    ...raw,
    saveSettings: via('saveSettings'), addCar: via('addCar'), updateCar: via('updateCar'),
    insertEntries: via('insertEntries'), updateEntry: via('updateEntry'), deleteEntry: via('deleteEntry'), deleteFiles: via('deleteFiles'),
    uploadFile: (rec, carId) => send({ t: 'uploadFile', rec, carId }),
    pending: () => queue.length,
    onPending: (fn) => { watchers.add(fn); return () => watchers.delete(fn) },
    flush,
  }
}

// The public, read-only service book behind a share link. No account needed.
export const serviceBook = (token) => ok(sb.rpc('service_book', { p_token: token }))
export const bookUrl = (token) => `${HOME_URL}#book=${token}`
