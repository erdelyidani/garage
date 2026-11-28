// Sheets for importing a table with column matching, and for reviewing likely duplicates.
import { useEffect, useMemo, useState } from 'react'
import { duplicates, isoDay } from './data.js'
import { FIELDS, guessMapping, tableToEntries } from './tools.js'
import { useApp, Icon } from './ui.jsx'

function useEsc(onClose) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
}

export function ImportSheet({ table, name, onClose }) {
  const { t, fmt, car, entries, addEntries, setToast, st, set } = useApp()
  const I = t.imp
  const [map, setMap] = useState(() => guessMapping(table.head))
  const [skipDup, setSkipDup] = useState(true)
  useEsc(onClose)
  const all = useMemo(() => tableToEntries(table, map), [table, map])
  const have = useMemo(() => new Set(entries.map((e) => `${isoDay(e.date)}|${e.amount}`)), [entries])
  const fresh = all.filter((e) => !have.has(`${e.date}|${e.amount}`))
  const rows = skipDup ? fresh : all
  const kinds = useMemo(() => { const m = new Map(); for (const e of rows) m.set(e.kind, (m.get(e.kind) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]) }, [rows])
  const total = rows.reduce((a, e) => a + e.amount, 0)
  const sample = (i) => { const v = table.rows.find((r) => r[i] !== '' && r[i] != null)?.[i]; return v == null ? '' : String(v).slice(0, 28) }
  const needs = map.date == null || map.amount == null
  const info = st.info?.[car.id] || {}
  const [usePrice, setUsePrice] = useState(true)
  const go = () => {
    addEntries(rows)
    if (all.purchase && usePrice && !info.price) set({ info: { ...st.info, [car.id]: { ...info, price: String(all.purchase.amount), bought: info.bought || all.purchase.date } } })
    setToast(t.more.imported(rows.length)); onClose()
  }
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet impsheet" role="dialog" aria-modal="true" aria-labelledby="imp-title">
        <header>
          <h2 id="imp-title">{I.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{name}, {I.rows(table.rows.length)}. {I.help}</p>
        <div className="imp-map">
          {FIELDS.map((k) => (
            <label key={k} className="field">
              <span>{I.fields[k]}{(k === 'date' || k === 'amount') && <small> *</small>}</span>
              <span className="input input-select">
                <select value={map[k] ?? -1} onChange={(e) => setMap((m) => ({ ...m, [k]: +e.target.value < 0 ? undefined : +e.target.value }))}>
                  <option value={-1}>{I.none}</option>
                  {table.head.map((h, i) => <option key={i} value={i}>{h || I.col(i + 1)}{sample(i) ? ` (${sample(i)})` : ''}</option>)}
                </select>
                <Icon name="chevron" size={18} />
              </span>
            </label>
          ))}
        </div>
        {needs ? <p className="odo-warn" role="alert"><Icon name="alert" size={18} />{I.needs}</p> : (
          <>
            <p className="export-count" aria-live="polite">{rows.length ? t.exp.count(rows.length, fmt.money(total)) : I.nothing}</p>
            {kinds.length > 0 && <p className="sub">{kinds.map(([k, n]) => `${t.kind[k]}: ${n}`).join(', ')}</p>}
            {all.length - fresh.length > 0 && (
              <label className="switch">
                <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} />
                <span className="switch-track" aria-hidden="true" />
                <span className="switch-text"><b>{I.skip(all.length - fresh.length)}</b><small>{I.skipHint}</small></span>
              </label>
            )}
            {all.purchase && !info.price && (
              <label className="switch">
                <input type="checkbox" checked={usePrice} onChange={(e) => setUsePrice(e.target.checked)} />
                <span className="switch-track" aria-hidden="true" />
                <span className="switch-text"><b>{I.purchase(fmt.money(all.purchase.amount))}</b><small>{I.purchaseHint}</small></span>
              </label>
            )}
            {table.rows.length - all.length - (all.purchase ? 1 : 0) > 0 && <p className="sub">{I.unread(table.rows.length - all.length - (all.purchase ? 1 : 0))}</p>}
          </>
        )}
        <footer>
          <button type="button" className="btn" onClick={onClose}>{t.fuel.cancel}</button>
          <button type="button" className="btn btn-primary" disabled={needs || !rows.length} onClick={go}>{I.go(rows.length, `${car.make} ${car.name}`)}</button>
        </footer>
      </div>
    </div>
  )
}

export function DupSheet({ onClose }) {
  const { t, fmt, entries, removeEntry, openEntry } = useApp()
  const D = t.dup
  useEsc(onClose)
  const groups = useMemo(() => duplicates(entries), [entries])
  const what = (e) => [t.kind[e.kind], e.station || e.workshop || e.note].filter(Boolean).join(', ')
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet dupsheet" role="dialog" aria-modal="true" aria-labelledby="dup-title">
        <header>
          <h2 id="dup-title">{D.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{groups.length ? D.help : D.none}</p>
        {groups.map((g) => (
          <section key={g.items.map((e) => e.id).join()} className="dup-group">
            <h3>{g.why === 'sameDay' ? D.sameDay(fmt.dmy(g.items[0].date)) : D.repeat(g.items.length)}<b>{fmt.money(g.items[0].amount)}</b></h3>
            <ul>
              {g.items.map((e) => (
                <li key={e.id}>
                  <button className="dup-open" onClick={() => { onClose(); openEntry(e) }}>
                    <span className="odo-when">{fmt.dmy(e.date)}</span><span className="odo-what">{what(e)}</span>
                  </button>
                  {e.mine && <button className="btn btn-small btn-danger" onClick={() => removeEntry(e.id)}>{D.del}</button>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <footer><span /><button className="btn btn-primary" onClick={onClose}>{D.done}</button></footer>
      </div>
    </div>
  )
}
