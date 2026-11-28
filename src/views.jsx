// Presentation pieces: empty states, the loading skeleton, the month calendar and the car's timeline.
import { useEffect, useMemo, useState } from 'react'
import { isoDay, parseDay, monthKey } from './data.js'
import { useApp, Icon, EntryRow } from './ui.jsx'

// A drawn empty state: a quiet stretch of road with whatever is missing named beneath it.
export function Empty({ title, text, action, onAction, icon = 'log' }) {
  return (
    <div className="empty-state">
      <svg className="empty-art" viewBox="0 0 220 110" aria-hidden="true">
        <path className="e-hill" d="M0 86 C40 60 70 60 110 78 S190 70 220 60 V110 H0Z" />
        <path className="e-road" d="M-10 104 C60 84 150 96 230 78" />
        <path className="e-dash" d="M-10 104 C60 84 150 96 230 78" />
        <circle className="e-sun" cx="168" cy="34" r="15" />
      </svg>
      <span className="empty-ico"><Icon name={icon} size={22} /></span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action && <button className="btn btn-small btn-primary" onClick={onAction}>{action}</button>}
    </div>
  )
}

// The shape of the home screen while the account's data is on its way.
export function Skeleton({ label }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      <div className="sk sk-hero" />
      <div className="sk sk-line w60" /><div className="sk sk-line w30" />
      <div className="sk-row"><div className="sk sk-card" /><div className="sk sk-card" /></div>
      <div className="sk sk-block" />
      {[0, 1, 2].map((i) => <div key={i} className="sk-item"><div className="sk sk-dot" /><div><div className="sk sk-line w60" /><div className="sk sk-line w30" /></div></div>)}
    </div>
  )
}

// One month as a grid. Each day carries a dot per category that has an entry; a tapped day lists its entries.
export function CalendarView({ entries, cat }) {
  const { t, fmt, st, now } = useApp()
  const shown = useMemo(() => entries.filter((e) => cat === 'all' || e.cat === cat), [entries, cat])
  const last = shown.length ? shown[shown.length - 1].date : now
  const [ym, setYm] = useState(() => [last.getFullYear(), last.getMonth()])
  const [day, setDay] = useState(null)
  const byDay = useMemo(() => { const m = new Map(); for (const e of shown) { const k = isoDay(e.date); m.set(k, [...(m.get(k) || []), e]) } return m }, [shown])
  const [y, m] = ym
  const first = new Date(y, m, 1), offset = (first.getDay() + 6) % 7, count = new Date(y, m + 1, 0).getDate()
  const cells = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  const key = (d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const total = [...byDay].filter(([k]) => k.startsWith(key(1).slice(0, 7))).reduce((a, [, es]) => a + es.reduce((b, e) => b + e.amount, 0), 0)
  const names = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(st.lang === 'hu' ? 'hu-HU' : 'en-GB', { weekday: 'short' }).replace('.', '').slice(0, 2)), [st.lang])
  const go = (d) => { const n = new Date(y, m + d, 1); setYm([n.getFullYear(), n.getMonth()]); setDay(null) }
  const today = isoDay(now), list = day ? byDay.get(day) || [] : []
  const span = shown.length ? [monthKey(shown[0].date), monthKey(shown[shown.length - 1].date)] : null, cur = key(1).slice(0, 7)
  return (
    <section className="cal">
      <header className="cal-head">
        <button className="icon-btn" aria-label={t.stats.earlier} disabled={span && cur <= span[0]} onClick={() => go(-1)}><Icon name="chevron" size={20} /></button>
        <div><h2>{fmt.monthLong(cur)}</h2><span className="sub">{total ? fmt.money(total) : t.cal.nothing}</span></div>
        <button className="icon-btn" aria-label={t.stats.later} disabled={span && cur >= span[1]} onClick={() => go(1)}><Icon name="chevron" size={20} /></button>
      </header>
      <div className="cal-grid" role="grid" aria-label={fmt.monthLong(cur)} key={cur}>
        {names.map((n, i) => <span key={i} className="cal-wd" aria-hidden="true">{n}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />
          const k = key(d), es = byDay.get(k), cats = es ? [...new Set(es.map((e) => e.cat))] : []
          return (
            <button key={k} role="gridcell" className={`cal-day${es ? ' has' : ''}${k === day ? ' on' : ''}${k === today ? ' today' : ''}`} disabled={!es}
              aria-label={`${fmt.dmy(parseDay(k))}${es ? `, ${t.cal.count(es.length)}` : ''}`} aria-pressed={k === day} onClick={() => setDay(k === day ? null : k)}>
              <span>{d}</span>
              <i className="cal-dots">{cats.map((c) => <b key={c} style={{ background: `var(--c-${c})` }} />)}</i>
            </button>
          )
        })}
      </div>
      {day && (
        <div className="cal-list">
          <header><h3>{fmt.date(parseDay(day))}</h3><span>{fmt.money(list.reduce((a, e) => a + e.amount, 0))}</span></header>
          <ul className="rows">{list.map((e) => <EntryRow key={e.id} e={e} thumbs />)}</ul>
        </div>
      )}
      {!day && <p className="sub cal-hint">{t.cal.hint}</p>}
    </section>
  )
}

// The milestones of a car's life, newest first.
export function milestones(car, entries, info, now, t, fmt) {
  const out = []
  if (info?.bought) out.push({ date: parseDay(info.bought), kind: 'buy', title: t.tl.bought, text: info.price ? fmt.money(+String(info.price).replace(/\D/g, '')) : '' })
  // One workshop visit is often logged line by line; it is one milestone, with the lines added up.
  const visits = new Map()
  for (const e of entries) {
    if (e.kind === 'inspection') { out.push({ date: e.date, kind: 'check', title: t.kind.inspection, text: [e.workshop, fmt.money(e.amount)].filter(Boolean).join(', '), entry: e }); continue }
    if (e.cat !== 'maint') continue
    const k = `${isoDay(e.date)}|${e.workshop || ''}`, v = visits.get(k) || { date: e.date, workshop: e.workshop, total: 0, n: 0, top: e }
    v.total += e.amount; v.n += 1; if (e.amount > v.top.amount) v.top = e
    visits.set(k, v)
  }
  for (const v of [...visits.values()].filter((x) => x.total >= 50000).sort((x, y) => y.total - x.total).slice(0, 10)) {
    out.push({ date: v.date, kind: 'big', title: `${v.top.note || t.kind[v.top.kind]}${v.n > 1 ? ` ${t.tl.andMore(v.n - 1)}` : ''}`, text: [v.workshop, fmt.money(v.total)].filter(Boolean).join(', '), entry: v.n === 1 ? v.top : null })
  }
  for (const s of info?.tyres?.swaps || []) out.push({ date: parseDay(s.date), kind: 'tyre', title: t.rem[`tyres-${s.to}`], text: s.odo ? `${fmt.int(s.odo)} km` : '' })
  // every 50 000 km passed, dated by the first entry that shows it
  let mark = null
  for (const e of entries) {
    if (!(e.odo > 0)) continue
    const step = Math.floor(e.odo / 50000)
    if (mark != null && step > mark) out.push({ date: e.date, kind: 'km', title: `${fmt.int(step * 50000)} km`, text: t.tl.passed })
    mark = Math.max(mark ?? step, step)
  }
  const firstE = entries[0]
  if (firstE && !info?.bought) out.push({ date: firstE.date, kind: 'start', title: t.tl.firstEntry, text: '' })
  return out.sort((a, b) => b.date - a.date)
}

export function TimelineSheet({ onClose }) {
  const { t, fmt, car, entries, st, now, openEntry } = useApp()
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
  const items = useMemo(() => milestones(car, entries, st.info?.[car.id], now, t, fmt), [car, entries, st.info, now, st.lang])
  const total = entries.reduce((a, e) => a + e.amount, 0)
  let year = null
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet tlsheet" role="dialog" aria-modal="true" aria-labelledby="tl-title">
        <header>
          <h2 id="tl-title">{t.tl.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}. {t.tl.sum(entries.length, fmt.money(total))}</p>
        {!items.length && <p className="sub">{t.tl.none}</p>}
        <ol className="timeline">
          <li className="tl-now"><i /><div><b>{t.tl.today}</b><span className="sub">{fmt.date(now)}</span></div></li>
          {items.map((it, i) => {
            const y = it.date.getFullYear(), head = y !== year
            year = y
            const body = <><b>{it.title}</b><span className="sub">{[fmt.date(it.date), it.text].filter(Boolean).join(', ')}</span></>
            return (
              <li key={i} className={`tl-${it.kind}`} style={{ '--d': `${Math.min(i, 12) * 45}ms` }}>
                {head && <span className="tl-year">{y}</span>}
                <i />
                {it.entry ? <button className="tl-body" onClick={() => { onClose(); openEntry(it.entry) }}>{body}</button> : <div className="tl-body">{body}</div>}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
