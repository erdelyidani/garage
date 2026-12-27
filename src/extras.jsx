// Notices on the home screen, the car details sheet, the year in review, and backup / restore / import.
import { useEffect, useMemo, useRef, useState } from 'react'
import JSZip from 'jszip'
import { isoDay, parseDay, reminders, newId } from './data.js'
import { blobOf } from './files.js'
import { insights, tyreKm, trueCost, yearReview, nextDate } from './extras.js'
import { readTable } from './tools.js'
import { ImportSheet, DupSheet } from './tools.jsx'
import { duplicates } from './data.js'
import { deliver } from './export.js'
import { useApp, Icon, BrandMark, Segmented } from './ui.jsx'
import { SharePanel } from './share.jsx'
import { DocsPanel, yearCard } from './more.jsx'
import { suggestedPlan } from './serviceplans.js'
import { canShare } from './export.js'
import { FileStrip, Viewer } from './entries.jsx'
import { CountUp } from './charts.jsx'

function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
}
const num = (s) => { const v = parseFloat(String(s).replace(/[\s ]/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null }

// Things that need a decision or a look: recurring costs that are due, a consumption jump, the budget.
export function Attention() {
  const { t, fmt, st, set, car, entries, now, addEntry, setToast, show } = useApp()
  const M = t.more
  const ins = useMemo(() => insights(car, entries, now, st), [car, entries, now, st.budget, st.recur])
  const advance = (r) => set({ recur: st.recur.map((x) => (x.id === r.id ? { ...x, next: nextDate(x.next, x.every) } : x)) })
  const items = []
  const confirmAll = () => {
    for (const r of ins.due) addEntry({ id: newId(), type: 'cost', kind: r.kind, cat: r.cat, date: r.next, amount: r.amount, note: r.note || '' })
    const ids = new Set(ins.due.map((r) => r.id))
    set({ recur: st.recur.map((x) => (ids.has(x.id) ? { ...x, next: nextDate(x.next, x.every) } : x)) })
    setToast(M.confirmedAll(ins.due.length))
  }
  if (ins.due.length > 1) items.push(<li key="all" className="notice-all"><button className="btn btn-small btn-primary" onClick={confirmAll}>{M.confirmAll(ins.due.length)}</button></li>)
  for (const r of ins.due) {
    items.push(
      <li key={r.id} className="notice">
        <span className="notice-ico"><Icon name="clock" size={18} /></span>
        <div><b>{M.dueTitle(t.kind[r.kind])}</b><p>{M.dueText(fmt.money(r.amount), fmt.date(parseDay(r.next)))}</p>
          <div className="notice-actions">
            <button className="btn btn-small btn-primary" onClick={() => { addEntry({ id: newId(), type: 'cost', kind: r.kind, cat: r.cat, date: r.next, amount: r.amount, note: r.note || '' }); advance(r); setToast(M.confirmed) }}>{M.confirm}</button>
            <button className="btn btn-small btn-quiet" onClick={() => advance(r)}>{M.skip}</button>
          </div>
        </div>
      </li>,
    )
  }
  if (ins.warn) items.push(
    <li key="warn" className="notice notice-warn"><span className="notice-ico"><Icon name="alert" size={18} /></span>
      <div><b>{M.warnTitle}</b><p>{M.warnText(ins.warn.pct, fmt.n1(ins.warn.last), fmt.n1(ins.warn.usual))}</p>
        <button className="link notice-go" onClick={() => show({ route: 'log', keys: [...ins.warn.ids].reverse().map((id) => `e-${id}`) })}>{t.why.showTanks}<Icon name="chevron" size={14} /></button></div></li>,
  )
  if (ins.budget) {
    const over = ins.budget.frac > 1
    items.push(
      <li key="budget" className={`notice${over ? ' notice-warn' : ''}`}><span className="notice-ico"><Icon name={over ? 'alert' : 'stats'} size={18} /></span>
        <div><b>{over ? M.budgetOver : M.budgetLeft(fmt.money(ins.budget.limit - ins.budget.spent))}</b><p>{M.budgetText(fmt.money(ins.budget.spent), fmt.money(ins.budget.limit))}</p>
          <span className="meter" style={{ '--f': `${Math.min(100, ins.budget.frac * 100)}%` }} />
          <button className="link notice-go" onClick={() => show({ route: 'stats', month: true, keys: ['spend'] })}>{t.why.showMonth}<Icon name="chevron" size={14} /></button></div></li>,
    )
  }
  if (!items.length) return null
  return <ul className="notices">{items}</ul>
}

export function useRange() {
  const { car, entries, now, st } = useApp()
  return useMemo(() => insights(car, entries, now, st).range, [car, entries, now])
}

const Money = ({ label, value, onChange, hint }) => (
  <label className="field"><span>{label}</span>
    <span className="input"><input inputMode="numeric" autoComplete="off" value={value ?? ''} onChange={(e) => onChange(e.target.value)} /><i>Ft</i></span>
    {hint && <small className="sub">{hint}</small>}
  </label>
)

export function CarSheet({ onClose, tab: first = 'car' }) {
  const { t, fmt, st, set, car, entries, now, atts, addFiles, removeFile, setToast, signedIn } = useApp()
  const M = t.more
  const info = st.info?.[car.id] || {}
  const put = (patch) => set({ info: { ...st.info, [car.id]: { ...info, ...patch } } })
  const [view, setView] = useState(null)
  const [tab, setTab] = useState(first)
  const gearSug = suggestedPlan(car, 'auto').items.gearoil
  const gear = info.plan?.gearoil
  useEscape(() => (view ? setView(null) : onClose()))
  const odo = useMemo(() => reminders(car, entries, now).odo, [car, entries, now])
  const ty = tyreKm(info.tyres, odo)
  const tco = trueCost({ ...info, price: num(info.price), value: num(info.value) }, entries, now)
  const recur = (st.recur || []).filter((r) => r.carId === car.id)
  const swap = (to) => { put({ tyres: { ...info.tyres, swaps: [...(info.tyres?.swaps || []), { to, date: isoDay(now), odo }] } }); setToast(M.swapped) }
  const sets = info.tyres?.sets || {}
  const setTyre = (k, patch) => put({ tyres: { ...info.tyres, sets: { ...sets, [k]: { ...sets[k], ...patch } } } })
  // A DOT code ends in week and year of manufacture (WWYY). Tyres age out even when the tread is fine.
  const tyreAge = (dot) => { const m = /^(\d{2})(\d{2})$/.exec(String(dot || '').trim()); if (!m || +m[1] < 1 || +m[1] > 53) return null; return (now - new Date(2000 + +m[2], 0, 1 + (+m[1] - 1) * 7)) / (365.25 * 864e5) }
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet carsheet" role="dialog" aria-modal="true" aria-labelledby="car-title">
        <header>
          <h2 id="car-title">{M.carDetails}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}{car.year ? `, ${car.year}` : ''}</p>

        <Segmented label={M.carDetails} value={tab} onChange={setTab} options={[['car', M.tabs.car], ['tyres', M.tabs.tyres], ['papers', M.tabs.papers], ...(signedIn ? [['share', M.tabs.share]] : [])]} />
        <div className="tab-body" key={tab}>
        {tab === 'car' && signedIn && <CarAdmin onClose={onClose} />}
        {tab === 'share' && signedIn && <SharePanel />}

        {tab === 'car' && <section>
          <h3>{M.drive}</h3>
          <div className="fields">
            <label className="field"><span>{M.typCons}</span><span className="input"><input inputMode="decimal" autoComplete="off" value={info.typCons || ''} placeholder="7,0" onChange={(e) => put({ typCons: e.target.value })} /><i>l/100 km</i></span></label>
            <div className="field"><span>{M.gearbox}</span><Segmented label={M.gearbox} value={info.gearbox || null} onChange={(v) => put({ gearbox: v })} options={[['manual', M.manual], ['auto', M.auto]]} /></div>
            {info.gearbox === 'auto' && (
              <label className="field field-wide"><span>{M.gearOil}</span>
                <span className={`input${gear && !gear.km && !gear.months ? ' bad' : ''}`}><input inputMode="numeric" autoComplete="off" value={info.plan?.gearoil?.km ?? gearSug.km ?? ''} onChange={(e) => put({ plan: { ...info.plan, gearoil: { ...info.plan?.gearoil, km: +e.target.value.replace(/\D/g, '') || null } } })} /><i>km</i></span>
                {!(info.plan?.gearoil?.km ?? gearSug.km) && <em>{M.gearOilNeeded(fmt.int(gearSug.km || 60000))}</em>}
              </label>
            )}
          </div>
          <p className="sub">{M.typConsHint}</p>
        </section>}

        {tab === 'car' && <section>
          <h3>{M.value}</h3>
          <div className="fields">
            <Money label={M.price} value={info.price} onChange={(v) => put({ price: v })} />
            <label className="field"><span>{M.bought}</span><span className="input"><input type="date" value={info.bought || ''} max={isoDay(now)} onChange={(e) => put({ bought: e.target.value })} /></span></label>
            <Money label={M.valueNow} value={info.value} onChange={(v) => put({ value: v })} />
            <Money label={M.budget} value={st.budget?.[car.id] ?? ''} onChange={(v) => set({ budget: { ...st.budget, [car.id]: num(v) || 0 } })} />
          </div>
          {tco && <p className="sub">{M.valueLine(fmt.money(tco.dep), fmt.n1(tco.years))}</p>}
          <p className="sub">{M.budgetHint}</p>
        </section>}

        {tab === 'tyres' && <section>
          <h3>{M.tyres}</h3>
          <ul className="plain-list">
            {['summer', 'winter'].map((k) => (
              <li key={k}>
                <span className="row-main"><span className="row-title">{M[k]}</span><span className="row-sub">{ty.on ? M.tyreKm(fmt.int(ty.km[k])) : ''}</span></span>
                {ty.on === k ? <span className="status"><Icon name="check" size={14} />{M.fitted}</span>
                  : <button className="btn btn-small" onClick={() => swap(k)}>{M.swapTo(M[k])}</button>}
              </li>
            ))}
          </ul>
          <p className="sub">{ty.last ? M.lastSwap(fmt.date(parseDay(ty.last.date))) : M.tyreNone}</p>
          {['summer', 'winter'].map((k) => {
            const s = sets[k] || {}, age = tyreAge(s.dot), tread = num(s.tread), low = tread != null && tread < (k === 'winter' ? 4 : 3)
            return (
              <div key={k} className="tyre-set">
                <b>{M[k]}</b>
                <div className="fields">
                  <label className="field"><span>{M.tyreBrand}</span><span className="input"><input value={s.brand || ''} autoComplete="off" placeholder="205/55 R16" onChange={(e) => setTyre(k, { brand: e.target.value })} /></span></label>
                  <label className="field"><span>DOT</span><span className="input"><input inputMode="numeric" maxLength={4} value={s.dot || ''} placeholder="2321" onChange={(e) => setTyre(k, { dot: e.target.value.replace(/\D/g, '') })} /></span></label>
                  <label className="field"><span>{M.tyreTread}</span><span className="input"><input inputMode="decimal" value={s.tread || ''} placeholder="6,5" onChange={(e) => setTyre(k, { tread: e.target.value })} /><i>mm</i></span></label>
                </div>
                {(age != null || low) && <p className={`sub${low || age > 6 ? ' tyre-warn' : ''}`}>{[age != null && M.tyreAge(fmt.n1(age)), age > 6 && M.tyreOld, low && M.tyreLow(k === 'winter' ? 4 : 3)].filter(Boolean).join(' ')}</p>}
              </div>
            )
          })}
        </section>}

        {tab === 'papers' && <section>
          <h3>{M.docs}</h3>
          <DocsPanel />
        </section>}

        {tab === 'papers' && <section>
          <h3>{M.recurring}</h3>
          {!recur.length && <p className="sub">{M.recurringNone}</p>}
          <ul className="plain-list">
            {recur.map((r) => (
              <li key={r.id}>
                <span className="row-main"><span className="row-title">{t.kind[r.kind]}, {fmt.money(r.amount)}</span><span className="row-sub">{r.every === 'month' ? M.everyMonth : M.everyYear}, {M.next(fmt.date(parseDay(r.next)))}</span></span>
                <button className="btn btn-small btn-quiet" onClick={() => set({ recur: st.recur.filter((x) => x.id !== r.id) })}>{M.remove}</button>
              </li>
            ))}
          </ul>
        </section>}

        {tab === 'car' && <section>
          <h3>{M.notebook}</h3>
          <div className="fields">
            {Object.entries(M.notes).map(([k, label]) => (
              <label key={k} className={`field${k === 'other' ? ' field-wide' : ''}`}><span>{label}</span>
                <span className="input"><input value={info.notes?.[k] || ''} autoComplete="off" onChange={(e) => put({ notes: { ...info.notes, [k]: e.target.value } })} /></span></label>
            ))}
          </div>
        </section>}
        </div>
        <div className="sheet-done">
          <span className="sub"><Icon name="check" size={14} />{M.autoSaved}</span>
          <button className="btn btn-primary" onClick={onClose}>{M.done}</button>
        </div>
      </div>
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </div>
  )
}

export function YearSheet({ onClose }) {
  const { t, fmt, entries, now, car } = useApp()
  const Y = t.more.yr
  const [year, setYear] = useState(now.getFullYear())
  const r = useMemo(() => yearReview(entries, year, now), [entries, year, now])
  const years = [...new Set(entries.map((e) => e.date.getFullYear()))].sort()
  useEscape(onClose)
  const { setToast, st } = useApp()
  const [card, setCard] = useState(null)
  const facts = r ? [
    [Y.dist, `${fmt.int(r.dist)} km`], [Y.fills, fmt.int(r.fills)], [Y.litres, `${fmt.int(r.litres)} l`],
    r.cons != null && [Y.cons, `${fmt.n1(r.cons)} l/100 km`],
    r.cheapest && [Y.cheapest, `${r.cheapest.name}, ${fmt.int(r.cheapest.ppl)} Ft/l`],
    r.priciest && [Y.priciest, `${r.priciest.name}, ${fmt.int(r.priciest.ppl)} Ft/l`],
    r.best && [Y.bestTank, `${fmt.n1(r.best.cons)} l/100 km, ${fmt.day(r.best.date)}`],
    r.biggest && [Y.biggest, `${t.kind[r.biggest.kind]}, ${fmt.money(r.biggest.amount)}`],
    [Y.busiest, `${fmt.monthLong(r.top.key)}, ${fmt.money(r.top.total)}`],
  ].filter(Boolean) : []
  // The picture is drawn ahead of the tap so that sharing can start straight from it.
  useEffect(() => {
    setCard(null)
    if (!r) return
    let live = true
    yearCard({ title: Y.title(year), car: `${car.make} ${car.name}`, total: fmt.money(r.total), delta: r.delta != null ? Y.vs(`${r.delta > 0 ? '+' : '−'}${Math.abs(Math.round(r.delta * 100))}%`) : '', facts, brand: 'Garage' })
      .then((b) => live && setCard(b)).catch(() => {})
    return () => { live = false }
  }, [year, r, st.theme, st.lang])
  const shareCard = () => deliver(`garage-${year}.png`, card, canShare() ? 'share' : 'download').then((res) => res === 'failed' && setToast(t.exp.failed))
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet year" role="dialog" aria-modal="true" aria-labelledby="yr-title">
        <header>
          <h2 id="yr-title">{Y.title(year)}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}</p>
        {years.length > 1 && <div className="chips">{years.map((y) => <button key={y} className={`chip${y === year ? ' on' : ''}`} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}</div>}
        {!r ? <p className="empty">{Y.none}</p> : (
          <>
            <div className="year-hero" key={year}>
              <span className="label">{Y.spent}</span>
              <p className="fig-hero"><CountUp value={r.total} format={fmt.money} ms={1300} /></p>
              {r.delta != null && <span className="sub">{Y.vs(`${r.delta > 0 ? '+' : '−'}${Math.abs(Math.round(r.delta * 100))}%`)}</span>}
            </div>
            <dl className="facts year-facts" key={`f${year}`}>{facts.map(([k, v], i) => <div key={k} style={{ '--d': `${i * 55}ms` }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <button className="btn" disabled={!card} onClick={shareCard}><Icon name="share" size={18} />{Y.asImage}</button>
          </>
        )}
      </div>
    </div>
  )
}

// Backup, restore and CSV import, shown in Settings.
export function DataTools() {
  const { t, st, set, car, atts, entries, addEntries, replaceAll, setToast, signedIn, importBackup } = useApp()
  const [table, setTable] = useState(null)
  const [dups, setDups] = useState(false)
  const dupCount = useMemo(() => duplicates(entries).length, [entries])
  const M = t.more
  const zipIn = useRef(null), csvIn = useRef(null)
  const [pending, setPending] = useState(null)
  const backup = async () => {
    const zip = new JSZip()
    zip.file('garage.json', JSON.stringify({ app: 'garage', version: 1, saved: new Date().toISOString(), state: st, files: atts.map(({ blob, path, ...meta }) => meta) }))
    for (const a of atts) { const b = await blobOf(a).catch(() => null); if (b) zip.file(`files/${a.id}`, b) }
    const blob = await zip.generateAsync({ type: 'blob' })
    const res = await deliver(`garage-backup-${isoDay(new Date())}.zip`, blob, 'download')
    setToast(res === 'saved' ? M.backupDone : res === 'failed' ? t.exp.failed : null)
  }
  const pickZip = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try {
      const zip = await JSZip.loadAsync(f)
      const data = JSON.parse(await zip.file('garage.json').async('string'))
      if (data.app !== 'garage') throw new Error('not ours')
      const files = []
      for (const meta of data.files || []) {
        const entry = zip.file(`files/${meta.id}`)
        if (entry) files.push({ ...meta, blob: new Blob([await entry.async('arraybuffer')], { type: meta.kind === 'pdf' ? 'application/pdf' : 'image/jpeg' }) })
      }
      const n = Object.values(data.state.added || {}).flat().length
      setPending({ kind: 'restore', state: data.state, files, text: signedIn ? t.auth.restoreAsk(n, files.length, `${car.make} ${car.name}`) : M.restoreAsk(n, files.length) })
    } catch { setToast(M.badBackup) }
  }
  const pickCsv = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    const tb = await readTable(f).catch(() => null)
    if (!tb) return setToast(M.badCsv)
    setTable({ name: f.name, table: tb })
  }
  const go = () => {
    if (pending.kind === 'restore' && signedIn) setToast(t.auth.restoredN(importBackup(pending.state, pending.files)))
    else { replaceAll(pending.state, pending.files); setToast(M.restored) }
    setPending(null)
  }
  return (
    <>
      <div className="loc-actions">
        <button className="btn" onClick={backup}><Icon name="download" size={20} />{M.backup}</button>
        <button className="btn" onClick={() => zipIn.current.click()}>{M.restore}</button>
        <button className="btn" onClick={() => csvIn.current.click()}>{M.importCsv}</button>
        <button className="btn" onClick={() => setDups(true)}>{t.dup.open}{dupCount > 0 && <span className="badge">{dupCount}</span>}</button>
      </div>
      {table && <ImportSheet table={table.table} name={table.name} onClose={() => setTable(null)} />}
      {dups && <DupSheet onClose={() => setDups(false)} />}
      <input ref={zipIn} type="file" accept=".zip,application/zip" hidden onChange={pickZip} />
      <input ref={csvIn} type="file" accept=".csv,.xlsx,.tsv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={pickCsv} />
      {pending && (
        <div className="confirm" role="alertdialog" aria-live="assertive">
          <p>{pending.text}</p>
          <div className="loc-actions">
            <button className="btn btn-small btn-primary" onClick={go}>{signedIn ? t.auth.restoreGo : M.restoreGo}</button>
            <button className="btn btn-small btn-quiet" onClick={() => setPending(null)}>{M.cancel}</button>
          </div>
        </div>
      )}
    </>
  )
}

const FUELS = ['petrol', 'diesel', 'hybrid', 'lpg', 'electric']
export function CarForm({ initial, onSave, label }) {
  const { t } = useApp()
  const C = t.carForm
  const [f, setF] = useState({ name: initial?.name || '', make: initial?.make || '', year: initial?.year || '', plate: initial?.plate || '', fuelType: initial?.fuelType || 'petrol', tank: initial?.tank || '', startOdo: initial?.startOdo ?? '' })
  const [bad, setBad] = useState(false)
  const [busy, setBusy] = useState(false)
  const up = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    if (!f.name.trim()) return setBad(true)
    setBusy(true)
    await onSave({ name: f.name.trim(), make: f.make.trim(), year: num(f.year), plate: f.plate.trim().toUpperCase(), fuelType: f.fuelType, tank: num(f.tank) || 50, startOdo: Math.round(num(f.startOdo) || 0) })
    setBusy(false)
  }
  const text = (k, lab, ph, mode) => (
    <label className={`field${k === 'name' && bad ? ' bad' : ''}`}><span>{lab}</span>
      <span className="input"><input value={f[k]} placeholder={ph} inputMode={mode} autoComplete="off" onChange={up(k)} />{k === 'tank' && <i>l</i>}{k === 'startOdo' && <i>km</i>}</span>
      {k === 'name' && bad && <em>{C.needName}</em>}</label>
  )
  return (
    <form className="car-form" onSubmit={submit} noValidate>
      <div className="fields">
        {text('make', C.make, C.makePh)}{text('name', C.name, C.namePh)}
        {text('year', C.year, '2018', 'numeric')}{text('plate', C.plate, 'ABC-123')}
        <label className="field"><span>{C.fuel}</span>
          <span className="input input-select"><select value={f.fuelType} onChange={up('fuelType')}>{FUELS.map((x) => <option key={x} value={x}>{C.fuels[x]}</option>)}</select><Icon name="chevron" size={18} /></span></label>
        {text('tank', C.tank, '50', 'decimal')}
        {!initial && text('startOdo', C.odo, '120 000', 'numeric')}
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{label}</button>
    </form>
  )
}

export function Welcome() {
  const { t, addCar, setToast, email, signOut } = useApp()
  const C = t.carForm
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand"><BrandMark />Garage</div>
        <h1>{C.welcome}</h1>
        <p className="sub">{C.welcomeText}</p>
        <CarForm label={C.add} onSave={async (c) => { if (await addCar(c)) setToast(C.added) }} />
        <div className="auth-links"><span className="sub">{t.auth.signedInAs(email)}</span><button className="link quiet" onClick={signOut}>{t.auth.signOut}</button></div>
      </div>
    </div>
  )
}

export function CarAdmin({ onClose }) {
  const { t, car, updateCar, addCar, deleteCar, setToast } = useApp()
  const C = t.carForm
  const [mode, setMode] = useState(null)
  return (
    <section>
      <h3>{C.edit}</h3>
      {!car.shared && <CarForm key={car.id} initial={car} label={C.save} onSave={async (c) => { updateCar(c); setToast(C.saved) }} />}
      <div className="loc-actions">
        <button className="btn btn-small" onClick={() => setMode(mode === 'add' ? null : 'add')}><Icon name="plus" size={18} />{C.addAnother}</button>
        {!car.shared && <button className="btn btn-small btn-danger" onClick={() => setMode(mode === 'del' ? null : 'del')}>{C.del}</button>}
      </div>
      {mode === 'add' && <div className="confirm"><CarForm label={C.add} onSave={async (c) => { if (await addCar(c)) { setToast(C.added); onClose() } }} /></div>}
      {mode === 'del' && (
        <div className="confirm" role="alertdialog">
          <p>{C.delAsk(`${car.make} ${car.name}`)}</p>
          <div className="loc-actions">
            <button className="btn btn-small btn-danger" onClick={() => { deleteCar(); setToast(C.deleted); onClose() }}>{C.delGo}</button>
            <button className="btn btn-small btn-quiet" onClick={() => setMode(null)}>{t.more.cancel}</button>
          </div>
        </div>
      )}
    </section>
  )
}

export function AccountTools() {
  const { t, email, signOut, changePassword, deleteAccount, setToast } = useApp()
  const A = t.auth
  const [pw, setPw] = useState('')
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setToast(A.short)
    try { await changePassword(pw); setPw(''); setToast(A.passwordChanged) } catch (err) { setToast(/recent-login/.test(err?.code || '') ? A.relogin : A.generic) }
  }
  return (
    <>
      <p>{A.signedInAs(email)}</p>
      <form className="pw-form" onSubmit={save}>
        <label className="field"><span>{A.newPassword}</span>
          <span className="input"><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></span>
          <small className="sub">{A.passwordHint}</small></label>
        <button type="submit" className="btn btn-small" disabled={!pw}>{A.changePassword}</button>
      </form>
      <div className="loc-actions">
        <button className="btn" onClick={signOut}>{A.signOut}</button>
        <button className="btn btn-danger" onClick={() => setAsk(!ask)}>{A.del}</button>
      </div>
      {ask && (
        <div className="confirm" role="alertdialog">
          <p>{A.delAsk}</p>
          <div className="loc-actions">
            <button className="btn btn-small btn-danger" disabled={busy} onClick={async () => { setBusy(true); const r = await deleteAccount(); if (r !== true) { setToast(r === 'relogin' ? A.relogin : A.delFailed); setBusy(false) } }}>{busy ? A.working : A.delGo}</button>
            <button className="btn btn-small btn-quiet" onClick={() => setAsk(false)}>{t.more.cancel}</button>
          </div>
        </div>
      )}
    </>
  )
}
