// Exchange rates and place search for the hosted app. Both use free public services without a key:
// Frankfurter (European Central Bank reference rates) and Photon (search over OpenStreetMap data).
import { HOSTED } from './cloud.js'

export const CAN_SEARCH = HOSTED
const rates = new Map()

// How many forints one unit of `cur` was worth on `date` (the last published rate on or before it).
export async function rateToHuf(cur, date) {
  if (cur === 'HUF') return 1
  const key = `${cur}:${date}`
  if (rates.has(key)) return rates.get(key)
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${date}?base=${cur}&symbols=HUF`)
    const r = (await res.json())?.rates?.HUF
    if (!r) return null
    rates.set(key, r)
    return r
  } catch { return null }
}

const km = (a, b) => {
  const R = 6371, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
function toPlace(f, near) {
  const p = f.properties || {}, [lng, lat] = f.geometry.coordinates
  const street = [p.street, p.housenumber].filter(Boolean).join(' ')
  const where = [street, p.city || p.town || p.village || p.locality, p.countrycode && p.countrycode !== 'HU' ? p.country : null].filter(Boolean).join(', ')
  const city = p.city || p.town || p.village || ''
  const name = p.name || street || city
  return { id: `${p.osm_type}${p.osm_id}`, lat: +lat.toFixed(5), lng: +lng.toFixed(5), name, label: name && city && !name.includes(city) ? `${name} ${city}` : name, where, fuel: p.osm_value === 'fuel', dist: near ? km(near, { lat, lng }) : null }
}

// Free-text search. With `fuelOnly`, only fuel stations are returned. `near` pulls close results to the top.
export async function searchPlaces(q, { fuelOnly, near } = {}) {
  const u = new URL('https://photon.komoot.io/api/')
  u.searchParams.set('q', q); u.searchParams.set('limit', '6')
  if (fuelOnly) u.searchParams.set('osm_tag', 'amenity:fuel')
  if (near) { u.searchParams.set('lat', near.lat); u.searchParams.set('lon', near.lng) }
  const res = await fetch(u)
  return ((await res.json()).features || []).map((f) => toPlace(f, near))
}

export async function fuelNear(at) {
  const res = await fetch(`https://photon.komoot.io/reverse?lat=${at.lat}&lon=${at.lng}&osm_tag=amenity:fuel&radius=15&limit=8`)
  return ((await res.json()).features || []).map((f) => toPlace(f, at)).sort((a, b) => a.dist - b.dist)
}
