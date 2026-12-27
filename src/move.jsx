// Shown once after the first sign-in at the new home: copies the garage from the old one, or starts empty.
import { useState } from 'react'
import { STR } from './i18n.js'
import { Icon, BrandMark } from './ui.jsx'

const asUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob) })
const missing = (e) => /not.?found|404/i.test(`${e?.message || ''} ${e?.statusCode || ''}`)

export async function copyGarage(old, api, step) {
  await api.setMoving(true)
  let lost = 0
  for (const [i, c] of old.cars.entries()) {
    step('cars', i + 1, old.cars.length)
    await api.raw.addCar(c)
    await api.raw.insertEntries(c.id, old.entries.filter((x) => x.carId === c.id).map((x) => x.e))
  }
  const pics = old.cars.filter((c) => c.photo).length + (old.avatar ? 1 : 0), total = old.files.length + pics
  let n = 0
  // A file that is already gone from the old place is skipped and counted; any other failure stops the copy.
  const each = async (fn) => { step('files', ++n, total); try { await fn() } catch (e) { if (!missing(e)) throw e; lost++ } }
  for (const c of old.cars) if (c.photo) await each(async () => api.raw.setCarPhoto(c.id, await asUrl(await old.load(c.photo))))
  if (old.avatar) await each(async () => api.raw.setAvatar(await asUrl(await old.load(old.avatar))))
  for (const f of old.files) await each(async () => api.raw.uploadFile({ ...f.rec, blob: f.blob || await old.load(f.path) }, f.carId))
  for (const l of old.links) await api.raw.addBookLink(l.car_id, l.with_cost, l.token)
  await api.raw.saveSettings(old.settings)

  step('check', 1, 1)
  const now = await api.loadAll()
  const have = new Map(Object.values(now.added).flat().map((e) => [e.id, e]))
  const fileIds = new Set(now.files.map((f) => f.id))
  const same = old.cars.every((c) => now.cars.some((x) => x.id === c.id))
    && old.entries.every(({ e }) => { const x = have.get(e.id); return x && x.date === e.date && x.amount === (+e.amount || 0) && (x.odo ?? null) === (e.odo ?? null) })
    && old.files.filter((f) => !fileIds.has(f.rec.id)).length <= lost
  if (!same) throw new Error('mismatch')
  await api.setMoving(false)
  return { cars: old.cars.length, entries: old.entries.length, files: total - lost, lost }
}

export function MoveIn({ lang, api, email, onDone, onSkip }) {
  const A = STR[lang].auth, M = A.move
  const [pw, setPw] = useState('')
  const [at, setAt] = useState(null)
  const [msg, setMsg] = useState(null)
  const [done, setDone] = useState(null)
  const go = async (ev) => {
    ev.preventDefault()
    setMsg(null); setAt(['read', 1, 1])
    try {
      const { openOld } = await import('./oldcloud.js')
      const old = await openOld(email, pw)
      if (!old.cars.length) { setMsg(M.empty); return }
      setDone(await copyGarage(old, api, (...s) => setAt(s)))
    } catch (e) {
      const m = `${e?.message || ''} ${e?.code || ''}`
      setMsg(/invalid login|invalid_credentials/i.test(m) ? A.wrong : m.includes('mismatch') ? M.mismatch : /fetch|network|load failed|540/i.test(m) ? M.asleep : M.failed)
    } finally { setAt(null) }
  }
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={go} noValidate>
        <div className="brand"><BrandMark />Garage</div>
        <h1>{M.title}</h1>
        {done ? (
          <>
            <p className="auth-note" role="status"><Icon name="check" size={20} />{M.done(done.cars, done.entries, done.files)}</p>
            {done.lost > 0 && <p className="sub">{M.lost(done.lost)}</p>}
            <button type="button" className="btn btn-primary" onClick={onDone}>{M.open}</button>
          </>
        ) : (
          <>
            <p className="sub">{M.text}</p>
            <label className="field"><span>{A.email}</span><span className="input"><input type="email" value={email} readOnly autoComplete="off" /></span></label>
            <label className="field"><span>{M.old}</span><span className="input"><input type="password" autoComplete="off" value={pw} disabled={!!at} onChange={(e) => setPw(e.target.value)} /></span></label>
            {msg && <p className="auth-error" role="alert"><Icon name="alert" size={18} />{msg}</p>}
            {at && <p className="sub" role="status">{at[0] === 'read' || at[0] === 'check' ? M.w[at[0]] : M.step(at[1], at[2], M.w[at[0]])}</p>}
            <button type="submit" className="btn btn-primary" disabled={!pw || !!at}>{at ? A.working : M.go}</button>
            <div className="auth-links"><button type="button" className="link quiet" disabled={!!at} onClick={onSkip}>{M.skip}</button></div>
          </>
        )}
      </form>
    </div>
  )
}
