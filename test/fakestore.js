// A small stand-in for firebase/firestore/lite, kept in localStorage. For tests only; it does not check access rules.
export class Bytes { constructor(u) { this.u = u } static fromUint8Array(u) { return new Bytes(new Uint8Array(u)) } toUint8Array() { return this.u } }
const K = 'fakestore'
let mem = new Map(JSON.parse(localStorage.getItem(K) || '[]').map(([k, v]) => [k, revive(v)]))
function revive(v) { return v && v.data && v.data.b64 != null ? { ...v, data: new Bytes(Uint8Array.from(atob(v.data.b64), (c) => c.charCodeAt(0))) } : v }
const save = () => localStorage.setItem(K, JSON.stringify([...mem], (k, v) => (v instanceof Bytes ? { b64: btoa(Array.from(v.u, (c) => String.fromCharCode(c)).join('')) } : v)))
const DEL = Symbol('del'), check = (v, d = 0) => {
  if (v === undefined) throw new Error('undefined value')
  if (v instanceof Bytes) { if (v.u.length > 1048487) throw new Error('document too large'); return }
  if (Array.isArray(v)) v.forEach((x) => { if (Array.isArray(x)) throw new Error('nested array'); check(x, d + 1) })
  else if (v && typeof v === 'object' && !v.op) Object.values(v).forEach((x) => check(x, d + 1))
}
const up = () => { if (window.__down) throw Object.assign(new Error('unavailable'), { code: 'unavailable' }) }
export const getFirestore = () => ({})
const join = (a, p) => [...(a.path ? [a.path] : []), ...p].join('/')
export const doc = (a, ...p) => { const path = join(a, p); if (path.split('/').length % 2) throw new Error(`bad document path ${path}`); return { path, id: path.split('/').pop() } }
export const collection = (a, ...p) => { const path = join(a, p); if (path.split('/').length % 2 === 0) throw new Error(`bad collection path ${path}`); return { path, filters: [] } }
export const where = (f, op, v) => ({ f, op, v })
export const query = (c, ...w) => ({ ...c, filters: [...c.filters, ...w] })
const snap = (path) => ({ id: path.split('/').pop(), ref: { path, id: path.split('/').pop() }, exists: () => mem.has(path), data: () => mem.get(path) })
export const getDoc = async (r) => { up(); return snap(r.path) }
export const getDocs = async (q) => { up(); const n = q.path.split('/').length + 1; return { docs: [...mem.keys()].filter((k) => k.startsWith(`${q.path}/`) && k.split('/').length === n).filter((k) => q.filters.every((w) => (w.op === '==' ? mem.get(k)[w.f] === w.v : (mem.get(k)[w.f] || []).includes(w.v)))).map(snap) } }
const put = (r, d, o) => { check(d); mem.set(r.path, o?.merge ? { ...mem.get(r.path), ...d } : d) }
export const setDoc = async (r, d, o) => { up(); put(r, d, o); save() }
export const arrayUnion = (v) => ({ op: 'u', v }), arrayRemove = (v) => ({ op: 'r', v }), deleteField = () => DEL
export const updateDoc = async (r, d) => {
  up(); if (!mem.has(r.path)) throw Object.assign(new Error('not-found'), { code: 'not-found' })
  const cur = structuredClone({ ...mem.get(r.path) })
  for (const [k, v] of Object.entries(d)) {
    const ks = k.split('.'), last = ks.pop(); let o = cur; for (const x of ks) o = o[x] ||= {}
    if (v === DEL) delete o[last]; else if (v?.op === 'u') o[last] = [...new Set([...(o[last] || []), v.v])]; else if (v?.op === 'r') o[last] = (o[last] || []).filter((x) => x !== v.v); else { check(v); o[last] = v }
  }
  mem.set(r.path, cur); save()
}
export const deleteDoc = async (r) => { up(); mem.delete(r.path); save() }
export const writeBatch = () => { const ops = []; return { set: (r, d) => ops.push(() => put(r, d)), delete: (r) => ops.push(() => mem.delete(r.path)), commit: async () => { up(); if (ops.length > 500) throw new Error('batch too large'); ops.forEach((f) => f()); save() } } }
window.addEventListener('storage', () => { mem = new Map(JSON.parse(localStorage.getItem(K) || '[]').map(([k, v]) => [k, revive(v)])) })
