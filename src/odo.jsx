// Odometer readings over time, corrected by hand: drag a point up or down, or type the value.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, Icon } from './ui.jsx'
import { useWidth, niceScale } from './charts.jsx'

const PAD = { l: 46, r: 14, t: 16, b: 26 }
const H = 280
const STEP = 10

// Readings missing from the log are placed on a straight line between the known ones around them.
export function estimate(rows, vals, floor) {
  const known = rows.map((r, i) => ({ i, t: +r.date, v: vals[r.id] })).filter((k) => k.v > 0)
  return rows.map((r, i) => {
    if (vals[r.id] > 0) return vals[r.id]
    const a = [...known].reverse().find((k) => k.i < i), b = known.find((k) => k.i > i)
    if (a && b) return b.t === a.t ? a.v : Math.round(a.v + ((b.v - a.v) * (+r.date - a.t)) / (b.t - a.t))
    return a ? a.v : b ? Math.max(floor || 0, Math.min(b.v, floor || b.v)) : floor || 0
  })
}

// A reading is out of order when an earlier date already shows more kilometres.
export function outOfOrder(rows, vals) {
  const bad = new Set()
  let top = null
  for (const r of rows) {
    const v = vals[r.id]
    if (!(v > 0)) continue
    if (top && v < top.v && +r.date > +top.date) { bad.add(r.id); continue }
    if (!top || v >= top.v) top = { v, date: r.date }
  }
  return bad
}

export function OdoSheet({ onClose }) {
  const { t, fmt, car, entries, setOdos, setToast } = useApp()
  const O = t.odo
  const rows = useMemo(() => entries.filter((e) => e.type === 'fuel' || e.type === 'service'), [entries])
  const orig = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, r.odo > 0 ? r.odo : null])), [rows])
  const [vals, setVals] = useState(orig)
  const [sel, setSel] = useState(null)
  const [frozen, setFrozen] = useState(null)   // the scale is held still while a point is dragged
  const [ref, w] = useWidth()
  const drag = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  const est = useMemo(() => estimate(rows, vals, car.startOdo), [rows, vals, car.startOdo])
  const bad = useMemo(() => outOfOrder(rows, vals), [rows, vals])
  const changed = rows.filter((r) => (vals[r.id] || null) !== orig[r.id])
  const missing = rows.filter((r) => !(vals[r.id] > 0)).length

  const t0 = rows.length ? +rows[0].date : 0, t1 = rows.length ? +rows[rows.length - 1].date : 1
  const live = useMemo(() => {
    const all = est.filter((v) => v > 0)
    if (!all.length) return niceScale(0, 1000)
    const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(500, (hi - lo) * 0.08)
    return niceScale(Math.max(0, lo - pad), hi + pad, 4)
  }, [est])
  const sc = frozen || live
  const iw = Math.max(1, w - PAD.l - PAD.r), ih = H - PAD.t - PAD.b
  const x = (d) => PAD.l + (t1 === t0 ? iw / 2 : ((+d - t0) / (t1 - t0)) * iw)
  const y = (v) => PAD.t + ih - ((v - sc.lo) / (sc.hi - sc.lo)) * ih
  const unY = (py) => sc.lo + ((PAD.t + ih - py) / ih) * (sc.hi - sc.lo)

  const put = (id, v) => setVals((s) => ({ ...s, [id]: v > 0 ? Math.round(v) : null }))
  const pick = (id, scroll) => {
    setSel(id)
    // Only the list scrolls to the row. Moving the whole sheet would slide the chart away from under the finger.
    const list = listRef.current, li = scroll && list?.querySelector(`[data-id="${id}"]`)
    if (li) list.scrollTop = li.offsetTop - list.clientHeight / 2 + li.offsetHeight / 2
  }
  const down = (r) => (e) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: r.id, box: e.currentTarget.ownerSVGElement.getBoundingClientRect(), moved: false, y0: e.clientY }
    setFrozen(live); pick(r.id, true)
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(e.clientY - d.y0) < 3) return
    d.moved = true
    const v = Math.round(unY(Math.max(PAD.t, Math.min(PAD.t + ih, e.clientY - d.box.top))) / STEP) * STEP
    put(d.id, Math.max(1, v))
  }
  const up = () => { drag.current = null; setFrozen(null) }
  const key = (r, i) => (e) => {
    const by = { ArrowUp: 100, ArrowDown: -100, PageUp: 1000, PageDown: -1000 }[e.key]
    if (!by) return
    e.preventDefault()
    put(r.id, Math.max(1, (vals[r.id] || est[i]) + by))
  }

  const years = useMemo(() => {
    const out = []
    if (!rows.length) return out
    for (let yr = rows[0].date.getFullYear() + 1; yr <= rows[rows.length - 1].date.getFullYear(); yr++) out.push(new Date(yr, 0, 1))
    return out
  }, [rows])
  const path = rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.date).toFixed(1)},${y(est[i]).toFixed(1)}`).join('')
  const si = rows.findIndex((r) => r.id === sel)
  const selRow = si >= 0 ? rows[si] : null
  const what = (r) => [t.kind[r.kind], r.station || r.workshop || r.note].filter(Boolean).join(', ')

  const save = () => {
    if (changed.length) { setOdos(Object.fromEntries(changed.map((r) => [r.id, vals[r.id] || null]))); setToast(O.saved(changed.length)) }
    onClose()
  }

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet odosheet" role="dialog" aria-modal="true" aria-labelledby="odo-title">
        <header>
          <h2 id="odo-title">{O.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}. {O.help}</p>

        {!rows.length ? <p className="sub">{O.empty}</p> : <>
          <div className="odoplot" ref={ref}>
            {w > 0 && (
              <svg width={w} height={H} role="group" aria-label={O.title} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                {sc.ticks.map((v) => (
                  <g key={v}>
                    <line className="grid" x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} />
                    <text className="tick" x={PAD.l - 8} y={y(v) + 4} textAnchor="end">{fmt.compact(v)}</text>
                  </g>
                ))}
                {years.map((d) => (
                  <g key={+d}>
                    <line className="grid" x1={x(d)} x2={x(d)} y1={PAD.t} y2={PAD.t + ih} />
                    <text className="tick tick-year" x={x(d)} y={H - 6} textAnchor="middle">{d.getFullYear()}</text>
                  </g>
                ))}
                <path className="odo-line" d={path} />
                {rows.map((r, i) => [r, i]).sort((a, b) => (vals[a[0].id] > 0) - (vals[b[0].id] > 0) || (a[0].id === sel) - (b[0].id === sel)).map(([r, i]) => {
                  const has = vals[r.id] > 0
                  const cls = `odo-pt${has ? '' : ' est'}${bad.has(r.id) ? ' bad' : ''}${sel === r.id ? ' on' : ''}${(vals[r.id] || null) !== orig[r.id] ? ' edited' : ''}`
                  return (
                    <g key={r.id} className={cls} transform={`translate(${x(r.date).toFixed(1)},${y(est[i]).toFixed(1)})`}
                      tabIndex={0} role="slider" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={sc.hi} aria-valuenow={est[i]}
                      aria-label={`${fmt.dmy(r.date)}, ${what(r)}`} aria-valuetext={`${fmt.int(est[i])} km${has ? '' : `, ${O.estimated}`}`}
                      onPointerDown={down(r)} onKeyDown={key(r, i)} onFocus={() => pick(r.id)}>
                      <circle className="hit" r={has ? 18 : 11} />
                      <circle className="dot" r={sel === r.id ? 7 : has ? 5 : 3.5} />
                    </g>
                  )
                })}
                {selRow && (() => {
                  const px = x(selRow.date), py = y(est[si]), label = `${fmt.int(est[si])} km`
                  const tw = label.length * 7.4 + 16, bx = Math.max(PAD.l, Math.min(w - PAD.r - tw, px - tw / 2)), by = py > PAD.t + 40 ? py - 38 : py + 14
                  return <g className="odo-tip" pointerEvents="none"><rect x={bx} y={by} width={tw} height="24" rx="8" /><text x={bx + tw / 2} y={by + 16} textAnchor="middle">{label}</text></g>
                })()}
              </svg>
            )}
          </div>
          <ul className="odo-key">
            <li><i className="k-known" />{O.logged}</li>
            <li><i className="k-est" />{O.estimated}</li>
            {bad.size > 0 && <li><i className="k-bad" />{O.badKey}</li>}
          </ul>

          {bad.size > 0 && <p className="odo-warn" role="status"><Icon name="alert" size={18} />{O.badNote(bad.size)}</p>}

          <div className="odo-tools">
            <button type="button" className="chip-btn chip" disabled={!missing} onClick={() => setVals((s) => Object.fromEntries(rows.map((r, i) => [r.id, s[r.id] > 0 ? s[r.id] : est[i] > 0 ? Math.round(est[i] / STEP) * STEP : null])))}>{O.fill(missing)}</button>
            <button type="button" className="chip-btn chip" disabled={!changed.length} onClick={() => setVals(orig)}>{O.undo}</button>
          </div>

          <ol className="odo-list" ref={listRef}>
            {rows.map((r, i) => (
              <li key={r.id} data-id={r.id} className={`${sel === r.id ? 'on' : ''}${bad.has(r.id) ? ' bad' : ''}`}>
                <label>
                  <span className="odo-when">{fmt.dmy(r.date)}</span>
                  <span className="odo-what">{what(r)}</span>
                  <span className="input"><input inputMode="numeric" autoComplete="off" value={vals[r.id] ?? ''} placeholder={est[i] > 0 ? `≈ ${fmt.int(est[i])}` : ''}
                    onFocus={() => pick(r.id)} onChange={(e) => put(r.id, +e.target.value.replace(/\D/g, '').slice(0, 7))} /><i>km</i></span>
                </label>
              </li>
            ))}
          </ol>
        </>}

        <footer>
          <button type="button" className="btn" onClick={onClose}>{t.fuel.cancel}</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!changed.length}>{changed.length ? O.save(changed.length) : O.noChange}</button>
        </footer>
      </div>
    </div>
  )
}
