// Accounts and cloud storage (Supabase). Used only by the hosted app; the review preview keeps demo data.
// The address and the publishable key below are public by design: the database itself only lets a
// signed-in account reach its own rows and files.
import { createClient } from '@supabase/supabase-js'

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
  id: r.id, type: r.type, kind: r.kind, cat: r.cat, date: r.date, amount: +r.amount, odo: r.odo ?? undefined,
  litres: r.litres != null ? +r.litres : undefined, full: r.full_tank ?? undefined, station: r.station || '',
  workshop: r.workshop || '', note: r.note || '', tag: r.tag || undefined,
  loc: r.lat != null ? { lat: r.lat, lng: r.lng, src: r.loc_src || 'manual' } : undefined,
})
const carFrom = (r) => ({ id: r.id, name: r.name, make: r.make || '', year: r.year, plate: r.plate || '', fuelType: r.fuel_type, tank: +r.tank, startOdo: r.start_odo, photoPath: r.photo_path, entries: [] })
const carTo = (c) => ({ name: c.name, make: c.make || '', year: c.year || null, plate: c.plate || '', fuel_type: c.fuelType || 'petrol', tank: c.tank || 50, start_odo: c.startOdo || 0 })

export function makeApi(user) {
  const uid = user.id
  return {
    user,
    async loadAll() {
      const [cars, entries, files, profile] = await Promise.all([
        ok(sb.from('cars').select('*').order('created_at')),
        ok(sb.from('entries').select('*').order('date')),
        ok(sb.from('files').select('*').order('created_at')),
        ok(sb.from('profiles').select('settings').eq('id', uid).maybeSingle()),
      ])
      const added = {}
      for (const r of entries) (added[r.car_id] ||= []).push(fromRow(r))
      return {
        cars: cars.map(carFrom), added, settings: profile?.settings || {},
        files: files.map((f) => ({ id: f.id, entryId: f.ref, name: f.name, kind: f.kind, pages: f.pages, size: f.size, path: f.path, thumb: f.thumb, carId: f.car_id })),
      }
    },
    saveSettings: (settings) => ok(sb.from('profiles').upsert({ id: uid, settings, updated_at: new Date().toISOString() })),
    addCar: async (c) => carFrom(await ok(sb.from('cars').insert(carTo(c)).select().single())),
    updateCar: (id, c) => ok(sb.from('cars').update(carTo(c)).eq('id', id)),
    async deleteCar(id, files) {
      const paths = files.map((f) => f.path).filter(Boolean)
      if (paths.length) await ok(sb.storage.from('files').remove(paths))
      await ok(sb.from('cars').delete().eq('id', id))
    },
    insertEntries: (carId, list) => ok(sb.from('entries').insert(list.map((e) => ({ id: e.id, car_id: carId, ...toRow(e) })))),
    updateEntry: (e) => ok(sb.from('entries').update(toRow(e)).eq('id', e.id)),
    deleteEntry: (id) => ok(sb.from('entries').delete().eq('id', id)),
    async uploadFile(rec, carId) {
      const path = `${uid}/${rec.id}`
      await ok(sb.storage.from('files').upload(path, rec.blob, { contentType: rec.kind === 'pdf' ? 'application/pdf' : 'image/jpeg', upsert: true }))
      await ok(sb.from('files').insert({ id: rec.id, car_id: carId, ref: rec.entryId, name: rec.name, kind: rec.kind, pages: rec.pages ?? null, size: rec.size ?? null, path, thumb: rec.thumb ?? null }))
      return path
    },
    async deleteFiles(list) {
      const paths = list.map((f) => f.path || `${uid}/${f.id}`)
      if (paths.length) await ok(sb.storage.from('files').remove(paths))
      await ok(sb.from('files').delete().in('id', list.map((f) => f.id)))
    },
    download: (path) => ok(sb.storage.from('files').download(path)),
    async setCarPhoto(carId, dataUrl) {
      const path = `${uid}/car-${carId}`
      const blob = await (await fetch(dataUrl)).blob()
      await ok(sb.storage.from('files').upload(path, blob, { contentType: 'image/jpeg', upsert: true }))
      await ok(sb.from('cars').update({ photo_path: path }).eq('id', carId))
    },
    signOut: () => sb.auth.signOut(),
  }
}
