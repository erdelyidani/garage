import { createContext, useContext, useRef, useState } from 'react'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

const P = {
  home: <><path d="M4 20V9.5L12 4l8 5.5V20" /><path d="M8 20v-6h8v6M8 17h8" /></>,
  log: <><path d="M8 6h12M8 12h12M8 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
  stats: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>,
  reminders: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  fuel: <><path d="M5 20V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v14M4 20h11" /><path d="M7 8h5v4H7zM14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3" /></>,
  maint: <path d="M14.5 6.5a4 4 0 0 0 5 5L11 20a2.1 2.1 0 0 1-3-3l8.5-8.5a4 4 0 0 0-2-2z M19.5 4.5l-3 3" />,
  fixed: <><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>,
  other: <><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></>,
  camera: <><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  chevron: <path d="M7 10l5 5 5-5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
  pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  target: <><circle cx="12" cy="12" r="6" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="1.5" /></>,
  download: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" />,
  share: <><path d="M12 15V4M8 7.5l4-4 4 4" /><path d="M7 11H5.5v9.5h13V11H17" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  arrow: <path d="M7 17L17 7M9 7h8v8" />,
  clip: <path d="M19 11.5l-7.2 7.2a4.2 4.2 0 0 1-6-6l7.6-7.6a2.8 2.8 0 0 1 4 4l-7.5 7.5a1.4 1.4 0 0 1-2-2l6.8-6.8" />,
  doc: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  edit: <><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M13.5 8.5l3 3" /></>,
  alert: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>,
}

export function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  )
}

export function Segmented({ value, options, onChange, label }) {
  const at = options.findIndex(([v]) => v === value), i = Math.max(0, at)
  return (
    <div className={`seg${at < 0 ? ' seg-none' : ''}`} role="radiogroup" aria-label={label} style={{ '--i': i, '--n': options.length }}>
      <span className="seg-thumb" aria-hidden="true" />
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={(e) => onChange(v, e)}>{text}</button>
      ))}
    </div>
  )
}

// A generic three-box saloon, drawn as a placeholder until the owner adds a photo.
// It drives in once when the screen opens; in dark themes the headlight comes on after it stops.
const Wheel = ({ cx }) => (
  <g className="wheel">
    <circle cx={cx} cy="132" r="24" fill="var(--hero-ink)" />
    <circle cx={cx} cy="132" r="11" fill="var(--hero-b)" fillOpacity=".75" />
    <path d={`M${cx - 11} 132h22M${cx} 121v22`} stroke="var(--hero-ink)" strokeWidth="3" />
  </g>
)
export function CarArt() {
  return (
    <svg className="car-art" viewBox="0 0 400 170" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <ellipse cx="200" cy="150" rx="170" ry="9" className="car-shadow" />
      <path d="M-40 157h480" className="road" />
      <g className="car">
        <path fill="var(--hero-ink)" d="M22 118c0-13 10-19 32-23l52-10c20-22 45-32 80-34h52c30 2 52 14 72 32l42 8c20 4 28 12 28 26v6c0 6-4 9-10 9h-28a31 31 0 0 0-62 0H130a31 31 0 0 0-62 0H32c-7 0-10-4-10-10z" />
        <path fill="var(--hero-b)" fillOpacity=".85" d="M121 85c16-18 36-25 66-26h9v26zM206 59h31c24 2 42 12 56 26h-87z" />
        <Wheel cx={99} /><Wheel cx={311} />
        <path className="lamps" d="M364 104h14M24 108h10" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function EntryRow({ e, thumbs, swipe, span }) {
  const { t, fmt, fileCount, openEntry, atts, openEdit, removeEntry, setToast } = useApp()
  // On a touch screen a row slides left to show Edit and Delete.
  const [dx, setDx] = useState(0)
  const g = useRef(null)
  const moved = useRef(false)
  const can = swipe && e.mine
  const touch = can ? {
    onPointerDown: (ev) => { if (ev.pointerType !== 'mouse') g.current = { x: ev.clientX, y: ev.clientY, base: dx, on: false } },
    onPointerMove: (ev) => {
      const s = g.current
      if (!s) return
      const mx = ev.clientX - s.x, my = ev.clientY - s.y
      if (!s.on) { if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { g.current = null; return } if (Math.abs(mx) < 10) return; s.on = true }
      setDx(Math.max(-150, Math.min(0, s.base + mx)))
    },
    onPointerUp: () => { const s = g.current; g.current = null; if (s?.on) { s.moved = true; setDx((v) => (v < -60 ? -136 : 0)); moved.current = true; setTimeout(() => { moved.current = false }, 50) } },
    onPointerCancel: () => { g.current = null; setDx((v) => (v < -60 ? -136 : 0)) },
  } : {}
  const ppl = span && e.type === 'fuel' && e.litres > 0 && !e.litresEst ? e.amount / e.litres : null
  const where = ppl != null && span[1] > span[0] ? (ppl - span[0]) / (span[1] - span[0]) : null
  const n = fileCount[e.id] || 0
  const sub = e.type === 'fuel'
    ? [e.litres > 0 && `${e.litresEst ? '≈ ' : ''}${fmt.n1(e.litres)} l`, e.station, e.full === false && t.log.partial].filter(Boolean).join(', ')
    : [e.workshop, e.note, e.odo && `${fmt.int(e.odo)} km`].filter(Boolean).join(', ')
  return (
    <li data-f={`e-${e.id}`} className={can ? 'swipe' : undefined}>
      {can && dx < 0 && (
        <span className="row-actions">
          <button onClick={() => { setDx(0); openEdit(e) }}><Icon name="edit" size={18} />{t.entry.edit}</button>
          <button className="del" onClick={() => { removeEntry(e.id); setToast(t.entry.deleted) }}><Icon name="close" size={18} />{t.dup.del}</button>
        </span>
      )}
      <button className="row" {...touch} style={dx ? { transform: `translateX(${dx}px)`, transition: g.current?.on ? 'none' : undefined } : undefined}
        onClick={(ev) => { if (moved.current) return; if (dx) return setDx(0); openEntry(e, ev.currentTarget.getBoundingClientRect()) }}>
        <span className="row-ico" style={{ '--k': `var(--c-${e.cat})` }}><Icon name={e.cat} size={18} /></span>
        <span className="row-main">
          <span className="row-title">{t.kind[e.kind]}{e.tag && <span className="tag">{e.tag}</span>}</span>
          <span className="row-sub">{fmt.day(e.date)}{sub ? `, ${sub}` : ''}</span>
          {where != null && <span className="row-price" title={`${fmt.n1(ppl)} Ft/l`}><i style={{ '--p': `${Math.round(where * 100)}%` }} /><small>{fmt.n1(ppl)} Ft/l</small></span>}
        </span>
        <span className="row-end">
          <span className="row-amt">{fmt.money(e.amount)}</span>
          {n > 0 && <span className="row-files"><Icon name="clip" size={14} />{t.entry.fileCount(n)}</span>}
        </span>
        {thumbs && n > 0 && (
          <span className="row-thumbs">
            {atts.filter((a) => a.entryId === e.id && a.thumb).slice(0, 4).map((a) => <img key={a.id} src={a.thumb} alt="" />)}
          </span>
        )}
      </button>
    </li>
  )
}

export function StatusTag({ status }) {
  const { t } = useApp()
  return (
    <span className={`status status-${status}`}>
      <Icon name={status === 'ok' ? 'check' : status === 'soon' ? 'clock' : 'alert'} size={14} />
      {t.rem.status[status]}
    </span>
  )
}

export const remTitle = (r, t) => r.title || (r.plan ? t.plan.items[r.plan] : t.rem[r.id])

export function remText(r, t, fmt) {
  if (r.daysLeft == null) return r.kmLeft != null ? t.rem.inKm(fmt.int(Math.max(0, r.kmLeft))) : ''
  const days = r.daysLeft < 0 ? t.rem.overdueDays(-r.daysLeft) : t.rem.inDays(r.daysLeft)
  if (r.kmLeft == null) return days
  return `${r.kmLeft < 0 ? t.plan.overKm(fmt.int(-r.kmLeft)) : t.rem.inKm(fmt.int(r.kmLeft))} ${t.rem.or} ${days}`
}

export function CarPicker({ compact }) {
  const { cars, car, set, t } = useApp()
  return (
    <label className={`car-pick${compact ? ' car-pick-compact' : ''}`}>
      <span className="sr">{t.home.switchCar}</span>
      <select value={car.id} onChange={(e) => set({ carId: e.target.value })}>
        {cars.map((c) => <option key={c.id} value={c.id}>{c.make} {c.name}</option>)}
      </select>
      <Icon name="chevron" size={18} />
    </label>
  )
}


// The Garage mark: the garage at night, door rolling up, headlights already on inside.
// It keeps its own colours in every design. To change the logo, replace the shapes here and the
// files public/favicon.svg and public/icon-*.png.
export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 512 512"><defs>
<linearGradient id="c-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#23314f"/><stop offset="1" stopColor="#0d1424"/></linearGradient>
<linearGradient id="c-slat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3f6fb"/><stop offset="1" stopColor="#b9c3d6"/></linearGradient>
<radialGradient id="c-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#fff6c9" stopOpacity=".95"/><stop offset=".35" stopColor="#ffd76a" stopOpacity=".45"/><stop offset="1" stopColor="#ffd76a" stopOpacity="0"/></radialGradient>
<linearGradient id="c-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd76a" stopOpacity=".0"/><stop offset="1" stopColor="#ffd76a" stopOpacity=".28"/></linearGradient>
</defs>
<rect width="512" height="512" fill="url(#c-bg)"/>
<rect x="78" y="86" width="356" height="350" rx="30" fill="#070b14"/>
<path d="M150 436L196 372H316L362 436Z" fill="url(#c-floor)"/>
<circle cx="182" cy="340" r="78" fill="url(#c-glow)"/><circle cx="330" cy="340" r="78" fill="url(#c-glow)"/>
<rect x="150" y="328" width="64" height="24" rx="12" fill="#fffbe6"/><rect x="298" y="328" width="64" height="24" rx="12" fill="#fffbe6"/>
<rect x="232" y="333" width="48" height="6" rx="3" fill="#33415f"/><rect x="232" y="345" width="48" height="6" rx="3" fill="#33415f"/>
<rect x="96" y="104" width="320" height="34" rx="9" fill="url(#c-slat)"/><rect x="96" y="146" width="320" height="34" rx="9" fill="url(#c-slat)"/><rect x="96" y="188" width="320" height="34" rx="9" fill="url(#c-slat)"/><rect x="96" y="230" width="320" height="34" rx="9" fill="url(#c-slat)"/>
<rect x="78" y="86" width="356" height="350" rx="30" fill="none" stroke="#3b4c70" strokeWidth="10"/></svg>
    </span>
  )
}
