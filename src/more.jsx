// Trip cost, the maintenance plan, the document store, "keep or sell", and the year card as an image.
import { useEffect, useMemo, useState } from 'react'
import { aggregate, monthsBetween, servicePlan, parseDay, isoDay, fuelSeries, currentOdo } from './data.js'
import { monthPrice } from './fuelprices.js'
import { suggestedPlan } from './serviceplans.js'
import { useApp, Icon, StatusTag } from './ui.jsx'
import { FileStrip, Viewer } from './entries.jsx'

const num = (s) => { const v = parseFloat(String(s ?? '').replace(/[\s ]/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null }
const last12 = (now) => monthsBetween(new Date(now.getFullYear(), now.getMonth() - 11, 1), now)
function useEsc(onClose) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
}

// What a journey costs with this car: fuel from its own consumption and the latest price paid.
export function TripSheet({ onClose }) {
  const { t, fmt, car, entries, now } = useApp()
  const T = t.trip
  useEsc(onClose)
  const base = useMemo(() => {
    const a = aggregate(entries, last12(now))
    const paid = [...fuelSeries(entries)].reverse().find((f) => f.ppl != null)
    const total = a.rows.reduce((x, r) => x + r.fuel + r.maint + r.fixed + r.other, 0), fuel = a.rows.reduce((x, r) => x + r.fuel, 0)
    return { cons: a.avgCons, price: paid?.ppl ?? monthPrice(now, car.fuelType), otherPerKm: a.dist > 1000 ? (total - fuel) / a.dist : null }
  }, [entries, now, car])
  const [f, setF] = useState({ km: '', cons: base.cons ? fmt.n1(base.cons) : '', price: base.price ? String(Math.round(base.price)) : '', people: '1', both: false })
  const up = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const km = (num(f.km) || 0) * (f.both ? 2 : 1), cons = num(f.cons), price = num(f.price), people = Math.max(1, Math.round(num(f.people) || 1))
  const litres = km && cons ? (km * cons) / 100 : null
  const cost = litres && price ? litres * price : null
  const field = (k, label, unit, ph, mode = 'decimal') => (
    <label className="field"><span>{label}</span><span className="input"><input inputMode={mode} autoComplete="off" value={f[k]} placeholder={ph} onChange={up(k)} />{unit && <i>{unit}</i>}</span></label>
  )
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet tripsheet" role="dialog" aria-modal="true" aria-labelledby="trip-title">
        <header>
          <h2 id="trip-title">{T.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}. {base.cons ? T.fromLog : T.noCons}</p>
        <dl className="readout" aria-live="polite">
          <div><dt>{T.fuel}</dt><dd>{litres ? fmt.n1(litres) : '–'}<small>l</small></dd></div>
          <div><dt>{T.cost}</dt><dd>{cost ? fmt.money(Math.round(cost)) : '–'}</dd></div>
          <div><dt>{T.each}</dt><dd>{cost ? fmt.money(Math.round(cost / people)) : '–'}</dd></div>
        </dl>
        <div className="fields">
          {field('km', T.distance, 'km', '250', 'numeric')}
          {field('people', T.people, null, '1', 'numeric')}
          {field('cons', T.cons, 'l/100 km', '6,5')}
          {field('price', T.price, 'Ft/l', '600')}
          <label className="switch field-wide">
            <input type="checkbox" checked={f.both} onChange={up('both')} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text"><b>{T.both}</b><small>{km ? T.total(fmt.int(km)) : T.bothHint}</small></span>
          </label>
        </div>
        {cost && base.otherPerKm > 0 && <p className="sub">{T.full(fmt.money(Math.round(cost + km * base.otherPerKm)), fmt.n1(base.otherPerKm))}</p>}
        <footer><span /><button className="btn btn-primary" onClick={onClose}>{t.dup.done}</button></footer>
      </div>
    </div>
  )
}

// The maintenance plan on the reminders screen: what comes round, when it was last done, when it is due.
export function PlanPanel() {
  const { t, fmt, st, set, car, entries, now, openEntry } = useApp()
  const P = t.plan
  const info = st.info?.[car.id] || {}
  const over = info.plan || {}
  const [edit, setEdit] = useState(false)
  const items = useMemo(() => servicePlan(car, entries, now, over, info.gearbox), [car, entries, now, info.plan, info.gearbox])
  const sug = useMemo(() => suggestedPlan(car, info.gearbox), [car, info.gearbox])
  const setInfo = (patch) => set({ info: { ...st.info, [car.id]: { ...info, ...patch } } })
  // Back to the suggested intervals; what was marked as done stays.
  const reset = () => setInfo({ plan: Object.fromEntries(Object.entries(over).filter(([, v]) => v?.done).map(([k, v]) => [k, { done: v.done }])) })
  const odo = currentOdo(car, entries)
  const put = (id, patch) => set({ info: { ...st.info, [car.id]: { ...info, plan: { ...over, [id]: { ...over[id], ...patch } } } } })
  const every = (i) => [i.km && `${fmt.int(i.km)} km`, i.months && P.months(i.months)].filter(Boolean).join(` ${t.rem.or} `) || P.noInterval
  const due = (i) => [i.kmLeft != null && (i.kmLeft < 0 ? P.overKm(fmt.int(-i.kmLeft)) : t.rem.inKm(fmt.int(i.kmLeft))), i.daysLeft != null && (i.daysLeft < 0 ? t.rem.overdueDays(-i.daysLeft) : fmt.date(i.due))].filter(Boolean).join(` ${t.rem.or} `)
  return (
    <section className="card plan">
      <header className="head-row"><h2>{P.title}</h2><button className="btn btn-small" onClick={() => setEdit(!edit)}>{edit ? t.dup.done : P.edit}</button></header>
      <p className="sub">{P.help}</p>
      <p className="sub plan-src">{sug.name ? P.forModel(sug.name) : P.forGeneral}{info.gearbox ? `, ${info.gearbox === 'auto' ? t.more.auto.toLowerCase() : t.more.manual.toLowerCase()}` : ''}.</p>
      {!info.gearbox && (
        <div className="plan-ask"><span>{P.askGearbox}</span>
          <div className="loc-actions"><button className="chip" onClick={() => setInfo({ gearbox: 'manual' })}>{t.more.manual}</button><button className="chip" onClick={() => setInfo({ gearbox: 'auto' })}>{t.more.auto}</button></div>
        </div>
      )}
      <ul className="plan-list">
        {items.map((i) => (
          <li key={i.id} data-f={`row-${i.id}`} className={i.off ? 'off' : ''}>
            <div className="plan-main">
              <b>{i.plan === 'gearoil' && info.gearbox ? P.gear[info.gearbox] : P.items[i.plan]}</b>
              <span className="sub">{P.every(every(i))}{i.src && <small className={`src src-${i.src}`}>{P.src[i.src]}</small>}</span>
              {i.off ? <span className="sub">{P.off}</span> : i.last
                ? <span className="sub">{P.last(fmt.date(i.last.date), i.last.odo ? `${fmt.int(i.last.odo)} km` : '')}{i.last.entry && <button className="link inline" onClick={() => openEntry(i.last.entry)}>{P.show}</button>}</span>
                : <span className="sub plan-none">{P.noRecord}</span>}
              {!i.off && i.status !== 'unknown' && <span className="plan-due">{P.due(due(i))}</span>}
            </div>
            {!edit && !i.off && (i.status !== 'unknown' ? <StatusTag status={i.status} /> : <button className="btn btn-small" onClick={() => put(i.plan, { done: { date: isoDay(now), odo } })}>{P.doneNow}</button>)}
            {edit && (
              <div className="plan-edit">
                <label className="field"><span>km</span><span className="input"><input inputMode="numeric" value={i.km ?? ''} onChange={(e) => put(i.plan, { km: +e.target.value.replace(/\D/g, '') || null })} /></span></label>
                <label className="field"><span>{P.monthsLabel}</span><span className="input"><input inputMode="numeric" value={i.months ?? ''} onChange={(e) => put(i.plan, { months: +e.target.value.replace(/\D/g, '') || null })} /></span></label>
                <label className="field"><span>{P.lastDone}</span><span className="input"><input type="date" max={isoDay(now)} value={over[i.plan]?.done?.date || ''} onChange={(e) => put(i.plan, { done: e.target.value ? { date: e.target.value, odo: over[i.plan]?.done?.odo ?? null } : null })} /></span></label>
                {i.must ? <span className="sub">{P.required}</span> : <button className="btn btn-small btn-quiet" onClick={() => put(i.plan, { off: !i.off })}>{i.off ? P.turnOn : P.turnOff}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {edit && <div className="loc-actions"><button className="btn btn-small" onClick={reset}>{P.reset}</button></div>}
      <p className="sub">{P.note}</p>
    </section>
  )
}

// Registration, insurance policy, green card and the like, with expiry dates that feed the reminders.
export function DocsPanel() {
  const { t, fmt, st, set, car, atts, addFiles, removeFile, setToast } = useApp()
  const M = t.more
  const info = st.info?.[car.id] || {}
  const docs = info.docs || []
  const put = (patch) => set({ info: { ...st.info, [car.id]: { ...info, ...patch } } })
  const blank = { id: null, name: '', expiry: '' }
  // The form is open when there is nothing yet; otherwise it opens from a button, for a new document or to change one.
  const [doc, setDoc] = useState(docs.length ? null : blank)
  const [fresh, setFresh] = useState(null)
  const [view, setView] = useState(null)
  const save = () => {
    const name = doc.name.trim()
    if (!name) return
    const id = doc.id || Date.now().toString(36)
    put({ docs: doc.id ? docs.map((d) => (d.id === id ? { ...d, name, expiry: doc.expiry } : d)) : [...docs, { id, name, expiry: doc.expiry }] })
    setDoc(null); setFresh(id); setToast(M.docSaved(name))
  }
  const drop = (d) => { atts.filter((a) => a.entryId === `doc-${d.id}`).forEach((a) => removeFile(a.id)); put({ docs: docs.filter((x) => x.id !== d.id) }); if (doc?.id === d.id) setDoc(null); setToast(M.docRemoved) }
  const form = doc && (
    <form className="doc-form" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="fields">
        <label className="field"><span>{M.docName}</span><span className="input"><input value={doc.name} placeholder={M.docPlaceholder} autoFocus={docs.length > 0} onChange={(e) => setDoc({ ...doc, name: e.target.value })} /></span></label>
        <label className="field"><span>{M.docExpiry}</span><span className="input"><input type="date" value={doc.expiry} onChange={(e) => setDoc({ ...doc, expiry: e.target.value })} /></span></label>
      </div>
      <div className="doc-actions">
        {(docs.length > 0 || doc.id) && <button type="button" className="btn btn-small btn-quiet" onClick={() => setDoc(null)}>{t.fuel.cancel}</button>}
        <button type="submit" className="btn btn-small btn-primary" disabled={!doc.name.trim()}><Icon name="check" size={18} />{M.saveDoc}</button>
      </div>
    </form>
  )
  return (
    <>
      <p className="sub">{M.docsHint}</p>
      {docs.map((d) => (doc?.id === d.id ? <div key={d.id} className="doc">{form}</div> : (
        <div key={d.id} data-f={`doc-${d.id}`} className={`doc${fresh === d.id ? ' doc-fresh' : ''}`}>
          <div className="doc-head">
            <span className="row-main"><span className="row-title">{d.name}</span>{d.expiry && <span className="row-sub">{t.rem.due(fmt.date(parseDay(d.expiry)))}</span>}</span>
            <span className="doc-btns">
              <button className="btn btn-small btn-quiet" onClick={() => setDoc({ id: d.id, name: d.name, expiry: d.expiry || '' })}>{t.entry.edit}</button>
              <button className="btn btn-small btn-quiet" onClick={() => drop(d)}>{M.remove}</button>
            </span>
          </div>
          <FileStrip files={atts.filter((a) => a.entryId === `doc-${d.id}`)} onOpen={setView} onAdd={(recs) => addFiles(`doc-${d.id}`, recs)} onRemove={(a) => removeFile(a.id)} />
        </div>
      )))}
      {doc && !doc.id && form}
      {!doc && <button className="btn btn-small" onClick={() => setDoc(blank)}><Icon name="plus" size={18} />{M.addDoc}</button>}
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </>
  )
}

// Repairs and maintenance per year next to what the car is worth now.
export function keepOrSell(entries, value, now) {
  const m = new Map()
  for (const e of entries) if (e.cat === 'maint') m.set(e.date.getFullYear(), (m.get(e.date.getFullYear()) || 0) + e.amount)
  const years = [...m].sort((a, b) => a[0] - b[0]).map(([year, total]) => ({ year, total }))
  const since = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())
  const last12 = entries.filter((e) => e.cat === 'maint' && e.date > since).reduce((a, e) => a + e.amount, 0)
  return { years, last12, value: value > 0 ? value : null, share: value > 0 ? last12 / value : null }
}

// The year in review as a picture that can be shared: drawn on a canvas in the colours of the current design.
export async function yearCard({ title, car, total, delta, facts, brand }) {
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim()
  const W = 1080, H = 1350, c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d'), font = (w, s) => { g.font = `${w} ${s}px Inter, system-ui, sans-serif` }
  await document.fonts?.ready
  g.fillStyle = v('--bg') || '#111'; g.fillRect(0, 0, W, H)
  g.fillStyle = v('--accent') || '#c8102e'; g.fillRect(0, 0, W, 16)
  g.textBaseline = 'alphabetic'
  g.fillStyle = v('--ink-2'); font(600, 34); g.fillText(brand, 80, 120)
  g.fillStyle = v('--ink'); font(700, 64); g.fillText(car, 80, 210, W - 160)
  g.fillStyle = v('--ink-2'); font(500, 40); g.fillText(title, 80, 275)
  g.fillStyle = v('--ink'); font(800, 132); g.fillText(total, 80, 470, W - 160)
  if (delta) { g.fillStyle = v('--ink-2'); font(500, 36); g.fillText(delta, 80, 530, W - 160) }
  let y = 640
  for (const [k, val] of facts.slice(0, 8)) {
    g.fillStyle = v('--line'); g.fillRect(80, y - 52, W - 160, 2)
    g.fillStyle = v('--ink-2'); font(500, 32); g.fillText(k, 80, y)
    g.fillStyle = v('--ink'); font(600, 36); g.textAlign = 'right'; g.fillText(val, W - 80, y, W * 0.55); g.textAlign = 'left'
    y += 82
  }
  return new Promise((res) => c.toBlob(res, 'image/png'))
}
