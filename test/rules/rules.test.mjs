// Checks firebase/firestore.rules in the official emulator: what must work, and what must be refused.
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, arrayUnion, arrayRemove, deleteField, writeBatch, Bytes } from 'firebase/firestore'

const env = await initializeTestEnvironment({ projectId: 'demo-garage', firestore: { host: '127.0.0.1', port: 8085, rules: readFileSync('../../firebase/firestore.rules', 'utf8') } })
const as = (id, email, email_verified = true) => env.authenticatedContext(id, { email, email_verified }).firestore()
const dani = as('dani', 'dani@x.hu'), armi = as('armi', 'armi@x.hu'), eve = as('eve', 'eve@x.hu')
const stranger = as('stranger', 'stranger@x.hu'), unverified = as('dani2', 'dani@x.hu', false), nobody = env.unauthenticatedContext().firestore()
await env.withSecurityRulesDisabled(async (c) => { for (const m of ['dani@x.hu', 'armi@x.hu', 'eve@x.hu']) await setDoc(doc(c.firestore(), 'invites', m), {}) })

let bad = 0, n = 0
const yes = async (name, p) => { n++; try { await assertSucceeds(p) } catch (e) { bad++; console.log('SHOULD WORK   ', name, e.code || e.message) } }
const no = async (name, p) => { n++; try { await assertFails(p) } catch { bad++; console.log('SHOULD FAIL   ', name) } }
const car = (o) => ({ owner: o, members: [o], people: { [o]: `${o}@x.hu` }, name: 'C220', make: 'Mercedes', created: 1 })
const entry = (o, x = {}) => ({ owner: o, type: 'fuel', kind: 'fuel', cat: 'fuel', date: '2026-12-01', amount: 100, odo: null, ...x })
const T = 'a'.repeat(64)

// accounts
for (const [who, db] of [['stranger', stranger], ['unverified', unverified], ['nobody', nobody]]) {
  await no(`${who} creates a car`, setDoc(doc(db, 'cars', `c-${who}`), car(who === 'unverified' ? 'dani2' : who)))
  await no(`${who} writes a profile`, setDoc(doc(db, 'users', who), { settings: '{}' }))
  await no(`${who} reads the invite list`, getDocs(collection(db, 'invites')))
}
await no('member reads the invite list', getDocs(collection(dani, 'invites')))
await no('member invites someone', setDoc(doc(dani, 'invites', 'new@x.hu'), {}))
await yes('own profile', setDoc(doc(dani, 'users', 'dani'), { settings: '{}', email: 'dani@x.hu' }))
await yes('own profile merge', setDoc(doc(dani, 'users', 'dani'), { moving: true }, { merge: true }))
await yes('own avatar', setDoc(doc(dani, 'users/dani/blobs/avatar.0'), { owner: 'dani', n: 0, of: 1, data: Bytes.fromUint8Array(new Uint8Array(900 * 1024)) }))
await no("other's profile", getDoc(doc(armi, 'users', 'dani')))
await no("other's avatar", getDoc(doc(armi, 'users/dani/blobs/avatar.0')))
await yes('list myself', setDoc(doc(dani, 'people', 'dani@x.hu'), { uid: 'dani' }))
await yes('armi lists herself', setDoc(doc(armi, 'people', 'armi@x.hu'), { uid: 'armi' }))
await no("claim another's address", setDoc(doc(eve, 'people', 'armi@x.hu'), { uid: 'eve' }))
await no('point own address at someone else', setDoc(doc(eve, 'people', 'eve@x.hu'), { uid: 'dani' }))
await no('browse people', getDocs(collection(eve, 'people')))
await yes('look up one address', getDoc(doc(dani, 'people', 'armi@x.hu')))
// cars and entries
await yes('create car', setDoc(doc(dani, 'cars', 'c1'), car('dani')))
await no('car in the name of another', setDoc(doc(eve, 'cars', 'c2'), car('dani')))
await no('car with others already on it', setDoc(doc(eve, 'cars', 'c3'), { ...car('eve'), members: ['eve', 'dani'] }))
await yes('own cars query', getDocs(query(collection(dani, 'cars'), where('members', 'array-contains', 'dani'))))
await no('all cars query', getDocs(collection(dani, 'cars')))
await no("query for another's cars", getDocs(query(collection(eve, 'cars'), where('members', 'array-contains', 'dani'))))
const b = writeBatch(dani); for (let i = 0; i < 400; i++) b.set(doc(dani, 'cars/c1/entries', `e${i}`), entry('dani')); await yes('400 entries in one batch', b.commit())
await no('entry with a bad type', setDoc(doc(dani, 'cars/c1/entries/x'), entry('dani', { type: 'hack' })))
await no('negative amount', setDoc(doc(dani, 'cars/c1/entries/x'), entry('dani', { amount: -1 })))
await yes('update entry', updateDoc(doc(dani, 'cars/c1/entries/e1'), { amount: 5 }))
await yes('list entries', getDocs(collection(dani, 'cars/c1/entries')))
await yes('add file record', setDoc(doc(dani, 'cars/c1/files/f1'), { owner: 'dani', ref: 'e1', name: 'a' }))
await yes('add file piece', setDoc(doc(dani, 'cars/c1/blobs/f1.0'), { owner: 'dani', n: 0, of: 1 }))
for (const part of ['entries/e1', 'files/f1', 'blobs/f1.0']) {
  await no(`outsider reads ${part}`, getDoc(doc(eve, `cars/c1/${part}`)))
  await no(`outsider writes ${part}`, setDoc(doc(eve, `cars/c1/${part}`), entry('eve')))
  await no(`outsider deletes ${part}`, deleteDoc(doc(eve, `cars/c1/${part}`)))
  await no(`signed-out visitor reads ${part}`, getDoc(doc(nobody, `cars/c1/${part}`)))
}
await no('outsider reads the car', getDoc(doc(eve, 'cars', 'c1')))
await no('outsider lists entries', getDocs(collection(eve, 'cars/c1/entries')))
await no('outsider adds himself to the car', updateDoc(doc(eve, 'cars', 'c1'), { members: arrayUnion('eve') }))
// sharing
await yes('owner shares', updateDoc(doc(dani, 'cars', 'c1'), { members: arrayUnion('armi'), 'people.armi': 'armi@x.hu' }))
await yes('member reads the car', getDoc(doc(armi, 'cars', 'c1')))
await yes('member lists entries', getDocs(collection(armi, 'cars/c1/entries')))
await yes('member adds an entry', setDoc(doc(armi, 'cars/c1/entries/a1'), entry('armi')))
await no("member adds in the owner's name", setDoc(doc(armi, 'cars/c1/entries/a2'), entry('dani')))
await yes("member corrects the owner's entry", updateDoc(doc(armi, 'cars/c1/entries/e1'), { amount: 6 }))
await no('member takes over an entry', updateDoc(doc(armi, 'cars/c1/entries/e1'), { owner: 'armi' }))
await yes('member opens a photo', getDoc(doc(armi, 'cars/c1/blobs/f1.0')))
await no("member deletes the owner's photo", deleteDoc(doc(armi, 'cars/c1/blobs/f1.0')))
await no('member renames the car', updateDoc(doc(armi, 'cars', 'c1'), { name: 'mine' }))
await no('member takes over the car', updateDoc(doc(armi, 'cars', 'c1'), { owner: 'armi' }))
await no('member adds someone', updateDoc(doc(armi, 'cars', 'c1'), { members: arrayUnion('eve') }))
await no('member removes the owner', updateDoc(doc(armi, 'cars', 'c1'), { members: arrayRemove('dani') }))
await no('member deletes the car', deleteDoc(doc(armi, 'cars', 'c1')))
// links
const share = (o, c = 'c1') => ({ owner: o, car_id: c, with_cost: false, book: '{}' })
await yes('owner makes a link', setDoc(doc(dani, 'shares', T), share('dani')))
await no('short token', setDoc(doc(dani, 'shares', 'abc'), share('dani')))
await no('member makes a link', setDoc(doc(armi, 'shares', 'b'.repeat(64)), share('armi')))
await no("link to another's car", setDoc(doc(eve, 'shares', 'c'.repeat(64)), share('eve')))
await yes('visitor opens the link', getDoc(doc(nobody, 'shares', T)))
await no('visitor lists links', getDocs(collection(nobody, 'shares')))
await no("another's links", getDocs(query(collection(eve, 'shares'), where('owner', '==', 'dani'))))
await yes('own links', getDocs(query(collection(dani, 'shares'), where('owner', '==', 'dani'))))
await yes('refresh the link', updateDoc(doc(dani, 'shares', T), { book: '{"a":1}' }))
await no('outsider changes the link', updateDoc(doc(eve, 'shares', T), { book: 'x' }))
// leaving and deleting
await yes('member leaves', updateDoc(doc(armi, 'cars', 'c1'), { members: arrayRemove('armi'), 'people.armi': deleteField() }))
await no('former member reads', getDocs(collection(armi, 'cars/c1/entries')))
await yes("owner deletes a former member's entry", deleteDoc(doc(dani, 'cars/c1/entries/a1')))
await yes('delete the link', deleteDoc(doc(dani, 'shares', T)))
await yes('delete the car', deleteDoc(doc(dani, 'cars', 'c1')))
await no('anything else', setDoc(doc(dani, 'other', 'x'), {}))

console.log(`${n - bad} of ${n} checks passed`)
await env.cleanup()
process.exit(bad ? 1 : 0)
