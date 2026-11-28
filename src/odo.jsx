// Odometer readings over time, corrected by hand: drag a point up or down, or type the value.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, Icon } from './ui.jsx'
import { useWidth, niceScale } from './charts.jsx'
import { typicalCons, consBand } from './data.js'

const PAD = { l: 46, r: 14, t: 16, b: 26 }
const H = 280
const STEP = 10

// Readings missing from the log are placed on a straight line between the known ones around them.
export function estimate(rows, vals, floor) {
  const n = rows.length, out = new Array(n)
  // nearest known reading before and after each row, found in two sweeps
  const prev = new Array(n), next = new Array(n)
  let p = -1
  for (let i = 0; i < n; i++) { prev[i] = p; if (vals[rows[i].id] > 0) p = i }
  let q = -1
  for (let i = n - 1; i >= 0; i--) { next[i] = q; if (vals[rows[i].id] > 0) q = i }
  for (let i = 0; i < n; i++) {
    const v = vals[rows[i].id]
    if (v > 0) { out[i] = v; continue }
    const a = prev[i] >= 0 ? { t: +rows[prev[i]].date, v: vals[rows[prev[i]].id] } : null
    const b = next[i] >= 0 ? { t: +rows[next[i]].date, v: vals[rows[next[i]].id] } : null
    if (a && b) out[i] = b.t === a.t ? a.v : Math.round(a.v + ((b.v - a.v) * (+rows[i].date - a.t)) / (b.t - a.t))
    else out[i] = a ? a.v : b ? Math.max(floor || 0, Math.min(b.v, floor || b.v)) : floor || 0
  }
  return out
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
  // the visible stretch of time, [from, to]; null shows everything. A long history opens on its last year.
  const [view, setView] = useState(() => (rows.length > 250 ? [+rows[rows.length - 1].date - 365 * 864e5, Math.max(+rows[rows.length - 1].date, +rows[0].date + 864e5)] : null))
  const touch = useRef(new Map())
  const gest = useRef(null)
  const svgRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  // The starting figure given with the car helps place early gaps, unless the log already contradicts it.
  const est = useMemo(() => {
    const known = rows.map((r) => vals[r.id]).filter((v) => v > 0)
    return estimate(rows, vals, car.startOdo && (!known.length || car.startOdo <= Math.min(...known)) ? car.startOdo : 0)
  }, [rows, vals, car.startOdo])
  const bad = useMemo(() => outOfOrder(rows, vals), [rows, vals])
  const changed = rows.filter((r) => (vals[r.id] || null) !== orig[r.id])
  // Full-tank intervals whose consumption cannot be right, with the reading that would make each one fit
  // the car's usual figure. Either end of the interval can be the wrong one, so both corrections are offered
  // when they stay between the neighbouring readings.
  const typ = useMemo(() => typicalCons(entries), [entries])
  const fixes = useMemo(() => {
    if (!typ) return []
    const [lo, hi] = consBand(typ), out = []
    const known = rows.map((r) => ({ id: r.id, t: +r.date, v: vals[r.id] })).filter((k) => k.v > 0)
    const at = new Map(known.map((k, i) => [k.id, i]))
    const fits = (id, v) => { const i = at.get(id); return i != null && v > (known[i - 1]?.v ?? 0) && v < (known[i + 1]?.v ?? Infinity) }
    let from = null, acc = 0
    for (const r of rows) {
      if (r.type !== 'fuel') continue
      const odo = vals[r.id], litres = r.litres
      if (!(litres > 0) || !(odo > 0)) { from = null; acc = 0; continue }
      if (r.full === false) { acc += litres; continue }
      if (from && odo > from.odo) {
        const L = acc + litres, cons = (L / (odo - from.odo)) * 100
        if (cons < lo || cons > hi) {
          const km = Math.round(((L / typ) * 100) / 10) * 10
          out.push({ id: r.id, from, to: { id: r.id, odo, date: r.date }, L, cons, low: cons < lo,
            setTo: fits(r.id, from.odo + km) ? from.odo + km : null, setFrom: fits(from.id, odo - km) ? odo - km : null })
        }
      }
      from = { id: r.id, odo, date: r.date }; acc = 0
    }
    return out
  }, [rows, vals, typ])
  const missing = rows.filter((r) => !(vals[r.id] > 0)).length

  const DAY = 864e5
  const f0 = rows.length ? +rows[0].date : 0, f1 = rows.length ? Math.max(+rows[rows.length - 1].date, f0 + DAY) : 1
  const [t0, t1] = view || [f0, f1]
  const MIN = Math.min(f1 - f0, 21 * DAY)
  const clampView = (a, b) => {
    let span = Math.max(MIN, Math.min(f1 - f0, b - a))
    if (span >= f1 - f0 - DAY) return null
    a = Math.max(f0, Math.min(f1 - span, a))
    return [a, a + span]
  }
  const zoomAt = (factor, at = (t0 + t1) / 2) => setView(clampView(at - (at - t0) * factor, at + (t1 - at) * factor))
  const inView = (r) => +r.date >= t0 - 1 && +r.date <= t1 + 1
  const live = useMemo(() => {
    let all = rows.map((r, i) => (inView(r) ? est[i] : 0)).filter((v) => v > 0)
    if (!all.length) all = est.filter((v) => v > 0)
    if (!all.length) return niceScale(0, 1000)
    const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(500, (hi - lo) * 0.08)
    return niceScale(Math.max(0, lo - pad), hi + pad, 4)
  }, [est, t0, t1])
  const sc = frozen || live
  const iw = Math.max(1, w - PAD.l - PAD.r), ih = H - PAD.t - PAD.b
  const x = (d) => PAD.l + ((+d - t0) / (t1 - t0)) * iw
  const unX = (px) => t0 + ((px - PAD.l) / iw) * (t1 - t0)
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
  const up = (e) => {
    drag.current = null; setFrozen(null)
    if (e) touch.current.delete(e.pointerId)
    gest.current = null
  }
  // On the empty part of the chart: one finger moves through time, two fingers zoom.
  const bgDown = (e) => {
    if (drag.current || e.target.closest?.('.odo-pt')) return
    touch.current.set(e.pointerId, e.clientX)
    const xs = [...touch.current.values()]
    const box = e.currentTarget.getBoundingClientRect()
    gest.current = { t0, t1, box, xs, cx: xs.reduce((a, b) => a + b, 0) / xs.length, dist: xs.length > 1 ? Math.abs(xs[0] - xs[1]) : 0 }
  }
  const bgMove = (e) => {
    if (drag.current) return move(e)
    const g = gest.current
    if (!g || !touch.current.has(e.pointerId)) return
    touch.current.set(e.pointerId, e.clientX)
    const xs = [...touch.current.values()], cx = xs.reduce((a, b) => a + b, 0) / xs.length
    const span = g.t1 - g.t0, perPx = span / iw
    if (xs.length > 1 && g.dist > 10) {
      const k = Math.max(0.05, Math.abs(xs[0] - xs[1])) / g.dist
      const at = g.t0 + ((g.cx - g.box.left - PAD.l) / iw) * span
      const ns = span / k, a = at - ((cx - g.box.left - PAD.l) / iw) * ns
      setView(clampView(a, a + ns))
    } else if (xs.length === 1 && view && Math.abs(cx - g.cx) > 4) {
      const a = g.t0 - (cx - g.cx) * perPx
      setView(clampView(a, a + span))
    }
  }
  // Trackpad pinch and Ctrl + wheel zoom, a sideways swipe moves through time.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e) => {
      const zoom = e.ctrlKey || e.metaKey, side = Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (!zoom && !(side && view)) return
      e.preventDefault()
      if (zoom) zoomAt(Math.exp(e.deltaY * 0.01), unX(e.clientX - el.getBoundingClientRect().left))
      else { const d = (e.deltaX / iw) * (t1 - t0); setView(clampView(t0 + d, t1 + d)) }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  const key = (r, i) => (e) => {
    const by = { ArrowUp: 100, ArrowDown: -100, PageUp: 1000, PageDown: -1000 }[e.key]
    if (!by) return
    e.preventDefault()
    put(r.id, Math.max(1, (vals[r.id] || est[i]) + by))
  }

  const years = useMemo(() => {
    const out = []
    if (!rows.length) return out
    const months = (t1 - t0) / (30.4 * DAY), step = months > 30 ? 12 : months > 14 ? 6 : months > 7 ? 3 : months > 3.5 ? 2 : 1
    const a = new Date(t0)
    for (let d = new Date(a.getFullYear(), a.getMonth() + 1, 1); +d <= t1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      if (d.getMonth() % step === 0) out.push({ d, label: d.getMonth() === 0 || step === 12 ? String(d.getFullYear()) : fmt.month(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`), year: d.getMonth() === 0 })
    }
    return out
  }, [rows, t0, t1])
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
              <svg ref={svgRef} width={w} height={H} role="group" aria-label={O.title} onPointerDown={bgDown} onPointerMove={bgMove} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { touch.current.delete(e.pointerId) }}>
                {sc.ticks.map((v) => (
                  <g key={v}>
                    <line className="grid" x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} />
                    <text className="tick" x={PAD.l - 8} y={y(v) + 4} textAnchor="end">{fmt.compact(v)}</text>
                  </g>
                ))}
                {years.map(({ d, label, year }) => (
                  <g key={+d}>
                    <line className="grid" x1={x(d)} x2={x(d)} y1={PAD.t} y2={PAD.t + ih} />
                    <text className={`tick${year ? ' tick-year' : ''}`} x={x(d)} y={H - 6} textAnchor="middle">{label}</text>
                  </g>
                ))}
                <clipPath id="odo-clip"><rect x={PAD.l} y="0" width={iw} height={H} /></clipPath>
                <path className="odo-line" d={path} clipPath="url(#odo-clip)" />
                {rows.map((r, i) => [r, i]).sort((a, b) => (vals[a[0].id] > 0) - (vals[b[0].id] > 0) || (a[0].id === sel) - (b[0].id === sel)).filter(([r]) => inView(r)).map(([r, i]) => {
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
                {selRow && inView(selRow) && (() => {
                  const px = x(selRow.date), py = y(est[si]), label = `${fmt.int(est[si])} km`
                  const tw = label.length * 7.4 + 16, bx = Math.max(PAD.l, Math.min(w - PAD.r - tw, px - tw / 2)), by = py > PAD.t + 40 ? py - 38 : py + 14
                  return <g className="odo-tip" pointerEvents="none"><rect x={bx} y={by} width={tw} height="24" rx="8" /><text x={bx + tw / 2} y={by + 16} textAnchor="middle">{label}</text></g>
                })()}
              </svg>
            )}
          </div>
          <div className="odo-zoom">
            <button type="button" className="icon-btn" aria-label={O.zoomOut} title={O.zoomOut} disabled={!view} onClick={() => zoomAt(2)}><Icon name="minus" size={20} /></button>
            <button type="button" className="icon-btn" aria-label={O.zoomIn} title={O.zoomIn} disabled={t1 - t0 <= MIN} onClick={() => zoomAt(0.5, selRow && inView(selRow) ? +selRow.date : undefined)}><Icon name="plus" size={20} /></button>
            <button type="button" className="chip" disabled={!view} onClick={() => setView(null)}>{O.zoomAll}</button>
            <span className="sub">{view ? `${fmt.dmy(new Date(t0))} – ${fmt.dmy(new Date(t1))}` : O.zoomHint}</span>
          </div>
          <ul className="odo-key">
            <li><i className="k-known" />{O.logged}</li>
            <li><i className="k-est" />{O.estimated}</li>
            {bad.size > 0 && <li><i className="k-bad" />{O.badKey}</li>}
          </ul>

          {bad.size > 0 && <p className="odo-warn" role="status"><Icon name="alert" size={18} />{O.badNote(bad.size)}</p>}

          {fixes.length > 0 && (
            <section className="odo-fixes">
              <h3>{O.fixTitle(fixes.length)}</h3>
              <p className="sub">{O.fixHelp(fmt.n1(typ))}</p>
              <ul>
                {fixes.slice(0, 12).map((x) => (
                  <li key={x.id}>
                    <button className="fix-where" onClick={() => { pick(x.id, true); setView(clampView(+x.from.date - 30 * DAY, +x.to.date + 30 * DAY)) }}>
                      <b>{fmt.dmy(x.from.date)} – {fmt.dmy(x.to.date)}</b>
                      <span className="sub">{O.fixLine(fmt.int(x.to.odo - x.from.odo), fmt.n1(x.L), fmt.n1(x.cons))} {x.low ? O.fixLow : O.fixHigh}</span>
                    </button>
                    <div className="loc-actions">
                      {x.setTo && <button className="chip" onClick={() => { put(x.id, x.setTo); pick(x.id, true) }}>{O.fixTo(fmt.dmy(x.to.date), fmt.int(x.setTo))}</button>}
                      {x.setFrom && <button className="chip" onClick={() => { put(x.from.id, x.setFrom); pick(x.from.id, true) }}>{O.fixTo(fmt.dmy(x.from.date), fmt.int(x.setFrom))}</button>}
                      {!x.setTo && !x.setFrom && <span className="sub">{O.fixNone}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="odo-tools">
            <button type="button" className="chip-btn chip" disabled={!missing} onClick={() => setVals((s) => Object.fromEntries(rows.map((r, i) => [r.id, s[r.id] > 0 ? s[r.id] : est[i] > 0 ? Math.round(est[i] / STEP) * STEP : null])))}>{O.fill(missing)}</button>
            <button type="button" className="chip-btn chip" disabled={!changed.length} onClick={() => setVals(orig)}>{O.undo}</button>
          </div>

          <ol className="odo-list" ref={listRef}>
            {rows.map((r, i) => (!inView(r) ? null : (
              <li key={r.id} data-id={r.id} className={`${sel === r.id ? 'on' : ''}${bad.has(r.id) ? ' bad' : ''}`}>
                <label>
                  <span className="odo-when">{fmt.dmy(r.date)}</span>
                  <span className="odo-what">{what(r)}</span>
                  <span className="input"><input inputMode="numeric" autoComplete="off" value={vals[r.id] ?? ''} placeholder={est[i] > 0 ? `≈ ${fmt.int(est[i])}` : ''}
                    onFocus={() => pick(r.id)} onChange={(e) => put(r.id, +e.target.value.replace(/\D/g, '').slice(0, 7))} /><i>km</i></span>
                </label>
              </li>
            )))}
          </ol>
          {view && <p className="sub">{O.listInView}</p>}
        </>}

        <footer>
          <button type="button" className="btn" onClick={onClose}>{t.fuel.cancel}</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!changed.length}>{changed.length ? O.save(changed.length) : O.noChange}</button>
        </footer>
      </div>
    </div>
  )
}
