// Reads a garage from the previous home of the data (Supabase), once, when it is copied over. It never writes there.
import { createClient } from '@supabase/supabase-js'
import * as local from './files.js'

const ok = async (q) => { const { data, error } = await q; if (error) throw error; return data }
const entryFrom = (r) => ({
  id: r.id, type: r.type, kind: r.kind, cat: r.cat, date: r.date, amount: +r.amount, odo: r.odo ?? undefined,
  litres: r.litres != null ? +r.litres : undefined, full: r.full_tank ?? undefined, station: r.station || '',
  workshop: r.workshop || '', note: r.note || '', tag: r.tag || undefined,
  loc: r.lat != null ? { lat: r.lat, lng: r.lng, src: r.loc_src || 'manual' } : undefined,
})

export async function openOld(email, password) {
  const sb = createClient('https://lxnhhkweucwmgbvulifs.supabase.co', 'sb_publishable_gY797r3I8NLMTXJscJ__fA_r0IsOcBX', { auth: { persistSession: false, autoRefreshToken: false } })
  const { user } = await ok(sb.auth.signInWithPassword({ email, password }))
  const rows = async (table, order) => {
    const out = []
    for (let from = 0; ; from += 1000) {
      const page = await ok(sb.from(table).select('*').order(order).order('id').range(from, from + 999))
      out.push(...page)
      if (page.length < 1000) return out
    }
  }
  const [cars, entryRows, fileRows, profile, links] = await Promise.all([
    ok(sb.from('cars').select('*').eq('owner', user.id).order('created_at')), rows('entries', 'date'), rows('files', 'created_at'),
    ok(sb.from('profiles').select('settings').eq('id', user.id).maybeSingle()),
    ok(sb.from('car_shares').select('token, car_id, with_cost').eq('owner', user.id)).catch(() => []),
  ])
  const mine = new Set(cars.map((c) => c.id))
  const entries = new Map(entryRows.filter((r) => mine.has(r.car_id)).map((r) => [r.id, { carId: r.car_id, e: entryFrom(r) }]))
  const files = new Map(fileRows.filter((r) => mine.has(r.car_id)).map((r) => [r.id, { carId: r.car_id, path: r.path, rec: { id: r.id, entryId: r.ref, name: r.name, kind: r.kind, pages: r.pages, size: r.size, thumb: r.thumb, added: Date.parse(r.created_at) } }]))
  let settings = profile?.settings || {}

  // Changes made on this device while the old database was not reachable were never sent. They come along too.
  let waiting = []
  try { waiting = JSON.parse(localStorage.getItem(`garage.outbox.${user.id}`) || '[]') } catch { /* nothing waiting */ }
  for (const op of waiting) {
    const [a, b] = op.args || []
    if (op.t === 'addCar' && !mine.has(a.id)) { mine.add(a.id); cars.push({ id: a.id, extra: a }) }
    else if (op.t === 'updateCar') { const c = cars.find((x) => x.id === a); if (c) c.extra = { ...c.extra, ...b } }
    else if (op.t === 'insertEntries' && mine.has(a)) b.forEach((e) => entries.set(e.id, { carId: a, e }))
    else if (op.t === 'updateEntry' && entries.has(a.id)) entries.get(a.id).e = a
    else if (op.t === 'deleteEntry') entries.delete(a)
    else if (op.t === 'deleteFiles') a.forEach((f) => files.delete(f.id))
    else if (op.t === 'saveSettings') settings = a
    else if (op.t === 'uploadFile' && mine.has(op.carId)) { const kept = await local.getOne(op.rec.id); if (kept?.blob) files.set(op.rec.id, { carId: op.carId, blob: kept.blob, rec: { ...kept, blob: undefined } }) }
  }
  const load = (path) => ok(sb.storage.from('files').download(path))
  return {
    cars: cars.map((c, i) => ({
      id: c.id, name: c.name, make: c.make, year: c.year, plate: c.plate, fuelType: c.fuel_type, tank: +c.tank || undefined, startOdo: c.start_odo,
      created: c.created_at ? Date.parse(c.created_at) : Date.now() + i, photo: c.photo_path || null, ...c.extra,
    })),
    entries: [...entries.values()], files: [...files.values()], links, settings, load,
    avatar: settings.profile?.avatar ? `${user.id}/avatar` : null,
  }
}
