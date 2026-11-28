// Map and location editing.
// The map asks for OpenStreetMap street tiles. Where they cannot load (for example inside the
// review preview), a built-in layer of country outlines and city names stays visible instead.
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { feature } from 'topojson-client'
import world from 'world-atlas/countries-50m.json'
import { useApp, Icon } from './ui.jsx'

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
  const el = useRef(null), map = useRef(null), layer = useRef(null), tiles = useRef(false)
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
    const tl = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    tl.once('tileload', () => { tiles.current = true; el.current?.classList.add('has-tiles'); if (!onPick) fit() })
    for (const [name, lat, lng] of CITIES) {
      L.marker([lat, lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'geo-label', html: `<span>${name}</span>`, iconSize: [0, 0] }) }).addTo(m)
    }
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => { ro.disconnect(); m.remove() }
  }, [])
  useEffect(() => {
    if (!onPick) return
    const m = map.current
    const h = (e) => onPick({ lat: +e.latlng.lat.toFixed(5), lng: +e.latlng.lng.toFixed(5) })
    m.on('click', h)
    return () => m.off('click', h)
  }, [onPick])
  const sig = points.map((p) => `${p.key}:${Math.round(p.total)}`).join('|')
  useEffect(() => {
    const g = layer.current
    g.clearLayers()
    const top = Math.max(1, ...points.map((p) => p.total))
    for (const p of points) {
      const c = L.circleMarker([p.lat, p.lng], { radius: 8 + 20 * Math.sqrt(p.total / top), className: 'geo-bubble' }).addTo(g)
      if (popup) c.bindPopup(popup(p, esc), { closeButton: false, offset: [0, -4] })
    }
    if (pin) L.marker([pin.lat, pin.lng], { interactive: false, icon: L.divIcon({ className: 'geo-pin', html: '<i></i>', iconSize: [28, 28], iconAnchor: [14, 28] }) }).addTo(g)
    if (!onPick || !pin || points.length) fit()
  }, [sig, pin?.lat, pin?.lng])
  return <div className="map" ref={el} style={{ height }} />
}

const coords = (l) => `${l.lat.toFixed(4)}, ${l.lng.toFixed(4)}`

// Shows an entry's location and lets the person set it: from a map tap or the device's position.
export function LocEditor({ loc, onChange }) {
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
