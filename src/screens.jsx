import { useMemo, useState } from 'react'
import { aggregate, rangeMonths, forecast, reminders, places, monthKey, CATS } from './data.js'
import { MapView } from './geo.jsx'
import { tagStats, compareCars, trueCost } from './extras.js'
import { DataTools } from './extras.jsx'
import { useApp, Icon, CarPicker, Segmented, EntryRow, StatusTag, remText } from './ui.jsx'
import { Plot, Stack, Points, RefLine, Line, Legend, Gauge, CountUp, niceScale } from './charts.jsx'

function ChartCard({ title, figure, unit, note, wide, full, children, legend }) {
  return (
    <section className={`card chart-card${wide ? ' wide' : ''}${full ? ' full' : ''}`}>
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
  const { t, fmt, entries, now, car, cars, st, entriesOf, openYear, openCar } = useApp()
  const [range, setRange] = useState('12m')
  const [cats, setCats] = useState(CATS)
  const [hover, setHover] = useState(null)
  const [picked, setPicked] = useState(null)
  const months = useMemo(() => rangeMonths(range, entries, now), [range, entries, now])
  const agg = useMemo(() => aggregate(entries, months), [entries, months])
  const fc = useMemo(() => forecast(entries, now), [entries, now])
  const S = t.stats
  const spots = useMemo(() => places(agg.fills), [agg])
  const M = t.more
  const tags = useMemo(() => tagStats(entries, months), [entries, months])
  const versus = useMemo(() => (cars.length > 1 ? compareCars(cars, entriesOf, months) : []), [cars, months, st.added])
  const info = st.info?.[car.id] || {}
  const pnum = (v) => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null }
  const tco = useMemo(() => trueCost({ ...info, price: pnum(info.price), value: pnum(info.value) }, entries, now), [st.info, entries, now])

  const link = (list) => ({
    months: list, fmt,
    active: hover && list.indexOf(hover) >= 0 ? list.indexOf(hover) : null,
    picked: picked && list.indexOf(picked) >= 0 ? list.indexOf(picked) : null,
    onActive: (i) => setHover(i == null ? null : list[i]),
    onPick: (i) => setPicked((p) => (p === list[i] ? null : list[i])),
  })
  const toggle = (c) => setCats((cur) => (cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : CATS.filter((x) => x === c || cur.includes(x))))

  const rowTotal = (r) => cats.reduce((a, c) => a + r[c], 0)
  const total = cats.reduce((a, c) => a + agg.totals[c], 0)
  const consPts = agg.measured.map((f) => ({ date: f.date, v: f.cons, mark: f.cons === agg.best || f.cons === agg.worst }))
  const pricePts = agg.fills.map((f) => ({ date: f.date, v: f.ppl }))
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

  return (
    <div className="page stats">
      <header className="page-head">
        <div className="head-row">
          <h1>{S.title}</h1>
          <button className="btn btn-small" onClick={openYear}><Icon name="stats" size={18} />{M.yearReview}</button>
        </div>
        <div className="filters">
          <div className="only-phone"><CarPicker /></div>
          <Segmented label={S.rangeLabel} value={range} onChange={(v) => { setRange(v); setPicked(null) }} options={Object.entries(S.range)} />
          <div className="chips" role="group" aria-label={S.catLabel}>
            {CATS.map((c) => (
              <button key={c} className={`chip${cats.includes(c) ? ' on' : ''}`} aria-pressed={cats.includes(c)} onClick={() => toggle(c)}>
                <i style={{ background: `var(--c-${c})` }} />{t.cat[c]}
              </button>
            ))}
          </div>
        </div>
      </header>

      {empty ? <p className="empty">{S.noData}</p> : (
        <>
          <dl className="kpis">
            <div><dt>{S.totalSpent}</dt><dd><CountUp value={total} format={fmt.money} /></dd></div>
            <div><dt>{S.distance}</dt><dd><CountUp value={agg.dist} format={fmt.int} /><small>km</small></dd></div>
            <div><dt>{S.avgCons}</dt><dd><CountUp value={agg.avgCons} format={fmt.n1} /><small>l/100 km</small></dd></div>
            <div><dt>{S.costKm}</dt><dd><CountUp value={agg.dist ? total / agg.dist : null} format={fmt.n1} /><small>Ft/km</small></dd></div>
          </dl>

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

          <div className="grid" key={range}>
            <ChartCard wide title={S.spendTitle} figure={fmt.money(total / months.length)} unit={S.perMonth}
              note={topMonth && rowTotal(topMonth) > 0 ? S.spendNote(fmt.monthLong(topMonth.key), fmt.money(rowTotal(topMonth))) : null}
              legend={<Legend items={cats.map((c) => ({ label: t.cat[c], color: `var(--c-${c})`, value: fmt.money(agg.totals[c]) }))} />}>
              <Plot {...link(months)} height={220} scale={spendScale} yFmt={fmt.compact} label={S.spendTitle}
                tooltip={(i) => <TipRows title={fmt.monthLong(months[i])} rows={[...cats.filter((c) => agg.rows[i][c] > 0).map((c) => [t.cat[c], fmt.money(agg.rows[i][c]), `var(--c-${c})`]), [S.total, fmt.money(rowTotal(agg.rows[i]))]]} />}>
                {(s) => <Stack s={s} rows={agg.rows} keys={cats} />}
              </Plot>
            </ChartCard>

            <ChartCard wide title={t.loc.mapTitle} figure={spots.length ? t.loc.places(spots.length) : null}
              note={spots.length ? t.loc.mapNote(spots[0].name || t.loc.unnamed, fmt.money(spots[0].total)) : t.loc.noPlaces}>
              {spots.length > 0 && (<>
                <MapView points={spots} height={300} popup={(p, esc) => `<strong>${esc(p.name || t.loc.unnamed)}</strong><span>${fmt.money(p.total)}</span><small>${t.loc.visits(p.count)}, ${t.loc.avgPrice.toLowerCase()} ${fmt.int(p.total / p.litres)} Ft/l</small>`} />
                <p className="map-fallback sub">{t.loc.outline}</p>
                <ol className="place-list">
                  {spots.slice(0, 5).map((p) => (
                    <li key={p.key}>
                      <span className="place-bar" style={{ '--w': `${(p.total / spots[0].total) * 100}%` }} />
                      <span className="row-title">{p.name || t.loc.unnamed}</span>
                      <span className="row-sub">{t.loc.visits(p.count)}, {fmt.int(p.total / p.litres)} Ft/l</span>
                      <b>{fmt.money(p.total)}</b>
                    </li>
                  ))}
                </ol>
              </>)}
            </ChartCard>

            <ChartCard title={S.consTitle} figure={agg.avgCons != null ? fmt.n1(agg.avgCons) : '–'} unit="l/100 km"
              note={agg.best != null ? S.consNote(fmt.n1(agg.best), fmt.n1(agg.worst)) : null}>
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
                tooltip={(i) => { const p = agg.rows[i].fills.map((f) => f.ppl); return <TipRows title={fmt.monthLong(months[i])} rows={[[S.priceTitle, p.length ? `${fmt.int(p.reduce((a, b) => a + b, 0) / p.length)} Ft/l` : '–'], [S.fillUps(p.length), '']]} /> }}>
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
  const { t, fmt, entries, openExport } = useApp()
  const [cat, setCat] = useState('all')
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
        <div className="filters">
          <div className="only-phone"><CarPicker /></div>
          <div className="chips" role="group">
            {['all', ...CATS].map((c) => (
              <button key={c} className={`chip${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c !== 'all' && <i style={{ background: `var(--c-${c})` }} />}{c === 'all' ? t.log.all : t.cat[c]}
              </button>
            ))}
          </div>
        </div>
      </header>
      {!groups.length && <p className="empty">{t.log.empty}</p>}
      {groups.map((g) => (
        <section key={g.key} className="log-group">
          <header><h2>{fmt.monthLong(g.key)}</h2><span>{fmt.money(g.total)}</span></header>
          <ul className="rows">{g.items.map((e) => <EntryRow key={e.id} e={e} thumbs />)}</ul>
        </section>
      ))}
    </div>
  )
}

export function Reminders() {
  const { t, fmt, car, entries, now, st } = useApp()
  const rem = useMemo(() => reminders(car, entries, now, st.info?.[car.id]?.docs), [car, entries, now, st.info])
  return (
    <div className="page reminders">
      <header className="page-head"><h1>{t.rem.title}</h1><div className="filters"><div className="only-phone"><CarPicker /></div></div></header>
      <ul className="rem-list">
        {rem.list.map((r) => (
          <li key={r.id} className="card rem">
            <Gauge frac={r.frac} status={r.status} size={84}><b>{Math.round(Math.min(1, r.frac) * 100)}%</b></Gauge>
            <div>
              <h2>{r.title || t.rem[r.id]}</h2>
              <p>{remText(r, t, fmt)}</p>
              <p className="sub">{t.rem.due(fmt.date(r.due))}{r.interval ? `. ${t.rem.every(fmt.int(r.interval[0]), r.interval[1])}` : ''}</p>
            </div>
            <StatusTag status={r.status} />
          </li>
        ))}
      </ul>
      <p className="foot-note">{t.rem.note}</p>
    </div>
  )
}

export function Settings() {
  const { t, st, set, swap, mode, setToast, resetMine, openExport, signedIn, email, signOut } = useApp()
  const S = t.set
  return (
    <div className="page settings">
      <header className="page-head"><h1>{S.title}</h1></header>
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
      </section>
      <section className="card">
        <h2>{S.data}</h2>
        {!signedIn && <p>{S.demoNote}</p>}
        <div className="loc-actions"><button className="btn" onClick={openExport}><Icon name="download" size={20} />{t.exp.title}</button>{!signedIn && <button className="btn" onClick={() => { resetMine(); setToast(S.resetDone) }}>{S.reset}</button>}</div>
        <DataTools />
        <h3>{S.account}</h3>
        {signedIn ? (<><p>{t.auth.signedInAs(email)}</p><button className="btn" onClick={signOut}>{t.auth.signOut}</button></>) : <p>{S.accountNote}</p>}
        <h3>{S.privacy}</h3>
        <p>{signedIn ? S.privacyCloud : S.privacyNote}</p>
      </section>
    </div>
  )
}
