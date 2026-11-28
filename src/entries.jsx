// Adding an entry, looking at one, and its photos and PDFs.
import { useEffect, useMemo, useRef, useState } from 'react'
import { mergeEntries, fuelSeries, isoDay, KIND_CAT, newId, parseDay } from './data.js'
import { prepare, openPdf, renderPage, blobOf } from './files.js'
import { useApp, Icon, Segmented } from './ui.jsx'
import { LocEditor } from './geo.jsx'
import { nextDate } from './extras.js'
import { CAN_SCAN, readReceipt, CURRENCIES } from './ocr.js'
import { rateToHuf } from './places.js'

const SERVICE_KINDS = ['oil', 'tyres', 'brakes', 'battery', 'inspection', 'repair']
const COST_KINDS = ['insurance', 'tax', 'vignette', 'parking', 'wash']
const num = (s) => { const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null }
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])
}

// Thumbnails of attached files plus the "add" tile. Used in the new-entry form and in the entry view.
export function FileStrip({ files, onAdd, onOpen, onRemove }) {
  const { t, setToast } = useApp()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const pick = async (e) => {
    const list = [...(e.target.files || [])]
    e.target.value = ''
    if (!list.length) return
    setBusy(true)
    const done = []
    for (const f of list) {
      try {
        const rec = await prepare(f)
        if (rec.error) setToast(rec.error === 'size' ? t.entry.tooBig(rec.name) : t.entry.badType(rec.name))
        else done.push(rec)
      } catch { setToast(t.entry.badType(f.name)) }
    }
    setBusy(false)
    if (done.length) onAdd(done)
  }
  return (
    <div className="files">
      <ul className="file-strip">
        {files.map((a) => (
          <li key={a.id} className="file">
            <button type="button" className="file-thumb" onClick={() => onOpen?.(a)} aria-label={t.entry.open(a.name)}>
              {a.thumb ? <img src={a.thumb} alt="" /> : <Icon name="doc" size={26} />}
              {a.kind === 'pdf' && <span className="file-tag">PDF</span>}
            </button>
            <span className="file-name" title={a.name}>{a.name}</span>
            <span className="file-meta">{a.kind === 'pdf' && a.pages ? `${t.entry.pages(a.pages)}, ` : ''}{kb(a.size)}</span>
            {onRemove && <button type="button" className="file-x" aria-label={`${t.entry.remove}: ${a.name}`} onClick={() => onRemove(a)}><Icon name="close" size={14} /></button>}
          </li>
        ))}
        <li>
          <button type="button" className="file-add" onClick={() => input.current.click()} disabled={busy}>
            <Icon name={busy ? 'clock' : 'clip'} size={22} />
            <span>{busy ? t.entry.loading : t.entry.addFile}</span>
          </button>
        </li>
      </ul>
      <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={pick} />
    </div>
  )
}

export function Viewer({ file, onClose }) {
  const { t } = useApp()
  const [url, setUrl] = useState(null)
  const [pdf, setPdf] = useState({ state: 'loading', pages: 0 })
  const body = useRef(null)
  useEscape(onClose)
  useEffect(() => {
    let dead = false, obj
    if (file.kind === 'image') { blobOf(file).then((b) => { if (!dead && b) { obj = URL.createObjectURL(b); setUrl(obj) } }).catch(() => {}) }
    else {
      (async () => {
        try {
          const doc = await openPdf(await blobOf(file))
          if (dead) return
          const pages = Math.min(doc.numPages, 30)
          setPdf({ state: 'ok', pages })
          await new Promise((r) => requestAnimationFrame(r))
          const width = Math.min(900, body.current.clientWidth - 32)
          const canvases = body.current.querySelectorAll('canvas')
          for (let i = 0; i < pages && !dead; i++) await renderPage(doc, i + 1, width, canvases[i])
        } catch { if (!dead) setPdf({ state: 'failed', pages: 0 }) }
      })()
    }
    return () => { dead = true; if (obj) URL.revokeObjectURL(obj) }
  }, [file])
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label={file.name}>
      <header>
        <span className="viewer-name">{file.name}</span>
        <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
      </header>
      <div className="viewer-body" ref={body}>
        {file.kind === 'image' && url && <img src={url} alt={file.name} />}
        {file.kind === 'pdf' && pdf.state === 'loading' && <p className="viewer-note">{t.entry.loading}</p>}
        {file.kind === 'pdf' && pdf.state === 'failed' && <p className="viewer-note">{t.entry.noPreview}</p>}
        {file.kind === 'pdf' && Array.from({ length: pdf.pages }, (_, i) => <canvas key={i} />)}
      </div>
    </div>
  )
}

function TagField({ value, onChange }) {
  const { t, entries } = useApp()
  const M = t.more
  const known = [...new Set([...entries.map((e) => e.tag).filter(Boolean), ...M.tagSuggest])].slice(0, 5)
  return (
    <div className="field field-wide">
      <span>{M.tag} <small>({t.fuel.optional})</small></span>
      <span className="input"><input value={value} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></span>
      <div className="chips">{known.filter((k) => k !== value).map((k) => <button type="button" key={k} className="chip" onClick={() => onChange(k)}>{k}</button>)}</div>
    </div>
  )
}

export function EntrySheet({ onClose }) {
  const { t, fmt, car, entries, now, addEntry, addRecur, setToast, openOdo } = useApp()
  const M = t.more
  const F = t.fuel, E = t.entry
  const fs = useMemo(() => entries.filter((e) => e.type === 'fuel'), [entries])
  const lastOdo = Math.max(car.startOdo || 0, ...entries.map((e) => e.odo || 0))
  const lastFuel = fs[fs.length - 1]
  const [type, setType] = useState('fuel')
  const [f, setF] = useState({ date: isoDay(now), odo: '', litres: '', total: '', full: true, station: '', kind: 'oil', costKind: 'insurance', workshop: '', note: '' })
  const [files, setFiles] = useState([])
  const [loc, setLoc] = useState(null)
  const [tag, setTag] = useState('')
  const [repeat, setRepeat] = useState('none')
  const [cur, setCur] = useState('HUF')
  const [rate, setRate] = useState(1)   // forints per unit of the chosen currency; null while unknown
  const [scan, setScan] = useState(null)   // { busy, pct } while reading, { note, warn, read } afterwards
  const scanIn = useRef(null)
  const onScan = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setScan({ busy: true, pct: null })
    try {
      const rec = await prepare(file)
      if (rec.error || rec.kind !== 'image') { setScan(null); return setToast(E.badType(file.name)) }
      setFiles((x) => [...x, rec])
      if (rec.gps && !loc) setLoc({ ...rec.gps, src: 'photo' })
      const r = await readReceipt(rec.blob, (p) => setScan({ busy: true, pct: Math.round(p * 100) }))
      const read = []
      const patch = {}
      if (r.total) { patch.total = String(r.total).replace('.', ','); read.push('total') }
      if (r.total && r.currency && CURRENCIES.includes(r.currency)) setCur(r.currency)
      if (type === 'fuel' && r.litres) { patch.litres = String(r.litres).replace('.', ','); read.push('litres') }
      if (r.date) { patch.date = r.date; read.push('date') }
      if (type === 'fuel' && r.station) { patch.station = r.station; read.push('station') }
      setF((s) => ({ ...s, ...patch }))
      setScan(read.length ? { read, note: E.scanned(read.map((k) => E.scanFields[k]).join(', ')), warn: [type === 'fuel' && r.agrees === false ? E.scanMismatch : null, r.total && r.currency !== 'HUF' ? E.scannedCur(r.currency) : null].filter(Boolean).join(' ') || null } : { read, note: E.scanNothing })
    } catch { setScan({ read: [], note: E.scanFailed }) }
  }
  const [view, setView] = useState(null)
  const [tried, setTried] = useState(false)
  const first = useRef(null)
  const up = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  useEffect(() => { first.current?.focus() }, [])
  useEscape(() => (view ? setView(null) : onClose()))

  useEffect(() => {
    if (cur === 'HUF') { setRate(1); return }
    let live = true
    setRate(null)
    rateToHuf(cur, f.date).then((r) => { if (live) setRate(r || 0) })
    return () => { live = false }
  }, [cur, f.date])
  const odo = num(f.odo), litres = num(f.litres), paid = num(f.total)
  const total = paid != null && rate ? paid * rate : cur === 'HUF' ? paid : null
  const origNote = cur !== 'HUF' && paid ? `${f.total.trim()} ${cur}` : ''
  const withOrig = (n) => [n, origNote].filter(Boolean).join(', ')
  // A reading has to fit between the ones logged before and after its date, so past fill-ups can be added.
  const day = f.date ? +parseDay(f.date) : +now
  const before = Math.max(car.startOdo || 0, ...entries.filter((e) => e.odo > 0 && +e.date < day).map((e) => e.odo))
  const afterAll = entries.filter((e) => e.odo > 0 && +e.date > day).map((e) => e.odo)
  const after = afterAll.length ? Math.min(...afterAll) : null
  const loose = after != null && before >= after   // the log itself is out of order here, so it cannot set limits
  const odoErr = odo == null || odo <= 0 ? F.errOdoMin(fmt.int(before))
    : loose ? null
      : odo < before || (after != null && odo > after) ? (after != null ? F.errOdoRange(fmt.int(before), fmt.int(after)) : F.errOdoMin(fmt.int(before))) : null
  const err = type === 'fuel' ? {
    odo: odoErr,
    litres: litres == null || litres <= 0 ? F.errLitres : litres > car.tank * 1.05 ? F.errTank(car.tank) : null,
    total: paid == null || paid <= 0 ? F.errTotal : total == null ? E.rateMissing : null,
  } : { total: paid == null || paid <= 0 ? E.errAmount : total == null ? E.rateMissing : null }
  const ok = !Object.values(err).some(Boolean)
  const id = useRef(newId()).current
  const draft = !ok ? null : type === 'fuel'
    ? { id, type, kind: 'fuel', cat: 'fuel', date: f.date, odo, litres, amount: Math.round(total), full: f.full, station: f.station.trim(), note: origNote }
    : type === 'service'
      ? { id, type, kind: f.kind, cat: 'maint', date: f.date, odo: odo || null, amount: Math.round(total), workshop: f.workshop.trim(), note: withOrig(f.note.trim()) }
      : { id, type, kind: f.costKind, cat: KIND_CAT[f.costKind], date: f.date, amount: Math.round(total), note: withOrig(f.note.trim()) }
  const cons = useMemo(() => {
    if (!draft || type !== 'fuel' || !draft.full) return null
    return fuelSeries(mergeEntries({ entries }, [draft])).find((r) => r.id === id)?.cons ?? null
  }, [type, draft?.odo, draft?.litres, draft?.full, entries])
  const show = (k) => tried && err[k]
  const submit = (e) => {
    e.preventDefault(); setTried(true)
    if (!ok) return
    addEntry({ ...draft, ...(loc ? { loc } : {}), ...(tag.trim() ? { tag: tag.trim() } : {}) }, files)
    if (type === 'cost' && repeat !== 'none') addRecur({ id: newId(), carId: car.id, kind: draft.kind, cat: draft.cat, amount: draft.amount, note: draft.note, every: repeat, next: nextDate(draft.date, repeat) })
    setToast(type === 'fuel' ? F.saved : E.saved)
    onClose()
  }
  const Field = ({ k, label, unit, mode = 'numeric', ph, wide, optional, innerRef }) => (
    <label className={`field${show(k) ? ' bad' : ''}${wide ? ' field-wide' : ''}${scan?.read?.includes(k) ? ' read' : ''}`}>
      <span>{label}{optional && <small> ({F.optional})</small>}</span>
      <span className="input"><input ref={innerRef} inputMode={k === 'total' ? 'decimal' : mode} autoComplete="off" value={f[k]} onChange={up(k)} placeholder={ph} aria-invalid={!!show(k)} />
        {k === 'total' ? (
          <select className="cur" aria-label={E.currency} value={cur} onChange={(e) => setCur(e.target.value)}>{CURRENCIES.map((c) => <option key={c} value={c}>{c === 'HUF' ? 'Ft' : c}</option>)}</select>
        ) : unit && <i>{unit}</i>}</span>
      {k === 'total' && cur !== 'HUF' && paid > 0 && <small className="sub">{rate == null ? E.rateWait : rate ? E.approx(fmt.money(paid * rate), fmt.n2(rate), cur) : E.rateMissing}</small>}
      {show(k) && <em>{err[k]}</em>}
    </label>
  )
  const dateField = (
    <label className="field">
      <span>{F.date}</span>
      <span className="input"><input type="date" value={f.date} max={isoDay(now)} onChange={up('date')} /></span>
    </label>
  )
  const select = (k, label, kinds) => (
    <label className="field field-wide">
      <span>{label}</span>
      <span className="input input-select">
        <select value={f[k]} onChange={up(k)}>{kinds.map((x) => <option key={x} value={x}>{t.kind[x]}</option>)}</select>
        <Icon name="chevron" size={18} />
      </span>
    </label>
  )

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onSubmit={submit} noValidate>
        <header>
          <h2 id="sheet-title">{E.title}</h2>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}, {F.lastOdo(fmt.int(lastOdo))} <button type="button" className="link inline" onClick={() => { onClose(); openOdo() }}>{F.fixOdo}</button></p>
        <Segmented label={E.title} value={type} onChange={(v) => { setType(v); setTried(false) }} options={Object.entries(E.types)} />

        {CAN_SCAN && (
          <div className="scan">
            <button type="button" className="btn scan-btn" disabled={scan?.busy} onClick={() => scanIn.current.click()}>
              <Icon name="camera" size={20} />{scan?.busy ? (scan.pct == null ? E.scanStart : E.scanning(scan.pct)) : E.scan}
            </button>
            {scan?.busy && <span className="meter scan-meter" style={{ '--f': `${scan.pct ?? 4}%` }} />}
            {!scan && <p className="sub">{E.scanHint}</p>}
            {scan?.note && <p className={`scan-note${scan.read.length ? ' ok' : ''}`} role="status"><Icon name={scan.read.length ? 'check' : 'alert'} size={18} /><span>{scan.note}{scan.warn ? ` ${scan.warn}` : ''}</span></p>}
            <input ref={scanIn} type="file" accept="image/*" hidden onChange={onScan} />
          </div>
        )}

        {type === 'fuel' && (
          <dl className="readout" aria-live="polite">
            <div><dt>{F.ppl}</dt><dd>{litres && total ? fmt.n1(total / litres) : '–'}<small>Ft/l</small></dd></div>
            <div><dt>{F.dist}</dt><dd>{odo && odo > lastOdo ? fmt.int(odo - lastOdo) : '–'}<small>km</small></dd></div>
            <div><dt>{F.cons}</dt><dd>{cons != null ? fmt.n1(cons) : '–'}<small>l/100 km</small></dd></div>
          </dl>
        )}

        <div className="fields">
          {type === 'fuel' && (<>
            {Field({ k: 'odo', label: F.odometer, unit: 'km', ph: fmt.int(lastOdo + 600), innerRef: first })}
            {Field({ k: 'litres', label: F.litres, unit: 'l', mode: 'decimal', ph: '42,5' })}
            {Field({ k: 'total', label: F.total, unit: 'Ft', ph: '26 000' })}
            {dateField}
            {Field({ k: 'station', label: F.station, mode: 'text', wide: true, optional: true })}
            {lastFuel?.station && f.station !== lastFuel.station && (
              <button type="button" className="chip field-wide same" onClick={() => { setF((x) => ({ ...x, station: lastFuel.station })); if (lastFuel.loc) setLoc({ lat: lastFuel.loc.lat, lng: lastFuel.loc.lng, src: 'manual' }) }}>
                <Icon name="pin" size={16} />{M.sameStation(lastFuel.station)}
              </button>
            )}
            <label className="switch field-wide">
              <input type="checkbox" checked={f.full} onChange={up('full')} />
              <span className="switch-track" aria-hidden="true" />
              <span className="switch-text"><b>{F.full}</b><small>{f.full ? F.fullHint : F.needFull}</small></span>
            </label>
          </>)}
          {type === 'service' && (<>
            {select('kind', E.kind, SERVICE_KINDS)}
            {Field({ k: 'total', label: E.cost, unit: 'Ft', ph: '48 000' })}
            {dateField}
            {Field({ k: 'odo', label: F.odometer, unit: 'km', ph: fmt.int(lastOdo), optional: true })}
            {Field({ k: 'workshop', label: E.workshop, mode: 'text', optional: true })}
            {Field({ k: 'note', label: E.notes, mode: 'text', wide: true, optional: true })}
          </>)}
          {type === 'cost' && (<>
            {select('costKind', E.costKind, COST_KINDS)}
            {Field({ k: 'total', label: E.amount, unit: 'Ft', ph: '12 000' })}
            {dateField}
            {Field({ k: 'note', label: E.notes, mode: 'text', wide: true, optional: true })}
            <div className="field field-wide"><span>{M.repeat}</span><Segmented label={M.repeat} value={repeat} onChange={setRepeat} options={Object.entries(M.repeats)} /></div>
          </>)}
          <TagField value={tag} onChange={setTag} />
        </div>

        <section className="sheet-files">
          <h3>{E.files}</h3>
          <FileStrip files={files} onOpen={setView}
            onAdd={(recs) => {
              setFiles((x) => [...x, ...recs])
              const g = recs.find((r) => r.gps)?.gps
              if (g && !loc) { setLoc({ ...g, src: 'photo' }); setToast(t.loc.photoFound) }
            }} onRemove={(a) => setFiles((x) => x.filter((y) => y.id !== a.id))} />
          <p className="sub">{E.filesHint}</p>
        </section>

        <LocEditor loc={loc} onChange={setLoc} fuel={type === 'fuel'} near={lastFuel?.loc}
          onPlace={(p) => setF((x) => (type === 'fuel' ? { ...x, station: p.label } : type === 'service' ? { ...x, workshop: x.workshop || p.label } : x))} />

        <footer>
          <button type="button" className="btn" onClick={onClose}>{F.cancel}</button>
          <button type="submit" className="btn btn-primary">{type === 'fuel' ? F.save : E.save}</button>
        </footer>
      </form>
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </div>
  )
}

export function EntryDetail({ entry, onClose }) {
  const { t, fmt, entries, atts, addFiles, removeFile, removeEntry, setToast, setLoc, setTag } = useApp()
  const [view, setView] = useState(null)
  const files = atts.filter((a) => a.entryId === entry.id)
  const fuel = useMemo(() => (entry.type === 'fuel' ? fuelSeries(entries).find((r) => r.id === entry.id) : null), [entry, entries])
  useEscape(() => (view ? setView(null) : onClose()))
  const facts = [
    [t.fuel.date, fmt.date(entry.date)],
    entry.odo && [t.fuel.odometer, `${fmt.int(entry.odo)} km`],
    fuel && entry.litres > 0 && [t.fuel.litres, `${fmt.n2(entry.litres)} l${entry.full === false ? ` (${t.log.partial})` : ''}`],
    fuel?.ppl != null && [t.fuel.ppl, `${fmt.n1(fuel.ppl)} Ft/l`],
    fuel?.dist && [t.fuel.dist, `${fmt.int(fuel.dist)} km`],
    fuel?.cons != null && [t.fuel.cons, `${fmt.n1(fuel.cons)} l/100 km`],
    entry.station && [t.fuel.station, entry.station],
    entry.workshop && [t.entry.workshop, entry.workshop],
    entry.note && [t.entry.notes, entry.note],
  ].filter(Boolean)
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet detail" role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <header>
          <div className="detail-head">
            <span className="row-ico" style={{ '--k': `var(--c-${entry.cat})` }}><Icon name={entry.cat} size={18} /></span>
            <div>
              <h2 id="detail-title">{t.kind[entry.kind]}</h2>
              <span className="sub">{t.cat[entry.cat]}{entry.mine ? '' : `, ${t.entry.demo.toLowerCase()}`}</span>
            </div>
          </div>
          <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <p className="detail-amount">{fmt.money(entry.amount)}</p>
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <section className="sheet-files">
          <h3>{t.entry.files}</h3>
          <FileStrip files={files} onOpen={setView}
            onAdd={(recs) => {
              addFiles(entry.id, recs)
              const g = recs.find((r) => r.gps)?.gps
              if (g && !entry.loc) { setLoc(entry.id, { ...g, src: 'photo' }); setToast(t.loc.photoFound) }
            }}
            onRemove={(a) => { removeFile(a.id); setToast(t.entry.removed) }} />
          {!files.length && <p className="sub">{t.entry.filesHint}</p>}
        </section>
        <div className="fields detail-tag"><TagField value={entry.tag || ''} onChange={(v) => setTag(entry.id, v)} /></div>
        <LocEditor loc={entry.loc} onChange={(l) => setLoc(entry.id, l)} fuel={entry.type === 'fuel'} />
        {entry.mine && (
          <footer><button className="btn btn-danger" onClick={() => { removeEntry(entry.id); setToast(t.entry.deleted); onClose() }}>{t.entry.del}</button></footer>
        )}
      </div>
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </div>
  )
}
