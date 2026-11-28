// Summary cards for the statistics screen: the headline spend, trend tiles, shares, years, habits and records.
import { useMemo } from 'react'
import { aggregate, fuelSeries, monthKey, CATS } from './data.js'
import { useApp, Icon } from './ui.jsx'
import { Plot, Line, Legend, Trend, Donut, CountUp, niceScale, useWidth as useWidthLocal } from './charts.jsx'

const sumRow = (r, cats) => cats.reduce((a, c) => a + r[c], 0)
// The same number of months immediately before the first one shown.
function before(months) {
  const [y, m] = months[0].split('-').map(Number), out = []
  for (let i = months.length; i >= 1; i--) { const d = new Date(y, m - 1 - i, 1); out.push(monthKey(d)) }
  return out
}
const pct = (now, was) => (was > 0 ? (now / was - 1) * 100 : null)

function Delta({ value, good, fmt, t }) {
  if (value == null || !Number.isFinite(value) || Math.abs(value) < 0.5) return null
  const up = value > 0, tone = !good ? '' : (good === 'down') === !up ? ' good' : ' bad'
  return <span className={`delta${tone}`}><i className={up ? 'up' : 'down'}><Icon name="arrow" size={14} /></i>{up ? '+' : '−'}{fmt.n1(Math.abs(value)).replace(/[.,]0$/, '')}% <small>{t.stats.vsBefore}</small></span>
}

// The headline: what was spent in the period, how that compares with the period before, and its shape over time.
export function SpendHero({ agg, months, cats, entries, total }) {
  const { t, fmt } = useApp()
  const prev = useMemo(() => { const a = aggregate(entries, before(months)); return a.rows.reduce((x, r) => x + sumRow(r, cats), 0) }, [entries, months, cats])
  const series = agg.rows.map((r) => sumRow(r, cats))
  const peak = agg.rows.reduce((a, r) => (sumRow(r, cats) > sumRow(a, cats) ? r : a), agg.rows[0])
  return (
    <section className="card spend-hero">
      <div className="spend-glow" aria-hidden="true" />
      <header>
        <span className="label">{t.stats.totalSpent}</span>
        <p className="fig-hero"><CountUp value={total} format={fmt.money} ms={1100} /></p>
        <div className="spend-meta">
          <Delta value={pct(total, prev)} good="down" fmt={fmt} t={t} />
          <span className="sub">{t.stats.avgMonth(fmt.money(Math.round(total / months.length)))}</span>
          {sumRow(peak, cats) > 0 && <span className="sub">{t.stats.peak(fmt.monthLong(peak.key), fmt.money(sumRow(peak, cats)))}</span>}
        </div>
      </header>
      <Trend values={series} height={76} />
    </section>
  )
}

// Three smaller figures, each with its own trend and a plain reading of whether it is better or worse than before.
export function KpiTiles({ agg, months, cats, entries, total }) {
  const { t, fmt } = useApp()
  const prev = useMemo(() => {
    const a = aggregate(entries, before(months)), tot = a.rows.reduce((x, r) => x + sumRow(r, cats), 0)
    return { dist: a.dist, cons: a.avgCons, perKm: a.dist ? tot / a.dist : null }
  }, [entries, months, cats])
  const monthCons = (r) => { const m = r.fills.filter((f) => f.cons != null); return m.length ? m.reduce((a, f) => a + f.cons, 0) / m.length : null }
  const perKm = agg.dist ? total / agg.dist : null
  const tiles = [
    { k: 'dist', label: t.stats.distance, value: agg.dist, format: fmt.int, unit: 'km', series: agg.rows.map((r) => r.dist || null), delta: pct(agg.dist, prev.dist), color: 'var(--ink-2)' },
    { k: 'cons', label: t.stats.avgCons, value: agg.avgCons, format: fmt.n1, unit: 'l/100 km', series: agg.rows.map(monthCons), delta: agg.avgCons && prev.cons ? pct(agg.avgCons, prev.cons) : null, good: 'down', color: 'var(--c-fuel)' },
    { k: 'km', label: t.stats.costKm, value: perKm, format: fmt.n1, unit: 'Ft/km', series: agg.rows.map((r) => (r.dist > 0 ? sumRow(r, cats) / r.dist : null)), delta: perKm && prev.perKm ? pct(perKm, prev.perKm) : null, good: 'down', color: 'var(--accent)' },
  ]
  return (
    <div className="kpi-tiles">
      {tiles.map((x, i) => (
        <section key={x.k} className="card kpi-tile" style={{ '--d': `${i * 70}ms` }}>
          <span className="label">{x.label}</span>
          <p className="fig-num"><CountUp value={x.value} format={x.format} /><small>{x.unit}</small></p>
          <Delta value={x.delta} good={x.good} fmt={fmt} t={t} />
          <Trend values={x.series} color={x.color} height={40} />
        </section>
      ))}
    </div>
  )
}

// Where the money went, as shares of the whole. Tapping a slice shows only that category everywhere.
export function ShareCard({ agg, cats, only, onOnly }) {
  const { t, fmt } = useApp()
  const parts = CATS.filter((c) => only || cats.includes(c)).map((c) => ({ key: c, label: t.cat[c], value: agg.totals[c], color: `var(--c-${c})` }))
  const total = parts.reduce((a, p) => a + p.value, 0)
  const sel = parts.find((p) => p.key === only)
  return (
    <div className="share">
      <Donut parts={parts} picked={only} onPick={(k) => onOnly(k === only ? null : k)}>
        <span className="label">{sel ? sel.label : t.stats.allCats}</span>
        <b>{fmt.money(sel ? sel.value : total)}</b>
        {sel && total > 0 && <span className="sub">{Math.round((sel.value / total) * 100)}%</span>}
      </Donut>
      <ul className="share-list2">
        {parts.map((p) => (
          <li key={p.key}>
            <button className={only === p.key ? 'on' : ''} aria-pressed={only === p.key} onClick={() => onOnly(p.key === only ? null : p.key)}>
              <i style={{ background: p.color }} /><span>{p.label}</span><b>{fmt.money(p.value)}</b><small>{total ? Math.round((p.value / total) * 100) : 0}%</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// The same twelve months of up to four years on one axis. The current year carries the colour; earlier ones step back in grey.
export function useYears({ entries, cats, now, link }) {
  const { t, fmt } = useApp()
  const data = useMemo(() => {
    const years = [...new Set(entries.map((e) => e.date.getFullYear()))].sort().slice(-4)
    return years.map((y) => {
      const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`)
      const rows = aggregate(entries, months).rows
      const lastM = y === now.getFullYear() ? now.getMonth() : 11
      return { year: y, values: rows.map((r, i) => (i <= lastM ? sumRow(r, cats) : null)), total: rows.reduce((a, r) => a + sumRow(r, cats), 0) }
    })
  }, [entries, cats, now])
  if (data.length < 2) return null
  const axis = Array.from({ length: 12 }, (_, i) => `${now.getFullYear()}-${String(i + 1).padStart(2, '0')}`)
  const scale = niceScale(0, Math.max(1, ...data.flatMap((d) => d.values.map((v) => v || 0))), 4)
  const tone = (i) => (i === data.length - 1 ? 'var(--accent)' : ['var(--ink-3)', 'var(--ink-2)', 'var(--ink)'][Math.max(0, 3 - (data.length - 1) + i)] || 'var(--ink-3)')
  const props = link(axis)
  return {
    legend: <Legend items={data.map((d, i) => ({ label: String(d.year), color: tone(i), shape: 'line', value: fmt.compact(d.total) }))} />,
    figure: fmt.money(data[data.length - 1].total), unit: String(data[data.length - 1].year),
    body: (
      <Plot months={axis} scale={scale} yFmt={fmt.compact} fmt={{ ...fmt, month: (k) => fmt.month(k).replace(/\.$/, '') }} label={t.stats.yearsTitle} {...props} onZoom={undefined} onPan={undefined} onPick={undefined}
        tooltip={(i) => <><b>{fmt.monthLong(axis[i]).replace(/\s?\d{4}\.?/, '').trim()}</b>{[...data].reverse().map((d, j) => d.values[i] != null && <span key={d.year}><i style={{ background: tone(data.length - 1 - j) }} />{d.year} <b>{fmt.money(d.values[i])}</b></span>)}</>}>
        {(s) => data.map((d, i) => <Line key={d.year} s={s} values={d.values} color={tone(i)} width={i === data.length - 1 ? 2.5 : 1.5} area={i === data.length - 1} />)}
      </Plot>
    ),
  }
}

// When the car gets filled up: weekday against the part of the month, and the usual gap between fill-ups.
export function habits(entries, lang) {
  const fills = entries.filter((e) => e.type === 'fuel')
  if (fills.length < 4) return null
  const grid = Array.from({ length: 7 }, () => [0, 0, 0])
  for (const f of fills) grid[(f.date.getDay() + 6) % 7][f.date.getDate() <= 10 ? 0 : f.date.getDate() <= 20 ? 1 : 2] += 1
  const gaps = []
  for (let i = 1; i < fills.length; i++) { const g = (fills[i].date - fills[i - 1].date) / 864e5; if (g > 0) gaps.push(g) }
  gaps.sort((a, b) => a - b)
  const days = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(lang === 'hu' ? 'hu-HU' : 'en-GB', { weekday: 'short' }).replace('.', ''))
  const byDay = grid.map((r) => r[0] + r[1] + r[2]), top = byDay.indexOf(Math.max(...byDay))
  return { grid, days, max: Math.max(1, ...grid.flat()), every: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null, top, count: fills.length }
}
export function HabitsCard({ h }) {
  const { t } = useApp()
  return (
    <div className="heat" role="table" aria-label={t.stats.habitsTitle}>
      <span /><span className="heat-h">{t.stats.early}</span><span className="heat-h">{t.stats.mid}</span><span className="heat-h">{t.stats.late}</span>
      {h.grid.map((row, i) => [
        <span key={`d${i}`} className="heat-d">{h.days[i]}</span>,
        ...row.map((v, j) => <span key={`${i}-${j}`} className={`heat-c${v / h.max > 0.55 ? ' hi' : ''}`} style={{ '--a': v ? 0.16 + 0.84 * (v / h.max) : 0, '--d': `${(i + j) * 28}ms` }} title={`${h.days[i]}: ${v}`}>{v || ''}</span>),
      ])}
    </div>
  )
}

// All-time bests and extremes, each opening the entry it comes from.
export function Records({ entries }) {
  const { t, fmt, openEntry } = useApp()
  const list = useMemo(() => {
    const fs = fuelSeries(entries), priced = fs.filter((f) => f.ppl != null), out = []
    const by = (arr, fn) => arr.reduce((a, x) => (a == null || fn(x, a) ? x : a), null)
    const cheap = by(priced, (x, a) => x.ppl < a.ppl), dear = by(priced, (x, a) => x.ppl > a.ppl)
    const far = by(fs.filter((f) => f.dist > 0), (x, a) => x.dist > a.dist), lean = by(fs.filter((f) => f.cons != null && !f.consEst), (x, a) => x.cons < a.cons)
    const months = new Map(); for (const e of entries) months.set(monthKey(e.date), (months.get(monthKey(e.date)) || 0) + e.amount)
    const big = by([...months], (x, a) => x[1] > a[1])
    const one = by(entries.filter((e) => e.type !== 'fuel'), (x, a) => x.amount > a.amount)
    if (lean) out.push({ k: 'lean', icon: 'fuel', label: t.stats.rec.lean, value: `${fmt.n1(lean.cons)} l/100 km`, sub: fmt.date(lean.date), e: lean })
    if (cheap && cheap !== dear) out.push({ k: 'cheap', icon: 'fuel', label: t.stats.rec.cheap, value: `${fmt.n1(cheap.ppl)} Ft/l`, sub: [cheap.station, fmt.date(cheap.date)].filter(Boolean).join(', '), e: cheap })
    if (dear) out.push({ k: 'dear', icon: 'fuel', label: t.stats.rec.dear, value: `${fmt.n1(dear.ppl)} Ft/l`, sub: [dear.station, fmt.date(dear.date)].filter(Boolean).join(', '), e: dear })
    if (far) out.push({ k: 'far', icon: 'arrow', label: t.stats.rec.far, value: `${fmt.int(far.dist)} km`, sub: fmt.date(far.date), e: far })
    if (big) out.push({ k: 'big', icon: 'stats', label: t.stats.rec.month, value: fmt.money(big[1]), sub: fmt.monthLong(big[0]) })
    if (one) out.push({ k: 'one', icon: one.cat, label: t.stats.rec.single, value: fmt.money(one.amount), sub: [one.note || t.kind[one.kind], fmt.date(one.date)].join(', '), e: one })
    return out
  }, [entries, t, fmt])
  if (list.length < 2) return null
  return (
    <section className="records" aria-label={t.stats.rec.title}>
      <h2>{t.stats.rec.title}</h2>
      <ul>
        {list.map((r, i) => {
          const body = <><span className="rec-ico"><Icon name={r.icon} size={16} /></span><span className="label">{r.label}</span><b>{r.value}</b><span className="sub">{r.sub}</span></>
          return <li key={r.k} style={{ '--d': `${i * 60}ms` }}>{r.e ? <button className="card rec" onClick={(ev) => openEntry(r.e, ev.currentTarget.getBoundingClientRect())}>{body}</button> : <div className="card rec">{body}</div>}</li>
        })}
      </ul>
    </section>
  )
}

// Where the odometer is heading: a straight-line fit through the recent readings, carried three years on,
// with a band that widens the further it looks. The band is the 80% range of the fit plus an allowance
// for driving more or less than before.
export function odoForecast(entries, now) {
  const pts = []
  let top = 0
  for (const e of entries) { if (e.odo > 0 && e.odo >= top) { pts.push({ t: +e.date / 864e5, v: e.odo, date: e.date }); top = e.odo } }
  if (pts.length < 4) return null
  const today = +now / 864e5
  const recent = pts.filter((p) => p.t >= today - 730)
  const use = recent.length >= 4 && recent[recent.length - 1].t - recent[0].t >= 90 ? recent : pts
  const n = use.length, span = use[n - 1].t - use[0].t
  if (span < 60) return null
  const mt = use.reduce((a, p) => a + p.t, 0) / n, mv = use.reduce((a, p) => a + p.v, 0) / n
  const sxx = use.reduce((a, p) => a + (p.t - mt) ** 2, 0)
  const b = use.reduce((a, p) => a + (p.t - mt) * (p.v - mv), 0) / sxx
  if (!(b > 0)) return null
  const a0 = mv - b * mt
  const sd = Math.sqrt(use.reduce((a, p) => a + (p.v - (a0 + b * p.t)) ** 2, 0) / Math.max(1, n - 2))
  const last = pts[pts.length - 1]
  const at = (days) => {
    const t = today + days
    const fit = 1.28 * sd * Math.sqrt(1 + 1 / n + (t - mt) ** 2 / sxx)
    const habit = 0.15 * b * days
    return { days, v: last.v + b * (t - last.t), band: Math.sqrt(fit ** 2 + habit ** 2) }
  }
  const steps = Array.from({ length: 37 }, (_, i) => at((i * 1095) / 36))
  const perYear = b * 365.25
  const next = Math.ceil((last.v + 1) / 50000) * 50000
  const reach = new Date(+now + ((next - last.v) / b) * 864e5)
  return { pts, steps, perYear, last, years: [1, 2, 3].map((y) => ({ y, ...at(y * 365.25) })), next, reach: (next - last.v) / b <= 1095 ? reach : null, from: Math.max(pts[0].t, today - 730), today }
}

export function OdoForecast({ f }) {
  const { t, fmt, now } = useApp()
  const [ref, w] = useWidthLocal()
  const H = 240, P = { l: 46, r: 16, t: 14, b: 26 }
  const x0 = f.from, x1 = f.today + 1095
  const shown = f.pts.filter((p) => p.t >= x0)
  const vals = [...shown.map((p) => p.v), ...f.steps.flatMap((s) => [s.v - s.band, s.v + s.band])]
  const sc = niceScale(Math.min(...vals), Math.max(...vals), 4)
  const iw = Math.max(1, w - P.l - P.r), ih = H - P.t - P.b
  const x = (d) => P.l + ((d - x0) / (x1 - x0)) * iw, y = (v) => P.t + ih - ((v - sc.lo) / (sc.hi - sc.lo)) * ih
  const past = shown.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const line = f.steps.map((s, i) => `${i ? 'L' : 'M'}${x(f.today + s.days).toFixed(1)},${y(s.v).toFixed(1)}`).join('')
  const band = `${f.steps.map((s, i) => `${i ? 'L' : 'M'}${x(f.today + s.days).toFixed(1)},${y(s.v + s.band).toFixed(1)}`).join('')}${[...f.steps].reverse().map((s) => `L${x(f.today + s.days).toFixed(1)},${y(s.v - s.band).toFixed(1)}`).join('')}Z`
  const y0 = now.getFullYear()
  const ticks = []
  for (let yr = y0 - 2; yr <= y0 + 3; yr++) { const d = +new Date(yr, 0, 1) / 864e5; if (d > x0 && d < x1) ticks.push({ d, yr }) }
  return (
    <div className="plot fc" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={t.stats.odoFcTitle}>
          <defs>
            <linearGradient id="fc-band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--accent)" stopOpacity=".34" /><stop offset="1" stopColor="var(--accent)" stopOpacity=".1" /></linearGradient>
            <clipPath id="fc-clip"><rect x={x(f.today)} y="0" width={w} height={H} className="fc-wipe" /></clipPath>
          </defs>
          {sc.ticks.map((v) => <g key={v}><line className="grid" x1={P.l} x2={w - P.r} y1={y(v)} y2={y(v)} /><text className="tick" x={P.l - 8} y={y(v)} dy="0.32em" textAnchor="end">{fmt.compact(v)}</text></g>)}
          {ticks.map((k) => <g key={k.yr}><line className="grid" x1={x(k.d)} x2={x(k.d)} y1={P.t} y2={P.t + ih} /><text className={`tick${k.yr > y0 ? '' : ' tick-year'}`} x={x(k.d)} y={H - 6} textAnchor="middle">{k.yr}</text></g>)}
          <line className="fc-today" x1={x(f.today)} x2={x(f.today)} y1={P.t} y2={P.t + ih} />
          <text className="tick tick-ref" x={x(f.today)} y={P.t + 10} dx="6">{t.tl.today}</text>
          <g clipPath="url(#fc-clip)">
            <path d={band} fill="url(#fc-band)" className="fc-band" />
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
            {f.years.map((p) => (
              <g key={p.y} className="fc-mark" style={{ '--d': `${0.5 + p.y * 0.25}s` }}>
                <line x1={x(f.today + p.days)} x2={x(f.today + p.days)} y1={y(p.v + p.band)} y2={y(p.v - p.band)} className="fc-err" />
                <circle cx={x(f.today + p.days)} cy={y(p.v)} r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" style={{ '--glow': 'var(--accent)' }} className="on" />
                <text className="tick fc-label" x={x(f.today + p.days)} y={y(p.v + p.band) - 8} textAnchor={p.y === 3 ? 'end' : 'middle'}>{fmt.compact(Math.round(p.v / 1000) * 1000)}</text>
              </g>
            ))}
          </g>
          <path d={past} className="draw" pathLength="1" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(f.last.t)} cy={y(f.last.v)} r="4.5" fill="var(--ink)" stroke="var(--surface)" strokeWidth="2" />
        </svg>
      )}
      <ul className="fc-years">
        {f.years.map((p) => <li key={p.y}><span className="label">{now.getFullYear() + p.y}. {fmt.month(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)}</span><b>{fmt.int(Math.round(p.v / 100) * 100)} km</b><span className="sub">± {fmt.int(Math.round(p.band / 100) * 100)}</span></li>)}
      </ul>
    </div>
  )
}
