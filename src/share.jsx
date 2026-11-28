// Sharing a car with another account, the read-only service-book link, and the public page behind that link.
import { useEffect, useState } from 'react'
import { STR, makeFmt } from './i18n.js'
import { serviceBook, bookUrl } from './cloud.js'
import { parseDay } from './data.js'
import { useApp, Icon, BrandMark } from './ui.jsx'

export function SharePanel() {
  const { t, car, people, email, shareApi, setToast } = useApp()
  const H = t.share
  const [addr, setAddr] = useState('')
  const [busy, setBusy] = useState(false)
  const [links, setLinks] = useState(null)   // null: not loaded, false: sharing is not set up in the database
  const [withCost, setWithCost] = useState(false)
  useEffect(() => {
    let live = true
    setLinks(null)
    if (!car.shared) shareApi.bookLinks(car.id).then((l) => live && setLinks(l || []), () => live && setLinks(false))
    return () => { live = false }
  }, [car.id])
  const members = people.filter((p) => !p.owner)
  const owner = people.find((p) => p.owner)
  const fail = (e) => {
    const m = `${e?.message || ''}`
    setToast(m.includes('no_such_user') ? H.noUser : m.includes('self') ? H.self : /garage_people|share_car|car_members|car_shares|schema cache|PGRST/.test(m) ? H.notSetUp : H.failed)
  }
  const run = (p, done) => { setBusy(true); return p.then(done, fail).finally(() => setBusy(false)) }
  const add = (e) => {
    e.preventDefault()
    if (!addr.trim()) return
    run(shareApi.share(car.id, addr.trim()), () => { setToast(H.shared(addr.trim())); setAddr('') })
  }
  const copy = async (token) => {
    const url = bookUrl(token)
    try {
      if (navigator.share && /iP(hone|ad|od)|Android/.test(navigator.userAgent)) await navigator.share({ url, title: `${car.make} ${car.name}` })
      else { await navigator.clipboard.writeText(url); setToast(H.copied) }
    } catch (err) { if (err?.name !== 'AbortError') setToast(url) }
  }

  if (car.shared) {
    return (
      <section>
        <h3>{H.title}</h3>
        <p className="sub">{H.sharedBy(owner?.email || H.someone)}</p>
        <div className="loc-actions"><button className="btn btn-small btn-danger" disabled={busy} onClick={() => run(shareApi.leave(car.id), () => setToast(H.left))}>{H.leave}</button></div>
      </section>
    )
  }
  return (
    <>
      <section>
        <h3>{H.title}</h3>
        <p className="sub">{H.help}</p>
        {members.length > 0 && (
          <ul className="share-list">
            {members.map((m) => (
              <li key={m.id}><span>{m.email}</span><button className="btn btn-small btn-quiet" disabled={busy} onClick={() => run(shareApi.unshare(car.id, m.id), () => setToast(H.removed))}>{H.remove}</button></li>
            ))}
          </ul>
        )}
        <form className="share-add" onSubmit={add}>
          <label className="field"><span>{H.email}</span><span className="input"><input type="email" inputMode="email" autoComplete="off" value={addr} placeholder={email ? email.replace(/^[^@]+/, 'name') : ''} onChange={(e) => setAddr(e.target.value)} /></span></label>
          <button className="btn btn-small btn-primary" disabled={busy || !addr.trim()}>{H.add}</button>
        </form>
      </section>
      <section>
        <h3>{H.bookTitle}</h3>
        <p className="sub">{links === false ? H.notSetUp : H.bookHelp}</p>
        {links && links.map((l) => (
          <div key={l.token} className="share-link">
            <code>{bookUrl(l.token).replace(/^https?:\/\//, '').slice(0, 38)}…</code>
            <span className="sub">{l.with_cost ? H.withCost : H.noCost}</span>
            <div className="loc-actions">
              <button className="btn btn-small" onClick={() => copy(l.token)}><Icon name="share" size={18} />{H.copy}</button>
              <a className="btn btn-small" href={bookUrl(l.token)} target="_blank" rel="noreferrer">{H.open}</a>
              <button className="btn btn-small btn-danger" disabled={busy} onClick={() => run(shareApi.dropBookLink(l.token), () => { setLinks((x) => x.filter((y) => y.token !== l.token)); setToast(H.linkOff) })}>{H.turnOff}</button>
            </div>
          </div>
        ))}
        {links && (
          <>
            <label className="switch">
              <input type="checkbox" checked={withCost} onChange={(e) => setWithCost(e.target.checked)} />
              <span className="switch-track" aria-hidden="true" />
              <span className="switch-text"><b>{H.includeCost}</b><small>{H.includeCostHint}</small></span>
            </label>
            <div className="loc-actions"><button className="btn btn-small" disabled={busy} onClick={() => run(shareApi.addBookLink(car.id, withCost), (l) => setLinks((x) => [...x, l]))}><Icon name="plus" size={18} />{H.newLink}</button></div>
          </>
        )}
      </section>
    </>
  )
}

// What a visitor sees when opening a service-book link. It needs no sign-in and shows only maintenance.
export function ServiceBook({ token }) {
  const lang = navigator.language?.startsWith('hu') ? 'hu' : 'en'
  const t = STR[lang], H = t.share, fmt = makeFmt(lang)
  const [book, setBook] = useState(undefined)
  useEffect(() => {
    const el = document.documentElement
    el.dataset.theme ||= 'graphite'; el.dataset.mode ||= matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; el.lang = lang
    serviceBook(token).then((b) => setBook(b || null), () => setBook(null))
  }, [token])
  return (
    <div className="book">
      <header className="book-head"><div className="brand"><BrandMark />Garage</div><span className="sub">{H.bookTitle}</span></header>
      {book === undefined && <p className="sub">{t.auth.loading}</p>}
      {book === null && <p className="empty">{H.bookGone}</p>}
      {book && (
        <>
          <h1>{book.car.make} {book.car.name}</h1>
          <p className="sub">{[book.car.year, H.bookCount(book.entries.length)].filter(Boolean).join(', ')}</p>
          {!book.entries.length && <p className="empty">{H.bookEmpty}</p>}
          <ol className="book-list timeline-book">
            {book.entries.map((e, i) => (
              <li key={i}>
                <time>{fmt.dmy(parseDay(e.date))}</time>
                <div>
                  <b>{t.kind[e.kind] || e.kind}</b>
                  <span>{[e.workshop, e.note].filter(Boolean).join(', ')}</span>
                </div>
                <span className="book-end">{e.odo ? `${fmt.int(e.odo)} km` : ''}{e.amount != null && <b>{fmt.money(+e.amount)}</b>}</span>
              </li>
            ))}
          </ol>
          <p className="foot-note">{H.bookFoot}</p>
        </>
      )}
    </div>
  )
}
