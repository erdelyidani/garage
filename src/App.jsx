import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { GarageSheet } from './profile.jsx'
import { STR, makeFmt } from './i18n.js'
import { loadCars, mergeEntries, aggregate, reminders, monthKey, monthsBetween, newId } from './data.js'
import { writeCache } from './cloud.js'
import { Ctx, useApp, Icon, BrandMark, CarArt, CarPicker, EntryRow, StatusTag, remText, remTitle } from './ui.jsx'
import { Gauge, CountUp, Odometer, Dial } from './charts.jsx'
import { Stats, Log, Reminders, Settings } from './screens.jsx'
import { EntrySheet, EntryDetail } from './entries.jsx'
import * as store from './files.js'
import { ExportSheet } from './exportui.jsx'
import { OdoSheet } from './odo.jsx'
import { TripSheet } from './more.jsx'
import { TimelineSheet } from './views.jsx'
import { buzz } from './motion.js'
import { estimateLitres } from './fuelprices.js'
import { Attention, CarSheet, YearSheet, Welcome, useRange } from './extras.jsx'

const KEY = 'garage.v1'
const DEFAULTS = { theme: 'graphite', mode: 'system', lang: 'en', carId: 'c220', added: {}, photos: {}, locs: {}, tags: {}, odos: {}, recur: [], budget: {}, info: {}, profile: {}, avatar: null }
const ROUTES = { home: 'home', log: 'log', stats: 'stats', reminders: 'reminders', settings: 'prefs' }
const fromHash = () => Object.keys(ROUTES).find((k) => ROUTES[k] === location.hash.slice(1)) || 'home'

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return DEFAULTS }
}

const ORDER = ['home', 'log', 'stats', 'reminders', 'settings']

export default function App({ cloud }) {
  const api = cloud?.api
  const [st, setSt] = useState(() => (cloud ? { ...DEFAULTS, carId: null, ...cloud.settings, added: cloud.added, photos: {}, avatar: null, locs: {}, tags: {}, odos: {} } : load()))
  const [route, setRoute] = useState(fromHash)
  const [sheet, setSheet] = useState(() => {
    const q = new URLSearchParams(location.search).get('new')
    if (q) { try { history.replaceState(null, '', location.pathname + location.hash) } catch { /* keep the address */ } }
    return !!q
  })
  const [toast, setToast] = useState(null)
  const [atts, setAtts] = useState(cloud ? cloud.files : [])
  const [myCars, setMyCars] = useState(cloud ? cloud.cars : null)
  const [people, setPeople] = useState(cloud?.people || [])
  const [detailId, setDetailId] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [carOpen, setCarOpen] = useState(false)
  // Where a notice sends the person: a screen or the car sheet, and the things to mark there.
  const [focus, setFocus] = useState(null)
  const [yearOpen, setYearOpen] = useState(false)
  const [odoOpen, setOdoOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [tripOpen, setTripOpen] = useState(false)
  const [tlOpen, setTlOpen] = useState(false)
  const origin = useRef(null)
  const dir = useRef('none'), lastRoute = useRef(route)
  if (lastRoute.current !== route) { dir.current = ORDER.indexOf(route) > ORDER.indexOf(lastRoute.current) ? 'fwd' : 'back'; lastRoute.current = route }
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const now = useMemo(() => new Date(), [])
  const demoCars = useMemo(() => (cloud ? [] : loadCars(now)), [now])
  const cars = myCars || demoCars

  // Demo mode keeps everything in this browser. With an account, only the look is remembered here; the rest lives in the account.
  useEffect(() => {
    try {
      if (!cloud) localStorage.setItem(KEY, JSON.stringify(st))
      localStorage.setItem('garage.ui', JSON.stringify({ theme: st.theme, mode: st.mode, lang: st.lang }))
    } catch { /* storage unavailable: keep working in memory */ }
  }, [st])
  const guard = (p) => p?.then?.((r) => { if (r === 'queued') setToast(STR[st.lang].auth.queued) }).catch(() => setToast(STR[st.lang].auth.saveFailed))
  const [pending, setPending] = useState(() => api?.pending() || 0)
  useEffect(() => api?.onPending(setPending), [])
  const firstSync = useRef(true)
  useEffect(() => {
    if (!api) return
    if (firstSync.current) { firstSync.current = false; return }
    const id = setTimeout(() => guard(api.saveSettings({ theme: st.theme, mode: st.mode, lang: st.lang, carId: st.carId, budget: st.budget, recur: st.recur, info: st.info, estLitres: st.estLitres, profile: st.profile })), 900)
    return () => clearTimeout(id)
  }, [st.theme, st.mode, st.lang, st.carId, st.budget, st.recur, st.info, st.estLitres, st.profile])
  useEffect(() => {
    if (!api) return
    if (cloud.settings?.profile?.avatar) api.download(api.avatarPath).then((blob) => {
      const r = new FileReader()
      r.onload = () => setSt((s) => ({ ...s, avatar: r.result }))
      r.readAsDataURL(blob)
    }).catch(() => {})
    for (const c of cloud.cars) {
      if (!c.photoPath) continue
      api.download(c.photoPath).then((blob) => {
        const r = new FileReader()
        r.onload = () => setSt((s) => ({ ...s, photos: { ...s.photos, [c.id]: r.result } }))
        r.readAsDataURL(blob)
      }).catch(() => {})
    }
  }, [])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = (e) => setSysDark(e.matches)
    mq.addEventListener('change', on)
    const onHash = () => setRoute(fromHash())
    addEventListener('hashchange', onHash)
    return () => { mq.removeEventListener('change', on); removeEventListener('hashchange', onHash) }
  }, [])
  const mode = st.mode === 'system' ? (sysDark ? 'dark' : 'light') : st.mode
  useLayoutEffect(() => {
    const el = document.documentElement
    el.dataset.theme = st.theme; el.dataset.mode = mode; el.lang = st.lang
    const bg = getComputedStyle(el).getPropertyValue('--bg').trim()
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
  }, [st.theme, mode, st.lang])
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2600); return () => clearTimeout(id) }, [toast])

  const car = cars.find((c) => c.id === st.carId) || cars[0]
  // A location or tag set by hand overrides whatever the entry came with.
  const odos = st.odos || {}
  // An old fill-up logged with only its amount gets litres estimated from that month's typical price.
  const withEst = (e, c) => {
    if (st.estLitres === false || e.type !== 'fuel' || e.litres > 0) return e
    const litres = estimateLitres(e, c.fuelType)
    return litres ? { ...e, litres, litresEst: true, full: e.full ?? true } : e
  }
  const withTyp = (list, c) => { const v = parseFloat(String(st.info?.[c.id]?.typCons || '').replace(',', '.')); list.typ = v > 0 ? v : 0; return list }
  const entriesOf = (c) => mergeEntries(c, st.added[c.id]).map((e) => withEst(e.id in st.locs || e.id in st.tags || e.id in odos ? { ...e, loc: e.id in st.locs ? st.locs[e.id] : e.loc, tag: e.id in st.tags ? st.tags[e.id] : e.tag, odo: e.id in odos ? odos[e.id] : e.odo } : e, c))
  const entries = useMemo(() => (car ? withTyp(entriesOf(car), car) : []), [car, st.added, st.locs, st.tags, st.odos, st.estLitres, st.info])
  // With an account, a change to an entry is written to the entry itself.
  const patchEntry = (id, patch) => {
    const cur = Object.values(st.added).flat().find((e) => e.id === id)
    if (!cur) return
    const next = { ...cur, ...patch }
    setSt((s) => ({ ...s, added: Object.fromEntries(Object.entries(s.added).map(([k, v]) => [k, v.map((e) => (e.id === id ? next : e))])) }))
    guard(api.updateEntry(next))
  }
  // Corrected odometer readings, several at once. With an account they are written to the entries themselves.
  const setOdos = (map) => {
    if (!api) return setSt((s) => ({ ...s, odos: { ...(s.odos || {}), ...map } }))
    const next = Object.values(st.added).flat().filter((e) => e.id in map).map((e) => ({ ...e, odo: map[e.id] }))
    const byId = new Map(next.map((e) => [e.id, e]))
    setSt((s) => ({ ...s, added: Object.fromEntries(Object.entries(s.added).map(([k, v]) => [k, v.map((e) => byId.get(e.id) || e)])) }))
    next.forEach((e) => guard(api.updateEntry(e)))
  }
  const setTag = (id, tag) => (api ? patchEntry(id, { tag: tag || undefined }) : setSt((s) => ({ ...s, tags: { ...s.tags, [id]: tag } })))
  const addRecur = (r) => setSt((s) => ({ ...s, recur: [...(s.recur || []), r] }))
  const addEntries = (rows) => { setSt((s) => ({ ...s, added: { ...s.added, [car.id]: [...(s.added[car.id] || []), ...rows] } })); if (api) guard(api.insertEntries(car.id, rows)) }
  const replaceAll = (state, files) => {
    atts.forEach((a) => store.remove(a.id))
    files.forEach(store.put)
    setAtts(files)
    setSt({ ...DEFAULTS, ...state })
  }
  const setLoc = (id, loc) => (api ? patchEntry(id, { loc: loc || undefined }) : setSt((s) => ({ ...s, locs: { ...s.locs, [id]: loc } })))
  const t = STR[st.lang]
  const fmt = useMemo(() => makeFmt(st.lang), [st.lang])
  const set = (patch) => setSt((s) => ({ ...s, ...patch }))
  // Screen changes and theme changes run as view transitions where the browser supports them.
  const vt = (fn) => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(() => flushSync(fn)) : (fn(), null))
  const go = (r) => {
    if (r === route) return
    document.documentElement.style.setProperty('--vt-x', ORDER.indexOf(r) > ORDER.indexOf(route) ? '28px' : '-28px')
    vt(() => { setRoute(r); scrollTo(0, 0) })
    try { location.hash = ROUTES[r] } catch { /* hash not writable */ }
  }
  const show = (f) => {
    setFocus({ ...f, n: Date.now() })
    if (f.car) setCarOpen(f.car); else if (f.route) go(f.route)
  }
  useEffect(() => {
    if (!focus?.keys?.length) return
    let tries = 0, off = null
    // The same thing can be on the page and in an open sheet; the one in the sheet is the one in view.
    const find = () => focus.keys.map((k) => { const all = [...document.querySelectorAll(`[data-f="${CSS.escape(k)}"]`)]; return all.find((el) => el.closest('.scrim')) || all[0] }).filter(Boolean)
    // The target screen may still be drawing, so look a few times before giving up.
    const id = setInterval(() => {
      const els = find()
      if (!els.length && ++tries < 15) return
      clearInterval(id)
      if (!els.length) return
      els[0].scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      els.forEach((el) => el.setAttribute('data-flash', ''))
      off = setTimeout(() => els.forEach((el) => el.removeAttribute('data-flash')), 3600)
    }, 140)
    return () => { clearInterval(id); clearTimeout(off); find().forEach((el) => el.removeAttribute('data-flash')) }
  }, [focus])
  // Theme and brightness changes spread out as a circle from where the person tapped.
  const swap = (e, patch) => {
    const el = document.documentElement
    el.style.setProperty('--vx', `${e?.clientX ?? innerWidth / 2}px`)
    el.style.setProperty('--vy', `${e?.clientY ?? innerHeight / 2}px`)
    el.classList.add('vt-theme')
    const tr = vt(() => set(patch))
    if (tr) tr.finished.finally(() => el.classList.remove('vt-theme')); else el.classList.remove('vt-theme')
  }
  useEffect(() => { if (!cloud) store.listAll().then((all) => setAtts(all || [])) }, [])
  const addFiles = (entryId, recs) => {
    const linked = recs.map((r) => ({ ...r, entryId }))
    if (api) linked.forEach((r) => { r.path = `${api.user.id}/${r.id}`; guard(api.uploadFile(r, car.id)) })
    else linked.forEach(store.put)
    setAtts((a) => [...a, ...linked])
  }
  const dropFiles = (list) => { if (!list.length) return; if (api) guard(api.deleteFiles(list)); else list.forEach((a) => store.remove(a.id)) }
  const removeFile = (id) => { dropFiles(atts.filter((x) => x.id === id)); setAtts((a) => a.filter((x) => x.id !== id)) }
  const addEntry = (e, files) => {
    buzz()
    setSt((s) => ({ ...s, added: { ...s.added, [car.id]: [...(s.added[car.id] || []), e] } }))
    if (api) guard(api.insertEntries(car.id, [e]))
    if (files?.length) addFiles(e.id, files)
  }
  // Every field of an existing entry can be rewritten. Sample entries are not editable.
  const editEntry = (e) => {
    buzz()
    const { id, ...patch } = e
    if (api) return patchEntry(id, patch)
    setSt((s) => ({ ...s, locs: Object.fromEntries(Object.entries(s.locs).filter(([k]) => k !== id)), tags: Object.fromEntries(Object.entries(s.tags).filter(([k]) => k !== id)), odos: Object.fromEntries(Object.entries(s.odos || {}).filter(([k]) => k !== id)),
      added: Object.fromEntries(Object.entries(s.added).map(([k, v]) => [k, v.map((x) => (x.id === id ? { ...x, ...patch } : x))])) }))
  }
  const removeEntry = (id) => {
    buzz(20)
    dropFiles(atts.filter((a) => a.entryId === id))
    if (api) guard(api.deleteEntry(id))
    setAtts((a) => a.filter((x) => x.entryId !== id))
    setSt((s) => ({ ...s, added: Object.fromEntries(Object.entries(s.added).map(([k, v]) => [k, v.filter((e) => e.id !== id)])) }))
  }
  const resetMine = () => {
    const ids = new Set(Object.values(st.added).flat().map((e) => e.id))
    atts.filter((a) => ids.has(a.entryId)).forEach((a) => store.remove(a.id))
    setAtts((a) => a.filter((x) => !ids.has(x.entryId)))
    set({ added: {}, locs: {}, tags: {} })
  }
  // The profile picture: kept in this browser in demo mode, in the account's own storage folder otherwise.
  const setAvatar = (dataUrl) => {
    setSt((s) => ({ ...s, avatar: dataUrl, profile: { ...s.profile, avatar: dataUrl ? Date.now() : null } }))
    if (api) guard(api.setAvatar(dataUrl))
  }
  const [garageOpen, setGarageOpen] = useState(false)
  const setPhoto = (dataUrl) => { set({ photos: { ...st.photos, [car.id]: dataUrl } }); if (api) guard(api.setCarPhoto(car.id, dataUrl)) }
  const addCar = async (fields) => {
    const c = { ...fields, id: newId(), entries: [] }
    setMyCars((list) => [...list, c]); set({ carId: c.id })
    guard(api.addCar(c))
    return true
  }
  // Restoring a backup into an account adds its entries and files to the selected car; nothing is replaced.
  const importBackup = (state, files) => {
    const have = new Set(Object.values(st.added).flat().map((e) => e.id))
    const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v)
    const map = new Map()
    const rows = Object.values(state.added || {}).flat().filter((e) => !have.has(e.id)).map((e) => {
      const id = isUuid(e.id) ? e.id : newId()
      map.set(e.id, id)
      return { ...e, id, loc: e.loc || state.locs?.[e.id] || undefined, tag: e.tag || state.tags?.[e.id] || undefined }
    })
    if (rows.length) addEntries(rows)
    const byEntry = {}
    for (const f of files) { if (map.has(f.entryId)) (byEntry[map.get(f.entryId)] ||= []).push({ ...f, id: newId() }) }
    Object.entries(byEntry).forEach(([id, list]) => addFiles(id, list))
    return rows.length
  }
  const deleteAccount = async () => {
    const paths = [...atts.map((a) => a.path).filter(Boolean), ...cars.map((c) => c.photoPath).filter(Boolean), ...Object.keys(st.photos).map((id) => `${api.user.id}/car-${id}`), api.avatarPath]
    try { await api.deleteAccount([...new Set(paths)]); return true } catch { return false }
  }
  const cacheTimer = useRef(null)
  useEffect(() => {
    if (!api) return
    clearTimeout(cacheTimer.current)
    cacheTimer.current = setTimeout(() => writeCache(api.user.id, {
      cars: myCars, added: st.added, files: atts.map(({ blob, ...m }) => m),
      settings: { theme: st.theme, mode: st.mode, lang: st.lang, carId: st.carId, budget: st.budget, recur: st.recur, info: st.info, estLitres: st.estLitres },
    }), 600)
  }, [myCars, st, atts])
  // Sharing changes are made online and the list of people is read again afterwards.
  const repeople = () => api.people().then(setPeople, () => {})
  const shareApi = api && {
    share: (id, email) => api.shareCar(id, email).then(repeople),
    unshare: (id, userId) => api.unshareCar(id, userId).then(repeople),
    leave: (id) => api.unshareCar(id, api.user.id).then(() => { setMyCars((list) => list.filter((c) => c.id !== id)); set({ carId: null }); setCarOpen(false) }),
    bookLinks: api.bookLinks, addBookLink: api.addBookLink, dropBookLink: api.dropBookLink,
  }
  // Coming back to the app picks up what the other people on a shared car have added meanwhile.
  const lastSync = useRef(Date.now())
  useEffect(() => {
    if (!api) return
    const onShow = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || api.pending() || Date.now() - lastSync.current < 60000) return
      lastSync.current = Date.now()
      api.loadAll().then((d) => {
        if (api.pending()) return
        setMyCars(d.cars); setPeople(d.people); setAtts(d.files)
        setSt((s) => ({ ...s, added: d.added }))
      }).catch(() => {})
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])
  const updateCar = (fields) => { setMyCars((list) => list.map((c) => (c.id === car.id ? { ...c, ...fields } : c))); guard(api.updateCar(car.id, { ...car, ...fields })) }
  const deleteCar = () => {
    const id = car.id
    guard(api.deleteCar(id, atts.filter((a) => a.carId === id || (st.added[id] || []).some((e) => e.id === a.entryId))))
    setMyCars((list) => list.filter((c) => c.id !== id))
    setSt((s) => { const { [id]: _gone, ...added } = s.added; return { ...s, added, carId: null } })
  }
  const fileCount = useMemo(() => { const m = {}; for (const a of atts) m[a.entryId] = (m[a.entryId] || 0) + 1; return m }, [atts])
  const detail = detailId && entries.find((e) => e.id === detailId)

  const ctx = { st, set, swap, t, fmt, now, cars, car, entries, mode, go, route, setToast, atts, fileCount, addFiles, removeFile, addEntry, removeEntry, resetMine, setLoc, openEntry: (e, from) => { origin.current = from || null; setDetailId(e.id) }, openTimeline: () => setTlOpen(true), openNew: () => setSheet(true), openExport: () => setExporting(true), entriesOf, setTag, addRecur, addEntries, replaceAll, openCar: (tab) => setCarOpen(typeof tab === 'string' ? tab : true), show, focus, setAvatar, openGarage: () => setGarageOpen(true), openYear: () => setYearOpen(true), openTrip: () => setTripOpen(true), openOdo: () => setOdoOpen(true), setOdos, people: people.filter((p) => p.carId === car?.id), shareApi, editEntry, openEdit: (e) => { setDetailId(null); setEditing(e) }, signedIn: !!api, email: api?.user?.email, pending, importBackup, deleteAccount, changePassword: (p) => api.changePassword(p), signOut: () => api?.signOut(), setPhoto, addCar, updateCar, deleteCar }
  const Screen = { home: Home, log: Log, stats: Stats, reminders: Reminders, settings: Settings }[route]
  const navItems = ['home', 'log', 'stats', 'reminders', 'settings']

  if (!car) return <Ctx.Provider value={ctx}><Welcome /><div className="toast-wrap" aria-live="polite">{toast && <div className="toast">{toast}</div>}</div></Ctx.Provider>

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <aside className="side">
          <div className="brand"><BrandMark /><span className="side-text brand-name">{st.profile?.garage?.trim() || t.appName}</span></div>
          <CarPicker />
          <nav aria-label="Main" style={{ '--i': navItems.indexOf(route) }}>
            <span className="lens" aria-hidden="true" />
            {navItems.map((r) => (
              <button key={r} className={`side-link${route === r ? ' on' : ''}`} aria-current={route === r ? 'page' : undefined} onClick={() => go(r)}>
                <Icon name={r} size={22} /><span>{t.nav[r]}</span>
              </button>
            ))}
          </nav>
          <button className="btn btn-primary side-add" onClick={() => setSheet(true)}><Icon name="plus" size={22} /><span>{t.addFillUp}</span></button>
          {!api && <p className="demo-badge">{t.demoBadge}</p>}
        </aside>
        <main className={`main main-${route}`}><div key={route} className={`route route-${dir.current}`}><Screen /></div></main>
        <nav className="tabs" aria-label="Main" style={{ '--i': navItems.indexOf(route) }}>
          <span className="lens" aria-hidden="true" />
          {navItems.map((r) => (
            <button key={r} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined} onClick={() => go(r)}>
              <Icon name={r} /><span>{t.nav[r]}</span>
            </button>
          ))}
        </nav>
        {!sheet && !detail && !exporting && !carOpen && !yearOpen && !garageOpen && !odoOpen && !editing && !tripOpen && !tlOpen && <button className="fab" aria-label={t.addFillUp} onClick={() => setSheet(true)}><Icon name="plus" size={28} /></button>}
        {sheet && <EntrySheet onClose={() => setSheet(false)} />}
        {editing && <EntrySheet initial={editing} onClose={() => setEditing(null)} />}
        {carOpen && <CarSheet key={String(carOpen)} tab={carOpen === true ? 'car' : carOpen} onClose={() => setCarOpen(false)} />}
        {yearOpen && <YearSheet onClose={() => setYearOpen(false)} />}
        {garageOpen && <GarageSheet onClose={() => setGarageOpen(false)} />}
        {odoOpen && <OdoSheet onClose={() => setOdoOpen(false)} />}
        {tripOpen && <TripSheet onClose={() => setTripOpen(false)} />}
        {tlOpen && <TimelineSheet onClose={() => setTlOpen(false)} />}
        {exporting && <ExportSheet onClose={() => setExporting(false)} />}
        {detail && <EntryDetail key={detail.id} entry={detail} from={origin.current} onClose={() => setDetailId(null)} />}
        {pending > 0 && <div className="pending" role="status"><Icon name="clock" size={16} />{t.auth.waiting(pending)}</div>}
        <div className="toast-wrap" aria-live="polite">{toast && <div className="toast" key={toast}><svg className="toast-check" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6.5" /></svg>{toast}</div>}</div>
      </div>
    </Ctx.Provider>
  )
}

function Home() {
  const { openOdo } = useApp()
  const { t, fmt, car, entries, now, st, setPhoto, go, openCar, openYear, openTrip, openTimeline, show } = useApp()
  const toRem = (r) => show({ route: 'reminders', rem: r.id, keys: [`rem-${r.id}`] })
  const fileRef = useRef(null)
  const range = useRange()
  const photo = st.photos[car.id]
  const data = useMemo(() => {
    const last12 = monthsBetween(new Date(now.getFullYear(), now.getMonth() - 11, 1), now)
    const prev12 = monthsBetween(new Date(now.getFullYear(), now.getMonth() - 23, 1), new Date(now.getFullYear(), now.getMonth() - 12, 1))
    const a = aggregate(entries, last12), b = aggregate(entries, prev12)
    const cur = a.rows[a.rows.length - 1]
    return {
      avg: a.avgCons, delta: a.avgCons != null && b.avgCons != null ? a.avgCons - b.avgCons : null,
      best: a.best, worst: a.worst,
      dial: a.avgCons != null ? [Math.floor(a.avgCons - 2), Math.floor(a.avgCons - 2) + 5] : [3, 8],
      last6: a.rows.slice(-6).map((r) => r.fuel + r.maint + r.fixed + r.other),
      max6: Math.max(1, ...a.rows.slice(-6).map((r) => r.fuel + r.maint + r.fixed + r.other)),
      monthSpend: cur.fuel + cur.maint + cur.fixed + cur.other, monthKm: cur.dist,
      rem: reminders(car, entries, now, st.info?.[car.id]?.docs, { plan: st.info?.[car.id]?.plan, tyres: st.info?.[car.id]?.tyres, gearbox: st.info?.[car.id]?.gearbox }),
      recent: [...entries].reverse().slice(0, 6),
    }
  }, [entries, car, now, st.info])
  const next = data.rem.list[0]

  const onPhoto = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      setPhoto(c.toDataURL('image/jpeg', 0.82))
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(f)
    e.target.value = ''
  }

  return (
    <div className="home">
      <div className="home-lead">
      <section className={`hero${photo ? ' has-photo' : ''}`}>
        {photo ? <img src={photo} alt="" /> : <CarArt />}
        <div className="hero-top">
          <CarPicker compact />
          <button className="chip-btn" onClick={() => fileRef.current.click()}><Icon name="camera" size={18} />{photo ? t.home.changePhoto : t.home.addPhoto}</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPhoto} />
        </div>
        <div className="hero-id">
          <h1>{car.make} {car.name}</h1>
          <p>{car.year && <span>{car.year}</span>}{car.plate && <span className="plate">{car.plate}</span>}</p>
          <div className="hero-actions">
            <button className="btn btn-small" onClick={openCar}><Icon name="settings" size={18} />{t.more.carDetails}</button>
            <button className="btn btn-small" onClick={openYear}><Icon name="stats" size={18} />{t.more.yearReview}</button>
            <button className="btn btn-small" onClick={openTrip}><Icon name="pin" size={18} />{t.trip.open}</button>
            <button className="btn btn-small" onClick={openTimeline}><Icon name="clock" size={18} />{t.tl.open}</button>
          </div>
        </div>
      </section>

      <section className="nowbar">
        <div className="now-odo">
          <span className="label">{t.home.odometer}</span>
          <div className="odo">
            <Odometer value={data.rem.odo} label={`${t.home.odometer}: ${fmt.int(data.rem.odo)} km`} />
            <span className="odo-unit">km</span>
            <button className="icon-btn odo-edit" aria-label={t.odo.edit} title={t.odo.edit} onClick={openOdo}><Icon name="edit" size={18} /></button>
          </div>
        </div>
        <ul className="now-facts">
          <li><Icon name="arrow" size={16} /><span>{t.home.thisMonthKm(fmt.int(data.monthKm))}</span></li>
          {range != null && <li title={t.more.range(fmt.int(range))}><Icon name="fuel" size={16} /><span>{t.more.rangeShort(fmt.int(range))}</span></li>}
          {next && <li className={`now-${next.status}`}><button className="fact-btn" onClick={() => toRem(next)}><Icon name="clock" size={16} /><span><b>{remTitle(next, t)}</b> {remText(next, t, fmt)}</span><Icon name="chevron" size={14} /></button></li>}
        </ul>
      </section>
      </div>

      <Attention />

      <section className="dash">
        <div className="dial-card">
          <h2 className="dial-title">{t.home.avgCons}</h2>
          <Dial value={data.avg} lo={data.dial[0]} hi={data.dial[1]} best={data.best} worst={data.worst}>
            <p className="fig-hero"><CountUp value={data.avg} format={fmt.n1} ms={1400} /></p>
            <span className="dial-unit">l/100 km</span>
          </Dial>
          <p className="sub dial-sub">{data.delta != null ? t.home.vsPrev(fmt.signed1(data.delta)) : t.home.last12}</p>
        </div>
        <button className="tile" onClick={() => go('stats')}>
          <span className="label">{t.home.spendMonth}</span>
          <span className="fig-num"><CountUp value={data.monthSpend} format={fmt.money} /></span>
          <span className="mini-bars" aria-hidden="true">
            {data.last6.map((v, i) => <i key={i} style={{ '--h': `${Math.max(6, (v / data.max6) * 100)}%`, '--d': `${i * 60}ms` }} className={i === data.last6.length - 1 ? 'now' : ''} />)}
          </span>
          <span className="tile-go"><Icon name="arrow" size={18} /></span>
        </button>
        <button className="tile" onClick={() => (next ? toRem(next) : go('reminders'))}>
          <span className="label">{t.home.nextDue}</span>
          <span className="fig-num">{next ? remTitle(next, t) : '–'}</span>
          <span className="sub">{next && remText(next, t, fmt)}</span>
          <span className="tile-go"><Icon name="arrow" size={18} /></span>
        </button>
      </section>

      <section className="panel due">
        <h2>{t.home.dueSoon}</h2>
        <ul className="due-list">
          {data.rem.list.slice(0, 3).map((r) => (
            <li key={r.id} className="tap" role="button" tabIndex={0} onClick={() => toRem(r)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toRem(r))}>
              <Gauge frac={r.frac} status={r.status} size={46} />
              <span className="row-main">
                <span className="row-title">{remTitle(r, t)}</span>
                <span className="row-sub">{remText(r, t, fmt)}</span>
              </span>
              <StatusTag status={r.status} />
            </li>
          ))}
        </ul>
      </section>

      <section className="panel recent">
        <header><h2>{t.home.recent}</h2><button className="link" onClick={() => go('log')}>{t.home.seeAll}</button></header>
        <ul className="rows">{data.recent.map((e) => <EntryRow key={e.id} e={e} />)}</ul>
      </section>
      {!photo && <p className="foot-note">{t.home.photoHint}</p>}
    </div>
  )
}
