import { useEffect, useMemo, useRef, useState } from 'react'
import { aggregate, rangeMonths, forecast, reminders, places, monthKey, CATS } from './data.js'
import { remindersIcs } from './tools.js'
import { deliver } from './export.js'
import { LegalSheet } from './legal.jsx'
import { useSeen, useScrolled, useFold } from './motion.js'
import { Empty, CalendarView } from './views.jsx'
import { SpendHero, KpiTiles, ShareCard, useYears, habits, HabitsCard, Records, odoForecast, OdoForecast } from './statcards.jsx'
import { MapView } from './geo.jsx'
import { ProfileCard } from './profile.jsx'
import { tagStats, compareCars, trueCost, ownership } from './extras.js'
import { DataTools, AccountTools } from './extras.jsx'
import { useApp, Icon, CarPicker, Segmented, EntryRow, StatusTag, remText, remTitle } from './ui.jsx'
import { PlanPanel, DocsPanel, keepOrSell } from './more.jsx'
import { Plot, Stack, Points, RefLine, Line, Legend, Gauge, niceScale } from './charts.jsx'

function ChartCard({ title, figure, unit, note, wide, full, children, legend, f }) {
  // Charts draw themselves when they scroll into view, not all at once when the page opens.
  const [ref, seen] = useSeen()
  return (
    <section ref={ref} data-f={f} className={`card chart-card${wide ? ' wide' : ''}${full ? ' full' : ''}${seen ? ' seen' : ' unseen'}`}>
      <header>
        <h2>{title}</h2>
        {figure != null && <p className="fig-num">{figure}{unit && <small>{unit}</small>}</p>}
      </header>
      {legend}
      {children}
      {note && <p className="note">{note}</p>}
    </section>
  )
}

const TipRows = ({ title, rows }) => (
  <>
    <strong>{title}</strong>
    {rows.map(([label, value, color]) => (
      <span key={label} className="tip-row">
        {color && <i style={{ background: color }} />}<span>{label}</span><b>{value}</b>
      </span>
    ))}
  </>
)

export function Stats() {
  const { t, fmt, entries, now, car, cars, st, entriesOf, openYear, openCar, focus } = useApp()
  const [range, setRange] = useState('12m')
  const [cats, setCats] = useState(CATS)
  const [hover, setHover] = useState(null)
  const [picked, setPicked] = useState(null)
  // A zoomed view is a window [from, to] into the whole history; the presets clear it.
  const all = useMemo(() => rangeMonths('all', entries, now), [entries, now])
  const [win, setWin] = useState(null)
  const months = useMemo(() => (win ? all.slice(win[0], win[1] + 1) : rangeMonths(range, entries, now)), [win, all, range, entries, now])
  const span = () => { const a = Math.max(0, all.indexOf(months[0])); return [a, Math.min(all.length - 1, a + months.length - 1)] }
  const zoom = (dir, at) => {
    const [a, b] = span(), n = b - a + 1
    const nn = Math.max(3, Math.min(all.length, dir < 0 ? Math.floor(n / 1.5) : Math.ceil(n * 1.5)))
    if (nn === n) return
    const c = at != null ? a + at : (a + b) / 2
    const na = Math.max(0, Math.min(all.length - nn, Math.round(c - ((c - a) * nn) / n)))
    setPicked(null); setWin([na, na + nn - 1])
  }
  const pan = (dir) => {
    const [a, b] = span(), n = b - a + 1, step = Math.max(1, Math.round(n / 4)) * dir
    const na = Math.max(0, Math.min(all.length - n, a + step))
    if (na !== a) setWin([na, na + n - 1])
  }
  // Arriving from the budget notice: the last twelve months with this month picked.
  useEffect(() => { if (focus?.month) { const m = rangeMonths('12m', entries, now); setWin(null); setRange('12m'); setCats(CATS); setPicked(m[m.length - 1]) } }, [focus])
  const canIn = months.length > 3, canOut = months.length < all.length
  const scrolled = useScrolled(220, 60)
  const [unfold, setUnfold] = useState(false)
  useEffect(() => { if (!scrolled) setUnfold(false) }, [scrolled])
  const [foldRef, foldGap] = useFold(scrolled && !unfold)
  const agg = useMemo(() => aggregate(entries, months), [entries, months])
  const fc = useMemo(() => forecast(entries, now), [entries, now])
  const S = t.stats
  const spots = useMemo(() => places(agg.fills), [agg])
  const M = t.more
  // Stations by the average price actually paid there, and what filling up only at the cheapest would have saved.
  const priced = useMemo(() => {
    const m = new Map()
    for (const p of spots) {
      if (!p.ppl || !p.name) continue
      const x = m.get(p.name) || { key: p.name, name: p.name, litres: 0, paid: 0, count: 0 }
      x.litres += p.litres; x.paid += p.priced; x.count += p.count; m.set(p.name, x)
    }
    return [...m.values()].map((x) => ({ ...x, ppl: x.paid / x.litres })).sort((a, b) => a.ppl - b.ppl).slice(0, 6)
  }, [spots])
  const saving = priced.length > 1 ? Math.round(priced.reduce((a, p) => a + (p.ppl - priced[0].ppl) * p.litres, 0)) : 0
  const anyEst = agg.measured.some((f) => f.consEst)
  const tags = useMemo(() => tagStats(entries, months), [entries, months])
  const versus = useMemo(() => (cars.length > 1 ? compareCars(cars, entriesOf, months) : []), [cars, months, st.added])
  const info = st.info?.[car.id] || {}
  const pnum = (v) => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null }
  const own = useMemo(() => ownership({ ...info, price: pnum(info.price) }, entries, now), [st.info, entries, now])
  const tco = useMemo(() => trueCost({ ...info, price: pnum(info.price), value: pnum(info.value) }, entries, now), [st.info, entries, now])
  const keep = useMemo(() => keepOrSell(entries, pnum(info.value), now), [entries, st.info, now])
  const keepMax = Math.max(keep.value || 0, ...keep.years.map((y) => y.total), 1)

  const link = (list) => ({
    months: list, fmt,
    active: hover && list.indexOf(hover) >= 0 ? list.indexOf(hover) : null,
    picked: picked && list.indexOf(picked) >= 0 ? list.indexOf(picked) : null,
    onActive: (i) => setHover(i == null ? null : list[i]),
    onPick: (i) => setPicked((p) => (p === list[i] ? null : list[i])),
    ...(list === months ? { onZoom: zoom, onPan: pan } : {}),
  })
  const toggle = (c) => setCats((cur) => (cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : CATS.filter((x) => x === c || cur.includes(x))))

  const rowTotal = (r) => cats.reduce((a, c) => a + r[c], 0)
  const total = cats.reduce((a, c) => a + agg.totals[c], 0)
  const consPts = agg.measured.map((f) => ({ date: f.date, v: f.cons, mark: f.cons === agg.best || f.cons === agg.worst }))
  const pricePts = agg.fills.filter((f) => f.ppl != null).map((f) => ({ date: f.date, v: f.ppl }))
  const prices = pricePts.map((p) => p.v)
  const consScale = consPts.length ? niceScale(agg.best - 0.2, agg.worst + 0.2, 4) : niceScale(0, 10)
  const priceScale = prices.length ? niceScale(Math.min(...prices) - 4, Math.max(...prices) + 4, 4) : niceScale(0, 700)
  const spendScale = niceScale(0, Math.max(1, ...agg.rows.map(rowTotal)), 4)
  const distScale = niceScale(0, Math.max(1, ...agg.rows.map((r) => r.dist)), 4)
  const topMonth = agg.rows.reduce((a, r) => (rowTotal(r) > rowTotal(a) ? r : a), agg.rows[0])
  const fullMonths = agg.rows.slice(0, -1).filter((r) => r.dist > 0)
  const typicalKm = fullMonths.length ? fullMonths.reduce((a, r) => a + r.dist, 0) / fullMonths.length : agg.dist
  const fcScale = niceScale(0, Math.max(fc.yearEnd, fc.lastCum[11] || 0), 4)
  const sel = picked && agg.rows.find((r) => r.key === picked)
  const monthCons = (r) => { const m = r.fills.filter((f) => f.cons != null); return m.length ? m.reduce((a, f) => a + f.cons, 0) / m.length : null }
  const empty = !agg.fills.length && total === 0
  const years = useYears({ entries, cats, now, link })
  const hab = useMemo(() => habits(entries, st.lang), [entries, st.lang])
  const only = cats.length === 1 ? cats[0] : null
  const ofc = useMemo(() => odoForecast(entries, now), [entries, now])

  return (
    <div className="page stats">
      <header className="page-head">
        <div className="head-row">
          <h1>{S.title}</h1>
          <button className="btn btn-small" onClick={openYear}><Icon name="stats" size={18} />{M.yearReview}</button>
        </div>
        <div ref={foldRef} className={`filters${scrolled && !unfold ? ' folded' : ''}`}>
          <button className="fold-bar" aria-expanded={unfold} onClick={() => setUnfold(true)}>
            <span><b>{win ? `${fmt.month(months[0])} – ${fmt.month(months[months.length - 1])}` : S.range[range]}</b>{cats.length < CATS.length ? `, ${cats.map((c) => t.cat[c]).join(', ')}` : ''}</span>
            <Icon name="chevron" size={18} />
          </button>
          <div className="only-phone"><CarPicker /></div>
          <Segmented label={S.rangeLabel} value={win ? null : range} onChange={(v) => { setRange(v); setWin(null); setPicked(null) }} options={Object.entries(S.range)} />
          <div className="zoombar" role="group" aria-label={S.zoom}>
            <button className="icon-btn" aria-label={S.earlier} title={S.earlier} disabled={!win || win[0] === 0} onClick={() => pan(-1)}><Icon name="chevron" size={20} /></button>
            <button className="icon-btn" aria-label={t.odo.zoomOut} title={t.odo.zoomOut} disabled={!canOut} onClick={() => zoom(1)}><Icon name="minus" size={20} /></button>
            <button className="icon-btn" aria-label={t.odo.zoomIn} title={t.odo.zoomIn} disabled={!canIn} onClick={() => zoom(-1, picked ? months.indexOf(picked) : null)}><Icon name="plus" size={20} /></button>
            <button className="icon-btn" aria-label={S.later} title={S.later} disabled={!win || win[1] === all.length - 1} onClick={() => pan(1)}><Icon name="chevron" size={20} /></button>
            <span className="sub">{fmt.monthLong(months[0])} – {fmt.monthLong(months[months.length - 1])}</span>
          </div>
          <div className="chips" role="group" aria-label={S.catLabel}>
            {CATS.map((c) => (
              <button key={c} className={`chip${cats.includes(c) ? ' on' : ''}`} aria-pressed={cats.includes(c)} onClick={() => toggle(c)}>
                <i style={{ background: `var(--c-${c})` }} />{t.cat[c]}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="fold-gap" style={{ height: foldGap }} aria-hidden="true" />

      {empty ? <Empty icon="stats" title={S.noData} text={entries.length && range !== 'all' ? S.noDataHint : null} action={entries.length && range !== 'all' ? S.range.all : null} onAction={() => { setRange('all'); setWin(null) }} /> : (
        <>
          <SpendHero agg={agg} months={months} cats={cats} entries={entries} total={total} />
          <KpiTiles agg={agg} months={months} cats={cats} entries={entries} total={total} />
          <Records entries={entries} />
          {own && (
            <ChartCard full title={M.ownTitle} figure={fmt.money(own.total)}
              note={M.ownNote(fmt.money(own.price), fmt.money(own.running), own.from ? fmt.date(own.from) : null, fmt.money(Math.round(own.perMonth)))}>
              <div className="segbar" role="img" aria-label={M.ownTitle}>
                <span style={{ flexGrow: own.price, background: 'var(--ink-2)' }} />
                {CATS.filter((c) => own.totals[c] > 0).map((c) => <span key={c} style={{ flexGrow: own.totals[c], background: `var(--c-${c})` }} />)}
              </div>
              <Legend items={[{ label: M.ownPrice, color: 'var(--ink-2)', value: fmt.money(own.price) }, ...CATS.filter((c) => own.totals[c] > 0).map((c) => ({ label: t.cat[c], color: `var(--c-${c})`, value: fmt.money(own.totals[c]) }))]} />
            </ChartCard>
          )}

          <div className={`picked${sel ? ' show' : ''}`} aria-live="polite">
            {sel && (
              <>
                <span className="picked-title">{S.selected}: <b>{fmt.monthLong(sel.key)}</b></span>
                <span>{fmt.money(rowTotal(sel))}</span>
                <span>{fmt.int(sel.dist)} km</span>
                <span>{S.fillUps(sel.fills.length)}</span>
                {monthCons(sel) != null && <span>{fmt.n1(monthCons(sel))} l/100 km</span>}
                <button className="link" onClick={() => setPicked(null)}>{S.clear}</button>
              </>
            )}
          </div>

          <div className="grid">
            <ChartCard wide f="spend" title={S.spendTitle} figure={fmt.money(total / months.length)} unit={S.perMonth}
              note={topMonth && rowTotal(topMonth) > 0 ? S.spendNote(fmt.monthLong(topMonth.key), fmt.money(rowTotal(topMonth))) : null}
              legend={<Legend items={cats.map((c) => ({ label: t.cat[c], color: `var(--c-${c})`, value: fmt.money(agg.totals[c]) }))} />}>
              <Plot {...link(months)} height={220} scale={spendScale} yFmt={fmt.compact} label={S.spendTitle}
                tooltip={(i) => <TipRows title={fmt.monthLong(months[i])} rows={[...cats.filter((c) => agg.rows[i][c] > 0).map((c) => [t.cat[c], fmt.money(agg.rows[i][c]), `var(--c-${c})`]), [S.total, fmt.money(rowTotal(agg.rows[i]))]]} />}>
                {(s) => <Stack s={s} rows={agg.rows} keys={cats} />}
              </Plot>
            </ChartCard>

            <ChartCard title={S.shareTitle} note={S.shareNote}>
              <ShareCard agg={agg} cats={cats} only={only} onOnly={(k) => { setCats(k ? [k] : CATS); setPicked(null) }} />
            </ChartCard>


            <ChartCard wide title={t.loc.mapTitle} figure={spots.length ? t.loc.places(spots.length) : null}
              note={spots.length ? t.loc.mapNote(spots[0].name || t.loc.unnamed, fmt.money(spots[0].total)) : t.loc.noPlaces}>
              {spots.length > 0 && (<>
                <MapView points={spots} height={300} popup={(p, esc) => `<strong>${esc(p.name || t.loc.unnamed)}</strong><span>${fmt.money(p.total)}</span><small>${t.loc.visits(p.count)}${p.ppl ? `, ${t.loc.avgPrice.toLowerCase()} ${fmt.int(p.ppl)} Ft/l` : ''}</small>`} />
                <p className="map-fallback sub">{t.loc.outline}</p>
                <ol className="place-list">
                  {spots.slice(0, 5).map((p) => (
                    <li key={p.key}>
                      <span className="place-bar" style={{ '--w': `${(p.total / spots[0].total) * 100}%` }} />
                      <span className="row-title">{p.name || t.loc.unnamed}</span>
                      <span className="row-sub">{t.loc.visits(p.count)}{p.ppl ? `, ${fmt.int(p.ppl)} Ft/l` : ''}</span>
                      <b>{fmt.money(p.total)}</b>
                    </li>
                  ))}
                </ol>
              </>)}
            </ChartCard>

            {years && (
              <ChartCard title={S.yearsTitle} figure={years.figure} unit={years.unit} legend={years.legend}>{years.body}</ChartCard>
            )}

            {hab && (
              <ChartCard title={S.habitsTitle} figure={hab.every ? fmt.int(Math.round(hab.every)) : null} unit={hab.every ? S.habitsUnit : null} note={S.habitsNote(hab.days[hab.top], hab.count)}>
                <HabitsCard h={hab} />
              </ChartCard>
            )}

            {priced.length > 1 && (
              <ChartCard title={M.stationPrices} figure={fmt.n1(priced[0].ppl)} unit="Ft/l" note={saving > 0 ? M.stationSaving(priced[0].name, fmt.money(saving)) : null}>
                <ol className="place-list price-list">
                  {priced.map((p) => (
                    <li key={p.key}>
                      <span className="place-bar" style={{ '--w': `${(p.ppl / priced[priced.length - 1].ppl) * 100}%` }} />
                      <span className="row-title">{p.name}</span>
                      <span className="row-sub">{t.loc.visits(p.count)}{p === priced[0] ? `, ${M.cheapest}` : `, +${fmt.n1(p.ppl - priced[0].ppl)} Ft/l`}</span>
                      <b>{fmt.n1(p.ppl)} Ft/l</b>
                    </li>
                  ))}
                </ol>
              </ChartCard>
            )}

            <ChartCard title={S.consTitle} figure={agg.avgCons != null ? fmt.n1(agg.avgCons) : '–'} unit="l/100 km"
              note={[agg.best != null ? S.consNote(fmt.n1(agg.best), fmt.n1(agg.worst)) : null, anyEst ? S.consEst : null].filter(Boolean).join(' ') || null}>
              <Plot {...link(months)} scale={consScale} yFmt={fmt.n1} label={S.consTitle}
                tooltip={(i) => { const c = monthCons(agg.rows[i]); return <TipRows title={fmt.monthLong(months[i])} rows={[[S.consTitle, c != null ? `${fmt.n1(c)} l/100 km` : '–'], [S.fillUps(agg.rows[i].fills.length), '']]} /> }}>
                {(s) => (<>
                  {agg.avgCons != null && <RefLine s={s} v={agg.avgCons} label={S.avg} />}
                  <Points s={s} months={months} points={consPts} color="var(--c-fuel)" active={hover ? months.indexOf(hover) : null} />
                </>)}
              </Plot>
            </ChartCard>

            <ChartCard title={S.priceTitle} figure={prices.length ? fmt.int(prices[prices.length - 1]) : '–'} unit="Ft/l"
              note={prices.length ? S.priceNote(fmt.int(Math.min(...prices)), `${fmt.int(Math.max(...prices))} Ft`) : null}>
              <Plot {...link(months)} scale={priceScale} yFmt={fmt.int} label={S.priceTitle}
                tooltip={(i) => { const p = agg.rows[i].fills.map((f) => f.ppl).filter((v) => v != null); return <TipRows title={fmt.monthLong(months[i])} rows={[[S.priceTitle, p.length ? `${fmt.int(p.reduce((a, b) => a + b, 0) / p.length)} Ft/l` : '–'], [S.fillUps(p.length), '']]} /> }}>
                {(s) => <Points s={s} months={months} points={pricePts} color="var(--c-fuel)" active={hover ? months.indexOf(hover) : null} />}
              </Plot>
            </ChartCard>

            <ChartCard title={S.distTitle} figure={fmt.int(agg.dist)} unit="km" note={S.distNote(fmt.int(Math.round(typicalKm / 10) * 10))}>
              <Plot {...link(months)} scale={distScale} yFmt={fmt.int} label={S.distTitle}
                tooltip={(i) => <TipRows title={fmt.monthLong(months[i])} rows={[[S.distance, `${fmt.int(agg.rows[i].dist)} km`]]} />}>
                {(s) => <Stack s={s} rows={agg.rows} keys={['dist']} />}
              </Plot>
            </ChartCard>

            <ChartCard title={S.ckmTitle} note={S.ckmNote}>
              <dl className="pair">
                <div><dt>{S.ckmFuel}</dt><dd>{agg.dist ? fmt.n1(agg.totals.fuel / agg.dist) : '–'}<small>Ft/km</small></dd></div>
                <div><dt>{S.ckmTotal}</dt><dd>{agg.dist ? fmt.n1(total / agg.dist) : '–'}<small>Ft/km</small></dd></div>
              </dl>
              <div className="segbar" role="img" aria-label={S.ckmTitle}>
                {cats.filter((c) => agg.totals[c] > 0).map((c) => <span key={c} style={{ flexGrow: agg.totals[c], background: `var(--c-${c})` }} />)}
              </div>
              <Legend items={cats.map((c) => ({ label: t.cat[c], color: `var(--c-${c})`, value: agg.dist ? `${fmt.n1(agg.totals[c] / agg.dist)} Ft/km` : '–' }))} />
            </ChartCard>

            <ChartCard title={M.tco} figure={tco ? fmt.money(tco.perYear) : null} unit={tco ? M.tcoPerYear : null}
              note={tco ? M.tcoNote(fmt.money(tco.dep), fmt.money(tco.running)) : M.tcoEmpty}>
              {tco ? (
                <>
                  <div className="segbar" role="img" aria-label={M.tco}>
                    <span style={{ flexGrow: tco.dep, background: 'var(--ink-2)' }} /><span style={{ flexGrow: tco.running, background: 'var(--accent)' }} />
                  </div>
                  <Legend items={[{ label: M.value, color: 'var(--ink-2)', value: fmt.money(tco.dep) }, { label: S.totalSpent, color: 'var(--accent)', value: fmt.money(tco.running) }, ...(tco.perKm ? [{ label: S.costKm, color: 'transparent', value: `${fmt.n1(tco.perKm)} Ft/km` }] : [])]} />
                </>
              ) : <button className="btn btn-small" onClick={openCar}>{M.carDetails}</button>}
            </ChartCard>

            {versus.length > 1 && (
              <ChartCard title={M.compare} note={M.compareNote}>
                <ul className="versus">
                  {versus.map((v) => (
                    <li key={v.id} className={v.id === car.id ? 'me' : ''}>
                      <span className="row-title">{v.name}</span>
                      <span className="versus-bar" style={{ '--w': `${v.perKm ? (v.perKm / Math.max(...versus.map((x) => x.perKm || 0))) * 100 : 0}%` }} />
                      <span className="versus-nums"><b>{v.perKm ? `${fmt.n1(v.perKm)} Ft/km` : '–'}</b><span>{v.cons ? `${fmt.n1(v.cons)} l/100 km` : '–'}</span><span>{fmt.money(v.total)}</span></span>
                    </li>
                  ))}
                </ul>
              </ChartCard>
            )}

            <ChartCard title={M.trips} note={tags.length ? M.tripsNote : M.tripsEmpty}>
              {tags.length > 0 && (
                <ul className="plain-list">
                  {tags.map((g) => (
                    <li key={g.tag}>
                      <span className="row-main"><span className="row-title"><span className="tag">{g.tag}</span></span><span className="row-sub">{t.exp.count(g.count, fmt.money(g.total)).split(',')[0]}{g.dist ? `, ${fmt.int(g.dist)} km` : ''}</span></span>
                      <b>{fmt.money(g.total)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </ChartCard>

            {ofc && (
              <ChartCard wide title={S.odoFcTitle} figure={fmt.int(Math.round(ofc.perYear / 100) * 100)} unit={S.odoFcUnit}
                note={[ofc.reach ? S.odoFcReach(fmt.int(ofc.next), fmt.monthLong(monthKey(ofc.reach))) : null, S.odoFcNote].filter(Boolean).join(' ')}>
                <OdoForecast f={ofc} />
              </ChartCard>
            )}

            {keep.years.length > 0 && (
              <ChartCard title={S.keepTitle} figure={fmt.money(keep.last12)} unit={S.keepUnit}
                note={keep.value ? S.keepNote(Math.round(keep.share * 100), fmt.money(keep.value)) : S.keepNoValue}>
                <ol className="place-list keep-list">
                  {keep.years.map((y) => (
                    <li key={y.year}>
                      <span className="place-bar" style={{ '--w': `${(y.total / keepMax) * 100}%` }} />
                      <span className="row-title">{y.year}</span>
                      <span className="row-sub">{keep.value ? S.keepShare(Math.round((y.total / keep.value) * 100)) : ''}</span>
                      <b>{fmt.money(y.total)}</b>
                    </li>
                  ))}
                  {keep.value && (
                    <li className="keep-value">
                      <span className="place-bar" style={{ '--w': `${(keep.value / keepMax) * 100}%` }} />
                      <span className="row-title">{S.keepValue}</span><span className="row-sub" /><b>{fmt.money(keep.value)}</b>
                    </li>
                  )}
                </ol>
                {!keep.value && <button className="btn btn-small" onClick={openCar}>{M.carDetails}</button>}
              </ChartCard>
            )}

            <ChartCard wide full title={S.fcTitle(fc.year)} figure={fmt.money(fc.yearEnd)} note={S.fcNote(fmt.money(Math.round(fc.yearEnd / 1000) * 1000))}
              legend={<Legend items={[{ label: S.fcActual, color: 'var(--ink)', shape: 'line' }, { label: S.fcProjected, color: 'var(--ink)', shape: 'dash' }, ...(fc.hasLast ? [{ label: S.fcLast, color: 'var(--ink-3)', shape: 'line' }] : [])]} />}>
              <Plot {...link(fc.months)} height={220} scale={fcScale} yFmt={fmt.compact} label={S.fcTitle(fc.year)}
                tooltip={(i) => <TipRows title={fmt.monthLong(fc.months[i])} rows={[
                  fc.actual[i] != null ? [S.fcActual, fmt.money(fc.actual[i])] : [S.fcProjected, fmt.money(fc.projected[i])],
                  ...(fc.hasLast ? [[S.fcLast, fmt.money(fc.lastCum[i])]] : []),
                ]} />}>
                {(s) => (<>
                  {fc.hasLast && <Line s={s} values={fc.lastCum} color="var(--ink-3)" width={1.5} />}
                  <Line s={s} values={fc.projected} color="var(--ink)" dashed />
                  <Line s={s} values={fc.actual} color="var(--ink)" area />
                </>)}
              </Plot>
            </ChartCard>
          </div>
        </>
      )}
    </div>
  )
}

export function Log() {
  const { t, fmt, entries, openExport, openNew, focus } = useApp()
  const [cat, setCat] = useState('all')
  const [view, setView] = useState('list')
  // A long log is drawn a few months at a time; more are added as the end of the list comes near.
  const [shown, setShown] = useState(8)
  const more = useRef(null)
  useEffect(() => { setShown(8) }, [cat])
  // Arriving to look at particular entries: the plain list of everything, drawn far enough back to hold them.
  useEffect(() => {
    const ids = (focus?.keys || []).filter((k) => k.startsWith('e-')).map((k) => k.slice(2))
    if (!ids.length) return
    const first = entries.find((e) => ids.includes(e.id))
    setCat('all'); setView('list')
    if (first) setShown((n) => Math.max(n, new Set(entries.filter((e) => e.date >= first.date).map((e) => monthKey(e.date))).size + 1))
  }, [focus])
  useEffect(() => {
    const el = more.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) setShown((n) => n + 8) }, { rootMargin: '900px 0px' })
    io.observe(el)
    return () => io.disconnect()
  })
  const span = useMemo(() => { const p = entries.filter((e) => e.type === 'fuel' && e.litres > 0 && !e.litresEst).map((e) => e.amount / e.litres); return p.length > 2 ? [Math.min(...p), Math.max(...p)] : null }, [entries])
  const scrolled = useScrolled(220, 60)
  const [unfold, setUnfold] = useState(false)
  useEffect(() => { if (!scrolled) setUnfold(false) }, [scrolled])
  const [foldRef, foldGap] = useFold(scrolled && !unfold)
  const groups = useMemo(() => {
    const out = []
    for (const e of [...entries].reverse()) {
      if (cat !== 'all' && e.cat !== cat) continue
      const k = monthKey(e.date)
      if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, items: [], total: 0 })
      const g = out[out.length - 1]
      g.items.push(e); g.total += e.amount
    }
    return out
  }, [entries, cat])
  return (
    <div className="page log">
      <header className="page-head">
        <div className="head-row">
          <h1>{t.log.title}</h1>
          <button className="btn btn-small" onClick={openExport}><Icon name="download" size={18} />{t.exp.open}</button>
        </div>
        <div ref={foldRef} className={`filters${scrolled && !unfold ? ' folded' : ''}`}>
          <button className="fold-bar" aria-expanded={unfold} onClick={() => setUnfold(true)}>
            <span><b>{view === 'cal' ? t.cal.month : t.cal.list}</b>, {cat === 'all' ? t.log.all : t.cat[cat]}</span>
            <Icon name="chevron" size={18} />
          </button>
          <div className="only-phone"><CarPicker /></div>
          <Segmented label={t.cal.view} value={view} onChange={setView} options={[['list', t.cal.list], ['cal', t.cal.month]]} />
          <div className="chips" role="group">
            {['all', ...CATS].map((c) => (
              <button key={c} className={`chip${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c !== 'all' && <i style={{ background: `var(--c-${c})` }} />}{c === 'all' ? t.log.all : t.cat[c]}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="fold-gap" style={{ height: foldGap }} aria-hidden="true" />
      {!groups.length && <Empty icon="log" title={cat === 'all' ? t.cal.emptyTitle : t.log.empty} text={cat === 'all' ? t.cal.emptyText : null} action={cat === 'all' ? t.cal.emptyGo : null} onAction={openNew} />}
      {view === 'cal' && groups.length > 0 && <CalendarView entries={entries} cat={cat} />}
      {view === 'list' && groups.slice(0, shown).map((g) => (
        <section key={g.key} className="log-group">
          <header><h2>{fmt.monthLong(g.key)}</h2><span>{fmt.money(g.total)}</span></header>
          <ul className="rows">{g.items.map((e) => <EntryRow key={e.id} e={e} thumbs swipe span={span} />)}</ul>
        </section>
      ))}
      {view === 'list' && shown < groups.length && <div ref={more} className="log-more" aria-hidden="true" />}
    </div>
  )
}

// Where a reminder's date comes from, in words, with a way to the source.
function RemWhy({ r, odo }) {
  const { t, fmt, openEntry, openCar, show } = useApp()
  const W = t.why, w = r.why
  let text = '', acts = []
  if (w?.kind === 'entry') {
    text = (r.id === 'vignette' ? W.vignette : W.payment)(fmt.date(w.entry.date), fmt.date(r.due))
    acts = [[W.showEntry, () => openEntry(w.entry)], ...(r.id === 'insurance' ? [[W.addDoc, () => openCar('papers')]] : [])]
  } else if (w?.kind === 'doc') {
    text = W.doc(w.doc.name)
    acts = [[W.showDoc, () => show({ car: 'papers', keys: [`doc-${w.doc.id}`] })]]
  } else if (w?.kind === 'tyres') {
    text = W.tyres; acts = [[W.openTyres, () => openCar('tyres')]]
  } else if (w?.kind === 'car') {
    text = W.car; acts = [[t.more.carDetails, () => openCar('car')]]
  } else if (r.plan) {
    const every = [r.km && `${fmt.int(r.km)} km`, r.months && t.plan.months(r.months)].filter(Boolean).join(` ${t.rem.or} `)
    text = W.plan(fmt.date(r.last.date), r.last.odo ? fmt.int(r.last.odo) : null, every, fmt.int(odo))
    acts = [...(r.last.entry ? [[W.showEntry, () => openEntry(r.last.entry)]] : []), [W.showPlan, () => show({ keys: [`row-${r.id}`] })]]
  }
  return (
    <div className="rem-why">
      <p>{text}</p>
      <div className="notice-actions">{acts.map(([label, fn]) => <button key={label} className="btn btn-small" onClick={fn}>{label}</button>)}</div>
    </div>
  )
}

export function Reminders() {
  const { t, fmt, car, entries, now, st, setToast, focus } = useApp()
  const [open, setOpen] = useState(focus?.rem || null)
  useEffect(() => { if (focus?.rem) setOpen(focus.rem) }, [focus])
  const rem = useMemo(() => reminders(car, entries, now, st.info?.[car.id]?.docs, { plan: st.info?.[car.id]?.plan, tyres: st.info?.[car.id]?.tyres, gearbox: st.info?.[car.id]?.gearbox }), [car, entries, now, st.info])
  const toCal = () => deliver(`garage-${car.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`, remindersIcs(rem.list, car, t), 'download').then((r) => r === 'failed' && setToast(t.exp.failed))
  return (
    <div className="page reminders">
      <header className="page-head"><div className="head-row"><h1>{t.rem.title}</h1><button className="btn btn-small" onClick={toCal}><Icon name="clock" size={18} />{t.rem.toCal}</button></div><div className="filters"><div className="only-phone"><CarPicker /></div></div></header>
      <ul className="rem-list">
        {rem.list.map((r) => (
          <li key={r.id} data-f={`rem-${r.id}`} className={`card rem tap${open === r.id ? ' open' : ''}`} onClick={(e) => !e.target.closest('button, a') && setOpen(open === r.id ? null : r.id)}>
            <Gauge frac={r.frac} status={r.status} size={84}><b>{Math.round(Math.min(1, r.frac) * 100)}%</b></Gauge>
            <div>
              <h2>{remTitle(r, t)}</h2>
              <p>{remText(r, t, fmt)}</p>
              <p className="sub">{r.due ? t.rem.due(fmt.date(r.due)) : ''}{r.interval ? `. ${t.rem.every(fmt.int(r.interval[0]), r.interval[1])}` : ''}</p>
            </div>
            <span className="rem-foot"><StatusTag status={r.status} /><button className="link" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{t.why.ask}<Icon name="chevron" size={14} /></button></span>
            {open === r.id && <RemWhy r={r} odo={rem.odo} />}
          </li>
        ))}
      </ul>
      <PlanPanel />
      <section className="card"><h2>{t.more.docs}</h2><DocsPanel /></section>
      <p className="foot-note">{t.rem.calNote}</p>
    </div>
  )
}

export function Settings() {
  const { t, st, set, swap, mode, setToast, resetMine, openExport, signedIn, email, signOut } = useApp()
  const S = t.set
  const [legal, setLegal] = useState(null)
  return (
    <div className="page settings">
      <header className="page-head"><h1>{S.title}</h1></header>
      <ProfileCard />
      <section className="card">
        <h2>{S.appearance}</h2>
        <h3>{S.theme}</h3>
        <div className="themes" role="radiogroup" aria-label={S.theme}>
          {Object.entries(S.themes).map(([id, [name, desc]]) => (
            <button key={id} role="radio" aria-checked={st.theme === id} className={`theme${st.theme === id ? ' on' : ''}`} onClick={(e) => swap(e, { theme: id })}>
              <span className="theme-prev" data-theme={id} data-mode={mode} aria-hidden="true">
                <i className="tp-bar" /><i className="tp-fig" /><i className="tp-line" /><i className="tp-dots"><b /><b /><b /><b /></i>
              </span>
              <span className="theme-name">{name}{st.theme === id && <Icon name="check" size={16} />}</span>
              <span className="sub">{desc}</span>
            </button>
          ))}
        </div>
        <h3>{S.mode}</h3>
        <Segmented label={S.mode} value={st.mode} onChange={(v, e) => swap(e, { mode: v })} options={Object.entries(S.modes)} />
      </section>
      <section className="card">
        <h2>{S.language}</h2>
        <Segmented label={S.language} value={st.lang} onChange={(v) => set({ lang: v })} options={[['en', 'English'], ['hu', 'Magyar']]} />
        <h3>{S.units}</h3>
        <p>{S.unitsValue}</p>
        <h3>{S.estimates}</h3>
        <label className="switch">
          <input type="checkbox" checked={st.estLitres !== false} onChange={(e) => set({ estLitres: e.target.checked })} />
          <span className="switch-track" aria-hidden="true" />
          <span className="switch-text"><b>{S.estLitres}</b><small>{S.estLitresHint}</small></span>
        </label>
      </section>
      <section className="card">
        <h2>{S.data}</h2>
        {!signedIn && <p>{S.demoNote}</p>}
        <div className="loc-actions"><button className="btn" onClick={openExport}><Icon name="download" size={20} />{t.exp.title}</button>{!signedIn && <button className="btn" onClick={() => { resetMine(); setToast(S.resetDone) }}>{S.reset}</button>}</div>
        <DataTools />
        <h3>{S.account}</h3>
        {signedIn ? <AccountTools /> : <p>{S.accountNote}</p>}
        <h3>{S.privacy}</h3>
        <p>{signedIn ? S.privacyCloud : S.privacyNote}</p>
        <div className="loc-actions"><button className="btn btn-small" onClick={() => setLegal('privacy')}>{t.legal.privacy}</button><button className="btn btn-small" onClick={() => setLegal('terms')}>{t.legal.terms}</button></div>
      </section>
      {legal && <LegalSheet page={legal} onClose={() => setLegal(null)} />}
    </div>
  )
}
