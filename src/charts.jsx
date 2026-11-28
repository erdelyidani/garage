// One chart system: every chart is a <Plot> over the same list of months, so axes, grid,
// tooltip, hover band and keyboard behaviour are identical and the charts line up with each other.
import { useEffect, useLayoutEffect, useRef, useState, useId } from 'react'

export function useWidth() {
  const ref = useRef(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(Math.round(el.clientWidth))
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

export function niceScale(min, max, count = 4) {
  if (!(max > min)) max = min + 1
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const n = raw / mag
  const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6))
  return { lo, hi, ticks }
}

const PAD = { l: 40, r: 10, t: 12, b: 24 }

export function Plot({ months, height = 184, scale, yFmt, active, onActive, onPick, picked, tooltip, fmt, label, onZoom, onPan, children }) {
  const [ref, w] = useWidth()
  const svgRef = useRef(null)
  const gest = useRef({ pts: new Map(), base: 0, acc: 0 })
  const n = months.length
  const iw = Math.max(0, w - PAD.l - PAD.r)
  const ih = height - PAD.t - PAD.b
  const bw = n ? iw / n : 0
  const gid = useId().replace(/:/g, '')
  const s = {
    w, bw, ih, top: PAD.t, bottom: PAD.t + ih, left: PAD.l, gid, active, picked: picked ?? null,
    x: (i) => PAD.l + i * bw,
    xc: (i) => PAD.l + (i + 0.5) * bw,
    y: (v) => PAD.t + ih - ((v - scale.lo) / (scale.hi - scale.lo)) * ih,
  }
  const step = Math.max(1, Math.ceil(38 / (bw || 1)))
  const fromEvent = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((e.clientX - r.left - PAD.l) / bw)
    return i >= 0 && i < n ? i : null
  }
  const onKey = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const cur = active ?? (e.key === 'ArrowLeft' ? n : -1)
      onActive(Math.min(n - 1, Math.max(0, cur + (e.key === 'ArrowLeft' ? -1 : 1))))
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (active != null) onPick?.(active) }
    else if (e.key === 'Escape') onActive(null)
  }
  // Zoom in time: Ctrl + wheel or a trackpad pinch, two fingers on a touch screen. A sideways swipe moves along.
  useEffect(() => {
    const el = svgRef.current
    if (!el || !onZoom) return
    const onWheel = (e) => {
      const zoom = e.ctrlKey || e.metaKey, side = Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (!zoom && !side) return
      e.preventDefault()
      const g = gest.current
      g.acc += zoom ? e.deltaY : e.deltaX
      const need = zoom ? 30 : 50
      if (Math.abs(g.acc) < need) return
      const dir = Math.sign(g.acc); g.acc = 0
      if (zoom) onZoom(dir, fromEvent({ currentTarget: el, clientX: e.clientX })); else onPan?.(dir)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  const pinch = {
    onPointerDown: (e) => { if (e.pointerType !== 'touch' || !onZoom) return; const g = gest.current; g.pts.set(e.pointerId, e.clientX); if (g.pts.size === 2) { const [a, b] = [...g.pts.values()]; g.base = Math.abs(a - b) } },
    onPointerUp: (e) => gest.current.pts.delete(e.pointerId),
    onPointerCancel: (e) => gest.current.pts.delete(e.pointerId),
  }
  const pinchMove = (e) => {
    const g = gest.current
    if (!g.pts.has(e.pointerId) || g.pts.size !== 2 || g.base < 20) return false
    g.pts.set(e.pointerId, e.clientX)
    const [a, b] = [...g.pts.values()], k = Math.abs(a - b) / g.base
    if (k > 1.3 || k < 0.77) { g.base = Math.abs(a - b); onZoom(k > 1 ? -1 : 1, null) }
    return true
  }
  const tip = active != null && w ? tooltip?.(active) : null
  const tipPos = active == null ? null : s.xc(active) < w / 2 ? { left: s.x(active) + bw + 8 } : { right: w - s.x(active) + 8 }
  return (
    <div className="plot" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg ref={svgRef} width={w} height={height} role="img" aria-label={label} tabIndex={0} {...pinch}
          onPointerMove={(e) => { if (!pinchMove(e)) onActive(fromEvent(e)) }} onPointerLeave={(e) => { gest.current.pts.delete(e.pointerId); onActive(null) }}
          onClick={(e) => { const i = fromEvent(e); if (i != null) onPick?.(i) }} onKeyDown={onKey} onBlur={() => onActive(null)}>
          <defs>
            <linearGradient id={`${gid}-bar`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset="1" stopColor="#fff" stopOpacity=".62" /></linearGradient>
            <linearGradient id={`${gid}-area`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".42" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            <mask id={`${gid}-mbar`} maskUnits="userSpaceOnUse" x="0" y={PAD.t - 4} width={w} height={ih + 8}><rect x="0" y={PAD.t - 4} width={w} height={ih + 8} fill={`url(#${gid}-bar)`} /></mask>
            <mask id={`${gid}-marea`} maskUnits="userSpaceOnUse" x="0" y={PAD.t - 4} width={w} height={ih + 8}><rect x="0" y={PAD.t - 4} width={w} height={ih + 8} fill={`url(#${gid}-area)`} /></mask>
          </defs>
          {scale.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={w - PAD.r} y1={s.y(t)} y2={s.y(t)} className="grid" />
              <text x={PAD.l - 8} y={s.y(t)} dy="0.32em" textAnchor="end" className="tick">{yFmt(t)}</text>
            </g>
          ))}
          {picked != null && <rect x={s.x(picked)} y={PAD.t} width={bw} height={ih} className="band band-picked" />}
          {active != null && <rect x={s.x(active)} y={PAD.t} width={bw} height={ih} className="band" />}
          {children(s)}
          {months.map((k, i) => {
            if ((n - 1 - i) % step !== 0) return null
            const jan = k.endsWith('-01')
            return (
              <text key={k} x={s.xc(i)} y={height - 6} textAnchor="middle" className={`tick${jan ? ' tick-year' : ''}`}>
                {jan ? k.slice(0, 4) : fmt.month(k)}
              </text>
            )
          })}
        </svg>
      )}
      {tip && <div className="tip" style={tipPos}>{tip}</div>}
    </div>
  )
}

export function Stack({ s, rows, keys }) {
  const bar = Math.min(24, Math.max(4, s.bw * 0.62))
  const focus = s.active ?? (s.picked != null ? rows.findIndex((r) => r.key === s.picked) : null)
  // Each segment keeps its identity by month and category, so a new range reshapes the bars instead of redrawing them.
  return (
    <g mask={`url(#${s.gid}-mbar)`} className="bars">
      {rows.map((r, i) => {
        let acc = 0
        const live = keys.filter((k) => r[k] > 0)
        return live.map((k, j) => {
          const y1 = s.y(acc + r[k]), y0 = s.y(acc)
          acc += r[k]
          const top = j === live.length - 1
          const h = Math.max(1.5, y0 - y1 - (top ? 0 : 2))
          const x = s.xc(i) - bar / 2
          const rad = top ? Math.min(4, h, bar / 2) : 0
          const yTop = y0 - h
          const d = `M${x.toFixed(1)},${y0.toFixed(1)}V${(yTop + rad).toFixed(1)}a${rad},${rad} 0 0 1 ${rad},${-rad}h${(bar - 2 * rad).toFixed(1)}a${rad},${rad} 0 0 1 ${rad},${rad}V${y0.toFixed(1)}Z`
          return (
            <path key={`${r.key}${k}`} className={focus != null && focus >= 0 ? (focus === i ? 'on' : 'dim') : undefined} fill={`var(--c-${k}, var(--ink-2))`}
              style={{ animationDelay: `${Math.min(i, 30) * 22}ms`, '--glow': `var(--c-${k})`, d: `path("${d}")` }} d={d} />
          )
        })
      })}
    </g>
  )
}

// Points placed by calendar day inside their month slot, joined by a 2px line.
export function Points({ s, months, points, color, active }) {
  const idx = new Map(months.map((k, i) => [k, i]))
  const pts = points.map((p) => {
    const i = idx.get(`${p.date.getFullYear()}-${String(p.date.getMonth() + 1).padStart(2, '0')}`)
    if (i == null) return null
    const dim = new Date(p.date.getFullYear(), p.date.getMonth() + 1, 0).getDate()
    return { x: s.x(i) + (s.bw * (p.date.getDate() - 0.5)) / dim, y: s.y(p.v), i, mark: p.mark }
  }).filter(Boolean)
  if (!pts.length) return null
  const dense = s.bw < 26
  return (
    <g>
      <path className="draw" pathLength="1" d={pts.map((p, j) => `${j ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, j) => {
        const on = p.i === active
        if (dense && !on && !p.mark) return null
        return <circle key={j} className={on ? 'on' : undefined} style={{ '--glow': color }} cx={p.x} cy={p.y} r={on ? 5.5 : 4} fill={color} stroke="var(--surface)" strokeWidth="2" />
      })}
    </g>
  )
}

export function RefLine({ s, v, label, left }) {
  return (
    <g>
      <line x1={s.left} x2={s.w - PAD.r} y1={s.y(v)} y2={s.y(v)} className="ref" />
      <text x={left ? s.left + 4 : s.w - PAD.r} y={s.y(v) - 5} textAnchor={left ? 'start' : 'end'} className="tick tick-ref">{label}</text>
    </g>
  )
}

export function Line({ s, values, color, dashed, width = 2, area }) {
  const pts = values.map((v, i) => (v == null ? null : [s.xc(i), s.y(v)])).filter(Boolean)
  if (pts.length < 2) return pts.length ? <circle cx={pts[0][0]} cy={pts[0][1]} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" /> : null
  const d = pts.map((p, j) => `${j ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  const last = pts[pts.length - 1]
  return (
    <g>
      {area && <path className="area" mask={`url(#${s.gid}-marea)`} d={`${d}L${last[0]},${s.bottom}L${pts[0][0]},${s.bottom}Z`} fill={color} />}
      <path className={dashed ? 'late' : 'draw'} pathLength={dashed ? undefined : 1} d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dashed ? '2 6' : undefined} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="4" fill={dashed ? 'var(--surface)' : color} stroke={dashed ? color : 'var(--surface)'} strokeWidth="2" />
    </g>
  )
}

export function Legend({ items }) {
  return (
    <ul className="legend">
      {items.map((it) => (
        <li key={it.label}>
          <span className={`key key-${it.shape || 'box'}`} style={{ '--k': it.color }} />
          <span>{it.label}</span>
          {it.value != null && <b>{it.value}</b>}
        </li>
      ))}
    </ul>
  )
}

export function Spark({ values, width = 120, height = 36 }) {
  if (values.length < 2) return null
  const lo = Math.min(...values), hi = Math.max(...values)
  const x = (i) => 4 + (i * (width - 8)) / (values.length - 1)
  const y = (v) => height - 5 - ((v - lo) / (hi - lo || 1)) * (height - 10)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  return (
    <svg width={width} height={height} aria-hidden="true" className="spark">
      <path d={d} fill="none" stroke="var(--ink-3)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="3.5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
    </svg>
  )
}

// Fuel-gauge style dial: a 240-degree arc with tick marks; the needle end shows how much of the interval is used.
export function Gauge({ frac, size = 120, status, children }) {
  const r = size / 2 - 9, c = size / 2
  const a0 = 150, sweep = 240
  const pt = (deg, rad) => [c + rad * Math.cos((deg * Math.PI) / 180), c + rad * Math.sin((deg * Math.PI) / 180)]
  const arc = (from, to) => {
    const [x0, y0] = pt(from, r), [x1, y1] = pt(to, r)
    return `M${x0},${y0}A${r},${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1},${y1}`
  }
  const f = Math.min(1, Math.max(0.015, frac))
  return (
    <div className="gauge" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <path d={arc(a0, a0 + sweep)} className="gauge-track" />
        <path d={arc(a0, a0 + sweep * f)} pathLength="1" className={`gauge-fill gauge-${status} draw`} />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const [x0, y0] = pt(a0 + sweep * t, r - 9), [x1, y1] = pt(a0 + sweep * t, r - 14)
          return <line key={t} x1={x0} y1={y0} x2={x1} y2={y1} className="gauge-tick" />
        })}
      </svg>
      <div className="gauge-body">{children}</div>
    </div>
  )
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Counts a figure up to its value; later changes animate from the number already on screen.
export function CountUp({ value, format, ms = 900 }) {
  const [v, setV] = useState(0)
  const cur = useRef(0)
  useEffect(() => {
    if (value == null) return
    if (reduced()) { cur.current = value; setV(value); return }
    const from = cur.current, t0 = performance.now()
    let id
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms)
      cur.current = from + (value - from) * (1 - (1 - k) ** 4)
      setV(cur.current)
      if (k < 1) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [value, ms])
  return value == null ? '–' : format(v)
}

// Mechanical odometer: each digit is a strip of 0-9 that rolls to its value, units first.
export function Odometer({ value, label }) {
  const [on, setOn] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id) }, [])
  const digits = String(value).padStart(6, '0').split('')
  return (
    <div className="odo-digits" role="img" aria-label={label}>
      {digits.map((d, i) => (
        <span key={i} aria-hidden="true">
          <i style={{ transform: `translateY(${on ? -d * 10 : 0}%)`, transitionDelay: `${(5 - i) * 80}ms` }}>
            {'0123456789'.split('').map((n) => <b key={n}>{n}</b>)}
          </i>
        </span>
      ))}
    </div>
  )
}

// The consumption dial: a 210-degree instrument arc. The soft band is the range actually measured
// (best to worst), the bright arc and marker sweep to the average.
export function Dial({ value, lo, hi, best, worst, children }) {
  const cx = 160, cy = 166, r = 134, a0 = 165, sweep = 210
  const pt = (deg, rad) => [cx + rad * Math.cos((deg * Math.PI) / 180), cy + rad * Math.sin((deg * Math.PI) / 180)]
  const f = (v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  const [x0, y0] = pt(a0, r), [x1, y1] = pt(a0 + sweep, r)
  const arc = `M${x0},${y0}A${r},${r} 0 1 1 ${x1},${y1}`
  const fv = value != null ? f(value) : 0
  const ticks = []
  for (let v = lo; v <= hi + 1e-6; v += 0.5) ticks.push(v)
  return (
    <div className="dial">
      <svg viewBox="0 0 320 214" aria-hidden="true">
        <path d={arc} className="dial-track" />
        {best != null && <path d={arc} pathLength="100" className="dial-band" strokeDasharray={`0 ${f(best) * 100} ${(f(worst) - f(best)) * 100} 100`} />}
        {value != null && <path d={arc} pathLength="100" className="dial-fill" style={{ strokeDasharray: `${fv * 100} 100` }} />}
        {ticks.map((v) => {
          const major = Number.isInteger(v), a = a0 + sweep * f(v)
          const [tx0, ty0] = pt(a, r - 16), [tx1, ty1] = pt(a, r - (major ? 26 : 21)), [lx, ly] = pt(a, r - 40)
          return (
            <g key={v}>
              <line x1={tx0} y1={ty0} x2={tx1} y2={ty1} className={major ? 'dial-tick major' : 'dial-tick'} />
              {major && <text x={lx} y={ly} dy="0.35em" textAnchor="middle" className="dial-num">{v}</text>}
            </g>
          )
        })}
        {value != null && (
          <g className="dial-needle" style={{ '--rot': `${fv * sweep}deg` }}>
            <circle cx={x0} cy={y0} r="9" className="dial-knob" />
          </g>
        )}
      </svg>
      <div className="dial-body">{children}</div>
    </div>
  )
}

// A trend line over a soft fade, for summary tiles. `good` says which direction is an improvement ('down', 'up' or none).
export function Trend({ values, color = 'var(--accent)', height = 44 }) {
  const [ref, w] = useWidth()
  const id = useId().replace(/:/g, '')
  const vals = values.filter((v) => v != null)
  if (vals.length < 2) return <div ref={ref} className="trend" style={{ height }} />
  const lo = Math.min(...vals), hi = Math.max(...vals), n = values.length
  const x = (i) => 3 + (i * Math.max(0, w - 6)) / (n - 1), y = (v) => height - 5 - ((v - lo) / (hi - lo || 1)) * (height - 12)
  const pts = values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean)
  const d = pts.map((p, j) => `${j ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  const last = pts[pts.length - 1]
  return (
    <div ref={ref} className="trend" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} aria-hidden="true">
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".32" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          <path d={`${d}L${last[0]},${height}L${pts[0][0]},${height}Z`} fill={`url(#${id})`} className="trend-area" />
          <path d={d} pathLength="1" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="draw" />
          <circle cx={last[0]} cy={last[1]} r="3.5" fill={color} stroke="var(--surface)" strokeWidth="2" className="trend-dot" style={{ '--glow': color }} />
        </svg>
      )}
    </div>
  )
}

// Shares of a whole as a ring. Slices are separated by a gap in the surface colour; one can be picked.
export function Donut({ parts, size = 188, picked, onPick, children }) {
  const total = parts.reduce((a, p) => a + p.value, 0)
  const r = size / 2 - 16, c = size / 2, len = 2 * Math.PI * r, gap = parts.filter((p) => p.value > 0).length > 1 ? 3 : 0
  let at = 0
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} role="group">
        <circle cx={c} cy={c} r={r} className="donut-track" />
        {parts.map((p, i) => {
          if (!(p.value > 0) || !total) return null
          const frac = p.value / total, dash = Math.max(0.5, frac * len - gap), off = -at * len
          at += frac
          const on = picked === p.key
          return (
            <circle key={p.key} cx={c} cy={c} r={r} role="button" tabIndex={0} aria-pressed={on} aria-label={`${p.label}, ${Math.round(frac * 100)}%`}
              className={`donut-slice${picked ? (on ? ' on' : ' dim') : ''}`} stroke={p.color} strokeDasharray={`${dash} ${len}`} strokeDashoffset={off}
              style={{ '--glow': p.color, '--d': `${i * 110}ms`, '--len': len }} transform={`rotate(-90 ${c} ${c})`}
              onClick={() => onPick?.(p.key)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick?.(p.key))} />
          )
        })}
      </svg>
      <div className="donut-mid">{children}</div>
    </div>
  )
}
