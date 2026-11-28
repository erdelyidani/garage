// Summary cards for the statistics screen: the headline spend, trend tiles, shares, years, habits and records.
import { useMemo } from 'react'
import { aggregate, fuelSeries, monthKey, CATS } from './data.js'
import { useApp, Icon } from './ui.jsx'
import { Plot, Line, Legend, Trend, Donut, CountUp, niceScale } from './charts.jsx'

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
