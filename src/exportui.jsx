import { useEffect, useMemo, useState } from 'react'
import { CATS, isoDay, parseDay } from './data.js'
import { useApp, Icon, Segmented } from './ui.jsx'
import { selectEntries, buildCsv, buildPdf, deliver, canShare } from './export.js'
import { openPdf, renderPage, blobOf } from './files.js'

export function ExportSheet({ onClose }) {
  const { t, fmt, st, car, entries, now, setToast, atts } = useApp()
  const X = t.exp
  const first = entries.length ? entries[0].date : now
  const presets = {
    month: [new Date(now.getFullYear(), now.getMonth(), 1), now],
    q: [new Date(now.getFullYear(), now.getMonth() - 2, 1), now],
    year: [new Date(now.getFullYear(), 0, 1), now],
    all: [first, now],
  }
  const [from, setFrom] = useState(isoDay(presets.year[0]))
  const [to, setTo] = useState(isoDay(now))
  const [cats, setCats] = useState(CATS)
  const [format, setFormat] = useState('pdf')
  const [busy, setBusy] = useState(false)
  const [withFiles, setWithFiles] = useState(false)
  const share = useMemo(canShare, [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  const range = { from: from ? parseDay(from) : null, to: to ? new Date(parseDay(to).getTime() + 864e5 - 1) : null, cats }
  const rows = useMemo(() => selectEntries(entries, range), [entries, from, to, cats])
  const total = rows.reduce((a, e) => a + e.amount, 0)
  const ids = new Set(rows.map((e) => e.id))
  const files = atts.filter((a) => ids.has(a.entryId))
  const preset = Object.keys(presets).find((k) => isoDay(presets[k][0]) === from && isoDay(presets[k][1]) === to)
  const toggle = (c) => setCats((cur) => (cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : CATS.filter((x) => x === c || cur.includes(x))))

  // The file is built as soon as the choices settle, so a tap on Share or Download can hand it over at once.
  const [file, setFile] = useState(null)   // null while preparing, then { name, blob } or { error }
  const sig = [format, from, to, cats.join(), withFiles, st.lang, st.theme, car.id].join('|')
  useEffect(() => {
    setFile(null)
    if (!rows.length) return
    let live = true
    const id = setTimeout(async () => {
      try {
        const blob = format === 'csv'
          ? buildCsv(rows, { t, lang: st.lang, car })
          : await buildPdf(rows, { t, fmt, car, from: range.from, to: range.to, cats, theme: st.theme, all: entries, files: withFiles ? files : [], tools: { openPdf, renderPage, blobOf } })
        const name = `${X.file}-${car.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${from || 'start'}_${to}.${format}`
        if (live) setFile({ name, blob })
      } catch (e) { console.error(e); if (live) setFile({ error: true }) }
    }, 300)
    return () => { live = false; clearTimeout(id) }
  }, [sig, entries])
  const ready = !!file?.blob

  const run = (how) => {
    if (!ready || busy) return
    setBusy(true)
    deliver(file.name, file.blob, how).then((res) => {
      if (res === 'saved') { setToast(X.saved); onClose() }
      else if (res === 'shared') { setToast(X.shared); onClose() }
      else if (res === 'failed') setToast(X.failed)
    }).finally(() => setBusy(false))
  }

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet export" role="dialog" aria-modal="true" aria-labelledby="exp-title">
        <header>
          <h2 id="exp-title">{X.title}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <p className="sheet-car">{car.make} {car.name}</p>

        <h3>{X.period}</h3>
        <div className="chips">
          {Object.keys(presets).map((k) => (
            <button key={k} className={`chip${preset === k ? ' on' : ''}`} aria-pressed={preset === k} onClick={() => { setFrom(isoDay(presets[k][0])); setTo(isoDay(presets[k][1])) }}>{X.presets[k]}</button>
          ))}
        </div>
        <div className="fields">
          <label className="field"><span>{X.from}</span><span className="input"><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></span></label>
          <label className="field"><span>{X.to}</span><span className="input"><input type="date" value={to} min={from} max={isoDay(now)} onChange={(e) => setTo(e.target.value)} /></span></label>
        </div>

        <h3>{X.types}</h3>
        <div className="chips">
          {CATS.map((c) => (
            <button key={c} className={`chip${cats.includes(c) ? ' on' : ''}`} aria-pressed={cats.includes(c)} onClick={() => toggle(c)}>
              <i style={{ background: `var(--c-${c})` }} />{t.cat[c]}
            </button>
          ))}
        </div>

        <h3>{X.format}</h3>
        <Segmented label={X.format} value={format} onChange={setFormat} options={Object.entries(X.formats)} />
        <p className="sub">{format === 'pdf' ? X.pdfHint : X.csvHint}</p>
        {format === 'pdf' && files.length > 0 && (
          <label className="switch">
            <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text"><b>{t.more.withFiles} ({files.length})</b><small>{t.more.withFilesHint}</small></span>
          </label>
        )}

        <p className="export-count" aria-live="polite">{rows.length ? X.count(rows.length, fmt.money(total)) : X.none}</p>
        {file?.error && <p className="export-err" role="alert">{X.buildFailed}</p>}
        <footer>
          {share && <button className="btn" disabled={!ready || busy} onClick={() => run('share')}><Icon name="share" size={20} />{X.share}</button>}
          <button className="btn btn-primary" disabled={!ready || busy} onClick={() => run('download')}><Icon name="download" size={20} />{rows.length && !file ? X.working : X.download}</button>
        </footer>
      </div>
    </div>
  )
}
