import { useEffect, useMemo, useState } from 'react'
import { useApp, Icon } from './ui.jsx'
import { aggregate, currentOdo, rangeMonths } from './data.js'
import { deliver, canShare } from './export.js'

const SITE = 'erdelyidani.github.io/garage'
const initials = (name) => (name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('')

export function Avatar({ src, name, size = 88 }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      {src ? <img src={src} alt="" /> : (initials(name) || <Icon name="home" size={size * 0.42} />)}
    </span>
  )
}

// A photo of any shape becomes a small square: cut from the middle, small enough to load at once everywhere.
function squarePhoto(file) {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => {
      const side = Math.min(img.width, img.height), c = document.createElement('canvas')
      c.width = c.height = 320
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320)
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = rej
    img.src = URL.createObjectURL(file)
  })
}

export function ProfileCard() {
  const { t, st, set, email, signedIn, setAvatar, openGarage, setToast } = useApp()
  const P = t.profile, p = st.profile || {}
  const put = (patch) => set({ profile: { ...p, ...patch } })
  const onPhoto = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) squarePhoto(f).then(setAvatar).catch(() => setToast(P.photoFailed))
  }
  return (
    <section className="card profile">
      <div className="profile-top">
        <label className="avatar-pick">
          <Avatar src={st.avatar} name={p.name} />
          <span className="avatar-edit"><Icon name="camera" size={16} /></span>
          <input type="file" accept="image/*" onChange={onPhoto} aria-label={st.avatar ? P.changePhoto : P.addPhoto} />
        </label>
        <div className="profile-who">
          <h2>{p.name?.trim() || P.title}</h2>
          <p className="sub">{signedIn ? email : P.demo}</p>
          {p.garage?.trim() && <p className="profile-garage"><Icon name="home" size={16} />{p.garage.trim()}</p>}
        </div>
      </div>
      <div className="fields">
        <label className="field"><span>{P.name}</span><span className="input"><input value={p.name || ''} maxLength={40} autoComplete="name" placeholder={P.namePh} onChange={(e) => put({ name: e.target.value })} /></span></label>
        <label className="field"><span>{P.garage}</span><span className="input"><input value={p.garage || ''} maxLength={32} placeholder={P.garagePh} onChange={(e) => put({ garage: e.target.value })} /></span></label>
      </div>
      <p className="sub profile-saved"><Icon name="check" size={14} />{P.saved}</p>
      <div className="loc-actions">
        <button className="btn btn-primary" onClick={openGarage}><Icon name="share" size={20} />{P.share}</button>
        {st.avatar && <button className="btn btn-quiet" onClick={() => setAvatar(null)}>{P.removePhoto}</button>}
      </div>
    </section>
  )
}

const loadImg = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src })
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r) }
// Draw a picture so that it fills a box, cut from its middle.
function cover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

// The garage as a picture to share: name, owner, the car in front and three figures, in the colours of the current design.
// No money and no number plate are drawn, since the picture is meant to leave the app.
export async function garageCard({ garage, owner, avatar, photo, carName, carSub, others, stats, brand }) {
  const css = getComputedStyle(document.documentElement), v = (n, d) => css.getPropertyValue(n).trim() || d
  const W = 1080, H = 1350, M = 72, c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d'), font = (w, s) => { g.font = `${w} ${s}px Inter, system-ui, sans-serif` }
  await document.fonts?.ready
  const [av, ph] = await Promise.all([loadImg(avatar), loadImg(photo)])
  const bg = v('--bg', '#0b0b0d'), ink = v('--ink', '#f4f4f6'), ink2 = v('--ink-2', '#a6a6ad'), accent = v('--accent', '#ff4d5e'), surface = v('--surface', '#16161a'), line = v('--line', '#2a2a30')
  // ground, with two soft lights in the accent colour
  g.fillStyle = bg; g.fillRect(0, 0, W, H)
  const glow = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, accent); gr.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1 }
  glow(120, 80, 760, 0.34); glow(W - 60, H - 120, 620, 0.16)
  g.textBaseline = 'alphabetic'
  // owner
  const A = 112
  g.save(); g.beginPath(); g.arc(M + A / 2, M + A / 2, A / 2, 0, Math.PI * 2); g.closePath(); g.clip()
  if (av) cover(g, av, M, M, A, A)
  else { g.fillStyle = surface; g.fillRect(M, M, A, A); g.fillStyle = ink; font(700, 44); g.textAlign = 'center'; g.fillText(initials(owner) || 'G', M + A / 2, M + A / 2 + 16); g.textAlign = 'left' }
  g.restore()
  g.lineWidth = 5; g.strokeStyle = accent; g.beginPath(); g.arc(M + A / 2, M + A / 2, A / 2 + 7, 0, Math.PI * 2); g.stroke()
  g.fillStyle = ink; font(700, 40); g.fillText(owner || brand, M + A + 32, M + 52, W - 2 * M - A - 32)
  g.fillStyle = ink2; font(500, 30); g.fillText(others, M + A + 32, M + 96, W - 2 * M - A - 32)
  // garage name: as large as fits on one or two lines
  const words = garage.split(/\s+/); let size = 132, lines = [garage]
  const fit = () => {
    font(800, size)
    if (g.measureText(garage).width <= W - 2 * M) return (lines = [garage], true)
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ')
      if (g.measureText(a).width <= W - 2 * M && g.measureText(b).width <= W - 2 * M) return (lines = [a, b], true)
    }
    return false
  }
  while (!fit() && size > 56) size -= 6
  font(800, size); g.fillStyle = ink
  let y = 250 + size
  for (const l of lines) { g.fillText(l, M - 4, y, W - 2 * M); y += size * 1.04 }
  // the car in front
  const top = Math.max(y - size * 0.55, 470), ph_h = H - top - 330
  g.save(); rr(g, M, top, W - 2 * M, ph_h, 44); g.clip()
  if (ph) cover(g, ph, M, top, W - 2 * M, ph_h)
  else { const gr = g.createLinearGradient(M, top, W - M, top + ph_h); gr.addColorStop(0, surface); gr.addColorStop(1, accent); g.fillStyle = gr; g.fillRect(M, top, W - 2 * M, ph_h) }
  const shade = g.createLinearGradient(0, top + ph_h * 0.45, 0, top + ph_h); shade.addColorStop(0, 'rgb(0 0 0 / 0)'); shade.addColorStop(1, 'rgb(0 0 0 / .78)')
  g.fillStyle = shade; g.fillRect(M, top, W - 2 * M, ph_h)
  g.fillStyle = '#fff'; font(700, 54); g.fillText(carName, M + 40, top + ph_h - 84, W - 2 * M - 80)
  g.fillStyle = 'rgb(255 255 255 / .78)'; font(500, 32); g.fillText(carSub, M + 40, top + ph_h - 38, W - 2 * M - 80)
  g.restore()
  g.lineWidth = 2; g.strokeStyle = line; rr(g, M, top, W - 2 * M, ph_h, 44); g.stroke()
  // three figures
  const sy = top + ph_h + 36, gap = 20, sw = (W - 2 * M - 2 * gap) / 3
  stats.slice(0, 3).forEach(([label, value, unit], i) => {
    const x = M + i * (sw + gap)
    g.globalAlpha = 0.86; g.fillStyle = surface; rr(g, x, sy, sw, 168, 32); g.fill(); g.globalAlpha = 1
    g.strokeStyle = line; rr(g, x, sy, sw, 168, 32); g.stroke()
    g.fillStyle = ink2; font(500, 26); g.fillText(label, x + 28, sy + 50, sw - 56)
    font(600, 24); const uw = unit ? g.measureText(unit).width + 10 : 0
    let fs = 58; font(800, fs)
    while (g.measureText(value).width > sw - 56 - uw && fs > 30) { fs -= 2; font(800, fs) }
    g.fillStyle = ink; g.fillText(value, x + 28, sy + 122)
    if (unit) { const vw = g.measureText(value).width; g.fillStyle = ink2; font(600, 24); g.fillText(unit, x + 38 + vw, sy + 122) }
  })
  // signature
  const fy = H - 62
  g.fillStyle = accent; rr(g, M, fy - 34, 44, 44, 12); g.fill()
  g.fillStyle = v('--on-accent', '#fff'); for (let i = 0; i < 3; i++) g.fillRect(M + 11, fy - 23 + i * 9, 22, 4)
  g.fillStyle = ink; font(700, 32); g.fillText(brand, M + 60, fy)
  g.fillStyle = ink2; font(500, 26); g.textAlign = 'right'; g.fillText(SITE, W - M, fy); g.textAlign = 'left'
  return new Promise((res) => c.toBlob(res, 'image/png'))
}

export function GarageSheet({ onClose }) {
  const { t, fmt, st, cars, car, entries, now, setToast } = useApp()
  const P = t.profile, p = st.profile || {}
  const [card, setCard] = useState(null)
  const [url, setUrl] = useState(null)
  const garage = p.garage?.trim() || (p.name?.trim() ? P.garageOf(p.name.trim().split(/\s+/).pop()) : t.appName)
  const data = useMemo(() => {
    const a = aggregate(entries, rangeMonths('12m', entries, now))
    const odo = currentOdo(car, entries)
    return [
      [P.odo, odo ? fmt.int(odo) : '–', 'km'],
      [P.cons, a.avgCons ? fmt.n1(a.avgCons) : '–', 'l/100'],
      [P.fills, fmt.int(entries.filter((e) => e.type === 'fuel').length), ''],
    ]
  }, [entries, car, now, st.lang])
  // Drawn ahead of the tap, so that sharing can start straight from it.
  useEffect(() => {
    let live = true
    garageCard({ garage, owner: p.name?.trim() || '', avatar: st.avatar, photo: st.photos[car.id], carName: `${car.make} ${car.name}`, carSub: String(car.year || ''), others: P.cars(cars.length), stats: data, brand: t.appName })
      .then((b) => { if (live) { setCard(b); setUrl(URL.createObjectURL(b)) } }).catch(() => {})
    return () => { live = false }
  }, [garage, p.name, st.avatar, st.photos[car.id], car.id, st.theme, st.mode, st.lang, data])
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])
  const send = (how) => deliver('garage.png', card, how).then((res) => res === 'failed' && setToast(t.exp.failed))
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet garage-sheet" role="dialog" aria-modal="true" aria-labelledby="gs-title">
        <header>
          <h2 id="gs-title">{P.cardTitle}</h2>
          <button className="icon-btn" aria-label={t.close} onClick={onClose} autoFocus><Icon name="close" /></button>
        </header>
        <div className="sheet-body">
          <div className="garage-card">{url ? <img src={url} alt={P.cardAlt(garage)} /> : <span className="sk" />}</div>
          <p className="sub">{P.cardNote}</p>
          <div className="loc-actions">
            {canShare() && <button className="btn btn-primary" disabled={!card} onClick={() => send('share')}><Icon name="share" size={20} />{P.send}</button>}
            <button className={`btn${canShare() ? '' : ' btn-primary'}`} disabled={!card} onClick={() => send('download')}><Icon name="download" size={20} />{P.savePic}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
