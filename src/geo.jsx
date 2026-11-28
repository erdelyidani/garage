// Map and location editing.
// The map draws a minimal street map in the colours of the active design (see mapstyle.js).
// Where that cannot load (for example inside the review preview), a built-in layer of country
// outlines and city names stays visible instead.
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@maplibre/maplibre-gl-leaflet'
import { themedStyle } from './mapstyle.js'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-50m.json'
import { useApp, Icon } from './ui.jsx'
import { CAN_SEARCH, searchPlaces, fuelNear } from './places.js'

const CITIES = [
  ['Budapest', 47.4979, 19.0402], ['Győr', 47.6875, 17.6504], ['Pécs', 46.0727, 18.2323], ['Szeged', 46.253, 20.1414],
  ['Debrecen', 47.5316, 21.6273], ['Miskolc', 48.1035, 20.7784], ['Székesfehérvár', 47.186, 18.4221], ['Siófok', 46.9041, 18.058],
  ['Wien', 48.2082, 16.3738], ['Bratislava', 48.1486, 17.1077], ['Zagreb', 45.815, 15.9819],
]
let outlines
function getOutlines() {
  if (!outlines) {
    const all = feature(world, world.objects.countries).features
    outlines = { type: 'FeatureCollection', features: all.filter((f) => {
      const b = L.geoJSON(f).getBounds()
      return b.isValid() && b.getEast() > -12 && b.getWest() < 45 && b.getNorth() > 33 && b.getSouth() < 63
    }) }
  }
  return outlines
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export function MapView({ points = [], pin, onPick, height = 280, popup }) {
  const el = useRef(null), map = useRef(null), layer = useRef(null), tiles = useRef(false), gl = useRef(null)
  const app = useApp()
  const look = app ? `${app.st.theme}/${app.mode}` : 'fixed'
  const fit = () => {
    const m = map.current
    const pts = [...points.map((p) => [p.lat, p.lng]), ...(pin ? [[pin.lat, pin.lng]] : [])]
    const max = tiles.current ? 14 : 9
    if (!pts.length) m.setView([47.16, 19.5], 6.5)
    else if (pts.length === 1) m.setView(pts[0], tiles.current ? 14 : 8.5)
    else m.fitBounds(L.latLngBounds(pts).pad(0.35), { maxZoom: max })
  }
  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false, zoomSnap: 0.5, attributionControl: true }).setView([47.16, 19.5], 6.5)
    m.attributionControl.setPrefix(false)
    m.createPane('outline').style.zIndex = 150
    L.geoJSON(getOutlines(), { pane: 'outline', className: 'geo-land', interactive: false }).addTo(m)
    let dead = false
    themedStyle(el.current).then((style) => {
      if (dead) return
      try {
        gl.current = L.maplibreGL({ style, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a>, data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m)
      } catch {
        // No WebGL on this device: fall back to the standard OpenStreetMap picture tiles.
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
      }
      tiles.current = true; el.current?.classList.add('has-tiles')
      if (!onPick || !pin) fit()
    }).catch(() => { /* offline or blocked: the outline layer stays */ })
    for (const [name, lat, lng] of CITIES) {
      L.marker([lat, lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'geo-label', html: `<span>${name}</span>`, iconSize: [0, 0] }) }).addTo(m)
    }
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => { dead = true; ro.disconnect(); m.remove() }
  }, [])
  // The design or brightness changed: redraw the street map in the new colours.
  useEffect(() => {
    const g = gl.current?.getMaplibreMap?.()
    if (!g) return
    const id = setTimeout(() => themedStyle(el.current).then((style) => g.setStyle(style)).catch(() => {}), 60)
    return () => clearTimeout(id)
  }, [look])
  useEffect(() => {
    if (!onPick) return
    const m = map.current
    const h = (e) => onPick({ lat: +e.latlng.lat.toFixed(5), lng: +e.latlng.lng.toFixed(5) })
    m.on('click', h)
    return () => m.off('click', h)
  }, [onPick])
  const sig = points.map((p) => `${p.key}:${Math.round(p.total)}`).join('|')
  useEffect(() => {
    const g = layer.current, m = map.current
    const draw = () => {
      g.clearLayers()
      // Places closer than a thumb's width on screen are shown as one bubble.
      const groups = []
      for (const p of [...points].sort((x, y) => y.total - x.total)) {
        const at = m.latLngToLayerPoint([p.lat, p.lng])
        const hit = groups.find((c) => c.at.distanceTo(at) < 46)
        if (hit) { hit.items.push(p); hit.total += p.total } else groups.push({ at, items: [p], total: p.total, lat: p.lat, lng: p.lng })
      }
      const top = Math.max(1, ...groups.map((c) => c.total))
      for (const c of groups) {
        const r = 8 + 20 * Math.sqrt(c.total / top)
        if (c.items.length === 1) {
          const mk = L.circleMarker([c.lat, c.lng], { radius: r, className: 'geo-bubble' }).addTo(g)
          if (popup) mk.bindPopup(popup(c.items[0], esc), { closeButton: false, offset: [0, -4] })
        } else {
          const d = Math.round(Math.max(34, r * 2))
          const label = app ? app.fmt.compact(c.total) : c.items.length
          L.marker([c.lat, c.lng], { icon: L.divIcon({ className: 'geo-cluster', html: `<b>${esc(String(label))}</b><small>${c.items.length}</small>`, iconSize: [d, d] }) })
            .on('click', () => m.fitBounds(L.latLngBounds(c.items.map((p) => [p.lat, p.lng])).pad(0.4), { maxZoom: 16 })).addTo(g)
        }
      }
      if (pin) L.marker([pin.lat, pin.lng], { interactive: false, icon: L.divIcon({ className: 'geo-pin', html: '<i></i>', iconSize: [28, 28], iconAnchor: [14, 28] }) }).addTo(g)
    }
    if (!onPick || !pin || points.length) fit()
    draw()
    m.on('zoomend', draw)
    return () => m.off('zoomend', draw)
  }, [sig, pin?.lat, pin?.lng, look])
  return <div className="map" ref={el} style={{ height }} />
}

const coords = (l) => `${l.lat.toFixed(4)}, ${l.lng.toFixed(4)}`

function PlaceSearch({ fuel, near, pin, onPick }) {
  const { t, fmt, setToast } = useApp()
  const L_ = t.loc
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)   // null = nothing asked yet
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  const run = async (fn) => {
    const mine = ++seq.current
    setBusy(true)
    try { const r = await fn(); if (mine === seq.current) setRes(r) }
    catch { if (mine === seq.current) { setRes(null); setToast(L_.searchFailed) } }
    if (mine === seq.current) setBusy(false)
  }
  useEffect(() => {
    if (q.trim().length < 3) { seq.current++; setRes(null); setBusy(false); return }
    const id = setTimeout(() => run(() => searchPlaces(q.trim(), { fuelOnly: fuel, near: pin || near })), 380)
    return () => clearTimeout(id)
  }, [q, fuel])
  const nearMe = () => {
    if (!navigator.geolocation) return setToast(L_.noGeo)
    navigator.geolocation.getCurrentPosition((p) => run(() => fuelNear({ lat: p.coords.latitude, lng: p.coords.longitude })), () => setToast(L_.noGeo), { timeout: 8000 })
  }
  return (
    <div className="place-search">
      <label className="input"><Icon name="search" size={18} /><span className="sr">{L_.search}</span>
        <input type="search" value={q} placeholder={fuel ? L_.searchFuel : L_.searchAny} autoComplete="off" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} /></label>
      {fuel && (
        <div className="loc-actions">
          <button type="button" className="chip" onClick={nearMe}><Icon name="target" size={16} />{L_.nearby}</button>
          {pin && <button type="button" className="chip" onClick={() => run(() => fuelNear(pin))}><Icon name="pin" size={16} />{L_.nearPin}</button>}
        </div>
      )}
      {busy && <p className="sub">{L_.searching}</p>}
      {res && !busy && !res.length && <p className="sub">{L_.noResults}</p>}
      {res && res.length > 0 && (
        <ul className="place-results">
          {res.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onPick(p); setRes(null); setQ('') }}>
                <span className="row-ico" style={{ '--k': p.fuel ? 'var(--c-fuel)' : 'var(--ink-3)' }}><Icon name={p.fuel ? 'fuel' : 'pin'} size={16} /></span>
                <span className="row-main"><span className="row-title">{p.name}</span><span className="row-sub">{p.where}</span></span>
                {p.dist != null && <span className="row-sub">{L_.away(p.dist < 10 ? fmt.n1(p.dist) : fmt.int(p.dist))}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Shows an entry's location and lets the person set it: from a map tap or the device's position.
export function LocEditor({ loc, onChange, fuel, near, onPlace }) {
  const { t, setToast } = useApp()
  const [open, setOpen] = useState(false)
  const here = () => {
    if (!navigator.geolocation) return setToast(t.loc.noGeo)
    navigator.geolocation.getCurrentPosition(
      (p) => onChange({ lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), src: 'here' }),
      () => { setToast(t.loc.noGeo); setOpen(true) },
      { timeout: 8000 },
    )
  }
  return (
    <section className="sheet-loc">
      <h3>{t.loc.title}</h3>
      {loc ? (
        <p className="loc-line"><Icon name="pin" size={18} /><span><b>{coords(loc)}</b><small>{t.loc.src[loc.src] || t.loc.src.manual}</small></span></p>
      ) : <p className="sub">{t.loc.none}</p>}
      {CAN_SEARCH && <PlaceSearch fuel={fuel} near={near} pin={loc} onPick={(p) => { onChange({ lat: p.lat, lng: p.lng, src: 'search' }); onPlace?.(p) }} />}
      {(open || loc) && <MapView pin={loc} onPick={open ? (p) => onChange({ ...p, src: 'manual' }) : undefined} height={open ? 240 : 150} />}
      {open && <p className="sub">{t.loc.hint}</p>}
      <div className="loc-actions">
        <button type="button" className="btn btn-small" onClick={() => setOpen((o) => !o)}><Icon name={open ? 'check' : 'pin'} size={18} />{open ? t.loc.done : t.loc.pick}</button>
        <button type="button" className="btn btn-small" onClick={here}><Icon name="target" size={18} />{t.loc.here}</button>
        {loc && <button type="button" className="btn btn-small btn-quiet" onClick={() => { onChange(null); setOpen(false) }}>{t.loc.remove}</button>}
      </div>
    </section>
  )
}

// Shows the street map in every design side by side. Opened with ?maptest, no sign-in needed.
export function MapTest() {
  const pts = [{ key: 'a', lat: 47.4621, lng: 18.953, total: 3, name: 'A' }, { key: 'b', lat: 47.4925, lng: 19.106, total: 2, name: 'B' }, { key: 'c', lat: 47.378, lng: 18.913, total: 1, name: 'C' }]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, padding: 8 }}>
      {['light', 'dark'].flatMap((mode) => ['graphite', 'electric', 'forest', 'retro'].map((theme) => (
        <div key={theme + mode} data-theme={theme} data-mode={mode} style={{ background: 'var(--surface)', color: 'var(--ink)', padding: 8, borderRadius: 16 }}>
          <b style={{ display: 'block', padding: '2px 4px 8px' }}>{theme} {mode}</b>
          <MapView points={pts} height={330} />
        </div>
      )))}
    </div>
  )
}
