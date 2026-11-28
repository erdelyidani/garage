// Adding an entry, looking at one, and its photos and PDFs.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { growFrom } from './motion.js'
import { mergeEntries, fuelSeries, isoDay, KIND_CAT, newId, parseDay, currentOdo } from './data.js'
import { prepare, openPdf, renderPage, blobOf } from './files.js'
import { useApp, Icon, Segmented } from './ui.jsx'
import { LocEditor } from './geo.jsx'
import { nextDate } from './extras.js'
import { CAN_SCAN, readReceipt, readOdometer, CURRENCIES } from './ocr.js'
import { rateToHuf, fuelNear, CAN_SEARCH } from './places.js'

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

export function EntrySheet({ onClose, initial }) {
  const { t, fmt, car, entries: allEntries, now, addEntry, editEntry, addRecur, setToast, openOdo } = useApp()
  // While an entry is edited it is left out of the checks it would otherwise fail against itself.
  const entries = useMemo(() => (initial ? allEntries.filter((e) => e.id !== initial.id) : allEntries), [allEntries, initial])
  const M = t.more
  const F = t.fuel, E = t.entry
  const fs = useMemo(() => entries.filter((e) => e.type === 'fuel'), [entries])
  const lastOdo = currentOdo(car, entries)
  const lastFuel = fs[fs.length - 1]
  const [type, setType] = useState(initial?.type || 'fuel')
  const str = (v) => (v > 0 ? String(v).replace('.', ',') : '')
  const [f, setF] = useState(() => (initial ? {
    date: isoDay(initial.date), odo: str(initial.odo), litres: initial.litresEst ? '' : str(initial.litres), total: str(initial.amount), full: initial.full !== false, station: initial.station || '',
    kind: initial.type === 'service' ? initial.kind : 'oil', costKind: initial.type === 'cost' ? initial.kind : 'insurance', workshop: initial.workshop || '', note: initial.note || '',
  } : { date: isoDay(now), odo: '', litres: '', total: '', full: true, station: '', kind: 'oil', costKind: 'insurance', workshop: '', note: '' }))
  const [files, setFiles] = useState([])
  const [loc, setLoc] = useState(initial?.loc || null)
  const [tag, setTag] = useState(initial?.tag || '')
  const [dupOk, setDupOk] = useState(false)
  // Standing at the pump: the nearest fuel station is filled in from the phone's position.
  const [here, setHere] = useState(null)   // null, 'ask', 'busy', 'none', or the station found
  const locate = () => {
    if (!navigator.geolocation) return setHere('none')
    setHere('busy')
    navigator.geolocation.getCurrentPosition(async (p) => {
      const at = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) }
      const near = await fuelNear(at).catch(() => [])
      const s = near.find((x) => x.dist <= 0.3)
      if (!s) { setHere('none'); setLoc((l) => l || { ...at, src: 'here' }); return }
      setHere(s); setF((x) => (x.station ? x : { ...x, station: s.label })); setLoc((l) => l || { lat: s.lat, lng: s.lng, src: 'here' })
    }, () => setHere('none'), { timeout: 8000, maximumAge: 60000 })
  }
  useEffect(() => {
    if (initial || !CAN_SEARCH) return
    setHere('ask')
    // Only looks by itself when the phone already allows this app to use the position.
    navigator.permissions?.query({ name: 'geolocation' }).then((r) => { if (r.state === 'granted') locate() }).catch(() => {})
  }, [])
  const [odoRead, setOdoRead] = useState(null)   // { busy } while reading, then { note }
  const odoIn = useRef(null)
  const onOdoPhoto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setOdoRead({ busy: true })
    try {
      const r = await readOdometer(file, lastOdo)
      if (r.value) { setF((x) => ({ ...x, odo: String(r.value) })); setOdoRead({ note: F.odoRead(fmt.int(r.value)), ok: true }) }
      else setOdoRead({ note: r.seen.length ? F.odoUnsure(r.seen.slice(0, 3).map((v) => fmt.int(v)).join(', ')) : F.odoNone })
    } catch { setOdoRead({ note: F.odoNone }) }
  }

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
  const logged = entries.some((e) => e.odo > 0)
  const before = Math.max(logged ? 0 : car.startOdo || 0, ...entries.filter((e) => e.odo > 0 && +e.date < day).map((e) => e.odo))
  const afterAll = entries.filter((e) => e.odo > 0 && +e.date > day).map((e) => e.odo)
  const after = afterAll.length ? Math.min(...afterAll) : null
  const loose = after != null && before >= after   // the log itself is out of order here, so it cannot set limits
  const odoErr = odo == null || odo <= 0 ? (initial ? null : F.errOdoMin(fmt.int(before)))
    : loose ? null
      : odo < before || (after != null && odo > after) ? (after != null ? F.errOdoRange(fmt.int(before), fmt.int(after)) : F.errOdoMin(fmt.int(before))) : null
  const err = type === 'fuel' ? {
    odo: odoErr,
    litres: litres == null || litres <= 0 ? (initial ? null : F.errLitres) : litres > car.tank * 1.05 ? F.errTank(car.tank) : null,
    total: paid == null || paid <= 0 ? F.errTotal : total == null ? E.rateMissing : null,
  } : { total: paid == null || paid <= 0 ? E.errAmount : total == null ? E.rateMissing : null }
  const ok = !Object.values(err).some(Boolean)
  const id = useRef(initial?.id || newId()).current
  const draft = !ok ? null : type === 'fuel'
    ? { id, type, kind: 'fuel', cat: 'fuel', date: f.date, odo: odo > 0 ? odo : null, litres: litres > 0 ? litres : null, amount: Math.round(total), full: f.full, station: f.station.trim(), note: origNote || (initial?.type === 'fuel' ? initial.note || '' : '') }
    : type === 'service'
      ? { id, type, kind: f.kind, cat: 'maint', date: f.date, odo: odo || null, amount: Math.round(total), workshop: f.workshop.trim(), note: withOrig(f.note.trim()) }
      : { id, type, kind: f.costKind, cat: KIND_CAT[f.costKind], date: f.date, amount: Math.round(total), note: withOrig(f.note.trim()) }
  const cons = useMemo(() => {
    if (!draft || type !== 'fuel' || !draft.full) return null
    return fuelSeries(mergeEntries({ entries }, [draft])).find((r) => r.id === id)?.cons ?? null
  }, [type, draft?.odo, draft?.litres, draft?.full, entries])
  const show = (k) => tried && err[k]
  // The same kind of entry with the same amount on the same day is almost always a double entry.
  const twin = draft && entries.find((e) => e.kind === draft.kind && e.amount === draft.amount && isoDay(e.date) === draft.date)
  const submit = (e) => {
    e.preventDefault(); setTried(true)
    if (!ok) return
    if (twin && !dupOk) return setDupOk(true)
    if (initial) {
      editEntry({ station: '', workshop: '', note: '', odo: null, litres: null, full: null, ...draft, loc: loc || undefined, tag: tag.trim() || undefined })
      setToast(E.updated)
      return onClose()
    }
    addEntry({ ...draft, ...(loc ? { loc } : {}), ...(tag.trim() ? { tag: tag.trim() } : {}) }, files)
    if (type === 'cost' && repeat !== 'none') addRecur({ id: newId(), carId: car.id, kind: draft.kind, cat: draft.cat, amount: draft.amount, note: draft.note, every: repeat, next: nextDate(draft.date, repeat) })
    setToast(type === 'fuel' ? F.saved : E.saved)
    onClose()
  }
  // The stations used most often, offered as one-tap choices.
  const favs = useMemo(() => {
    const m = new Map()
    for (const e of fs) if (e.station) { const x = m.get(e.station) || { name: e.station, n: 0, loc: null }; x.n++; if (e.loc) x.loc = e.loc; m.set(e.station, x) }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 3)
  }, [fs])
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
          <h2 id="sheet-title">{initial ? E.editTitle : E.title}</h2>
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
            {Field({ k: 'odo', label: F.odometer, unit: 'km', ph: fmt.int(lastOdo + 600), innerRef: first, optional: !!initial })}
            {Field({ k: 'litres', label: F.litres, unit: 'l', mode: 'decimal', ph: initial?.litresEst ? `≈ ${fmt.n1(initial.litres)}` : '42,5', optional: !!initial })}
            {Field({ k: 'total', label: F.total, unit: 'Ft', ph: '26 000' })}
            {dateField}
            {CAN_SCAN && !initial && (
              <div className="field-wide odo-photo">
                <button type="button" className="chip" disabled={odoRead?.busy} onClick={() => odoIn.current.click()}><Icon name="camera" size={16} />{odoRead?.busy ? E.scanStart : F.odoPhoto}</button>
                {odoRead?.note && <span className={`sub${odoRead.ok ? ' ok' : ''}`} role="status">{odoRead.note}</span>}
                <input ref={odoIn} type="file" accept="image/*" capture="environment" hidden onChange={onOdoPhoto} />
              </div>
            )}
            {Field({ k: 'station', label: F.station, mode: 'text', wide: true, optional: true })}
            {here && here !== 'none' && !initial && (
              <div className="field-wide here">
                {here === 'ask' && <button type="button" className="chip" onClick={locate}><Icon name="target" size={16} />{F.stationHere}</button>}
                {here === 'busy' && <span className="sub">{F.locating}</span>}
                {here?.label && <span className="sub ok" role="status"><Icon name="check" size={16} />{F.stationFound(here.label, Math.round(here.dist * 1000))}</span>}
              </div>
            )}
            {favs.some((x) => x.name !== f.station) && (
              <div className="chips field-wide favs" role="group" aria-label={M.favStations}>
                {favs.filter((x) => x.name !== f.station).map((x) => (
                  <button type="button" key={x.name} className="chip" onClick={() => { setF((y) => ({ ...y, station: x.name })); if (x.loc) setLoc({ lat: x.loc.lat, lng: x.loc.lng, src: 'manual' }) }}><Icon name="pin" size={16} />{x.name}</button>
                ))}
              </div>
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
            {!initial && <div className="field field-wide"><span>{M.repeat}</span><Segmented label={M.repeat} value={repeat} onChange={setRepeat} options={Object.entries(M.repeats)} /></div>}
          </>)}
          {initial && <TagField value={tag} onChange={setTag} />}
        </div>

        {initial ? (
          <LocEditor loc={loc} onChange={setLoc} fuel={type === 'fuel'} near={lastFuel?.loc}
            onPlace={(p) => setF((x) => (type === 'fuel' ? { ...x, station: p.label } : type === 'service' ? { ...x, workshop: x.workshop || p.label } : x))} />
        ) : (
          <details className="more-details" open={files.length > 0 || undefined}>
            <summary><Icon name="chevron" size={18} />{E.moreDetails}{(files.length > 0 || loc || tag) && <span className="sub">{[files.length > 0 && E.fileCount(files.length), loc && t.loc.title, tag].filter(Boolean).join(', ')}</span>}</summary>
            <div className="fields"><TagField value={tag} onChange={setTag} /></div>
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

          </details>
        )}

        {twin && dupOk && <p className="odo-warn" role="alert"><Icon name="alert" size={18} />{E.dupWarn(fmt.dmy(twin.date))}</p>}
        <footer>
          <button type="button" className="btn" onClick={onClose}>{F.cancel}</button>
          <button type="submit" className="btn btn-primary">{twin && dupOk ? E.saveAnyway : initial ? E.saveChanges : type === 'fuel' ? F.save : E.save}</button>
        </footer>
      </form>
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </div>
  )
}

// Opens directions in Apple Maps on Apple devices and in Google Maps elsewhere.
const routeUrl = (loc) => (/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent)
  ? `https://maps.apple.com/?daddr=${loc.lat},${loc.lng}`
  : `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`)

export function EntryDetail({ entry, onClose, from }) {
  const sheetRef = useRef(null)
  useLayoutEffect(() => { growFrom(sheetRef.current, from) }, [])
  const { t, fmt, entries, atts, addFiles, removeFile, removeEntry, setToast, setLoc, setTag, openEdit, people } = useApp()
  const [view, setView] = useState(null)
  const files = atts.filter((a) => a.entryId === entry.id)
  const fuel = useMemo(() => (entry.type === 'fuel' ? fuelSeries(entries).find((r) => r.id === entry.id) : null), [entry, entries])
  useEscape(() => (view ? setView(null) : onClose()))
  const facts = [
    [t.fuel.date, fmt.date(entry.date)],
    entry.odo && [t.fuel.odometer, `${fmt.int(entry.odo)} km`],
    fuel && entry.litres > 0 && [t.fuel.litres, entry.litresEst ? `≈ ${fmt.n1(entry.litres)} l (${t.entry.estimated})` : `${fmt.n2(entry.litres)} l${entry.full === false ? ` (${t.log.partial})` : ''}`],
    fuel?.ppl != null && [t.fuel.ppl, `${fmt.n1(fuel.ppl)} Ft/l`],
    fuel?.dist && [t.fuel.dist, `${fmt.int(fuel.dist)} km`],
    fuel?.cons != null && [t.fuel.cons, `${fuel.consEst ? '≈ ' : ''}${fmt.n1(fuel.cons)} l/100 km`],
    entry.station && [t.fuel.station, entry.station],
    entry.workshop && [t.entry.workshop, entry.workshop],
    entry.note && [t.entry.notes, entry.note],
    people?.length > 1 && entry.by && people.find((p) => p.id === entry.by) && [t.share.addedBy, people.find((p) => p.id === entry.by).email],
  ].filter(Boolean)
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={sheetRef} className="sheet detail" role="dialog" aria-modal="true" aria-labelledby="detail-title">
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
        {fuel?.consOdd != null && <p className="odo-warn" role="note"><Icon name="alert" size={18} />{t.entry.consOdd(Number.isFinite(fuel.consOdd) ? fmt.n1(fuel.consOdd) : null)}</p>}
        <LocEditor loc={entry.loc} onChange={(l) => setLoc(entry.id, l)} fuel={entry.type === 'fuel'} />
        {entry.loc && <a className="btn route" href={routeUrl(entry.loc)} target="_blank" rel="noreferrer"><Icon name="arrow" size={18} />{t.entry.route}</a>}
        {entry.mine && (
          <footer>
            <button className="btn btn-danger" onClick={() => { removeEntry(entry.id); setToast(t.entry.deleted); onClose() }}>{t.entry.del}</button>
            <button className="btn btn-primary" onClick={() => openEdit(entry)}><Icon name="edit" size={18} />{t.entry.edit}</button>
          </footer>
        )}
      </div>
      {view && <Viewer file={view} onClose={() => setView(null)} />}
    </div>
  )
}
