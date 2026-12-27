// Sign in, create account, password reset. Shown by the hosted app before the garage opens.
import { useEffect, useState } from 'react'
import { STR } from './i18n.js'
import { watchUser, setAuthLang, signIn, signUp, signOut, resetPassword, makeApi, isOffline, readCache } from './cloud.js'
import { setDownloader } from './files.js'
import { Icon, BrandMark } from './ui.jsx'
import App from './App.jsx'
import { LegalSheet } from './legal.jsx'
import { Skeleton } from './views.jsx'
import { MoveIn } from './move.jsx'

const UI_KEY = 'garage.ui'
function bootUi() {
  let ui = {}
  try { ui = JSON.parse(localStorage.getItem(UI_KEY) || '{}') } catch { /* first visit */ }
  const lang = ui.lang || (navigator.language?.startsWith('hu') ? 'hu' : 'en')
  const dark = ui.mode === 'dark' || ((ui.mode || 'system') === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const el = document.documentElement
  el.dataset.theme = ui.theme || 'graphite'; el.dataset.mode = dark ? 'dark' : 'light'; el.lang = lang
  return lang
}
function explain(err, A) {
  const m = `${err?.message || ''} ${err?.code || ''}`.toLowerCase()
  if (m.includes('permission')) return A.invite
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(m)) return A.wrong
  if (m.includes('not confirmed')) return A.resent
  if (m.includes('already-in-use')) return A.taken
  if (m.includes('weak')) return A.short
  if (m.includes('too-many')) return A.rate
  return A.generic
}

export default function AuthGate() {
  const [lang] = useState(bootUi)
  const [legal, setLegal] = useState(null)
  const A = STR[lang].auth
  const [session, setSession] = useState(undefined)
  const [view, setView] = useState('signin')
  const [data, setData] = useState(null)
  const [loadErr, setLoadErr] = useState(false)
  const [f, setF] = useState({ email: '', password: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [skipped, setSkipped] = useState(false)

  useEffect(() => {
    setAuthLang(lang)
    return watchUser((u) => { setSession(u); if (!u) setData(null) })
  }, [])

  const uid = session?.id
  const load = () => {
    if (!uid) return
    const api = makeApi(session)
    setDownloader(api.download)
    setLoadErr(false)
    api.loadAll().then((all) => setData({ api, ...all })).catch((e) => {
      // Signed in, but the address is not on the invite list.
      if (/permission/.test(`${e?.code || ''}`)) { setMsg(A.invite); return signOut() }
      // No connection: open the copy kept on this device. Changes are sent when the connection returns.
      const cached = isOffline(e) && readCache(uid)
      if (cached) setData({ api, ...cached, offlineStart: true }); else setLoadErr(true)
    })
  }
  useEffect(load, [uid])

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { await fn(); return true }
    catch (e) { setMsg(explain(e, A)); return false }
    finally { setBusy(false) }
  }
  const submit = async (e) => {
    e.preventDefault()
    const email = f.email.trim()
    if (view === 'signin') await run(() => signIn(email, f.password))
    else if (view === 'signup') {
      if (f.password.length < 8) return setMsg(A.short)
      if (await run(() => signUp(email, f.password))) setView('sent-confirm')
    } else if (view === 'forgot') {
      await run(() => resetPassword(email)); setMsg(null); setView('sent-reset')
    }
  }

  if (session) {
    if (data && !skipped && !data.offlineStart && (data.moving || (data.moving === undefined && !data.cars.length))) return <MoveIn lang={lang} api={data.api} email={session.email} onDone={() => { setData(null); load() }} onSkip={() => data.api.setMoving(false).catch(() => {}).then(() => { setSkipped(true); setData((d) => ({ ...d, moving: false })) })} />
    if (data) return <App key={uid} cloud={data} />
    return (
      !loadErr ? <Skeleton label={A.loading} /> : <div className="auth"><div className="auth-card auth-wait">
        <BrandMark />
        <p>{A.loadFailed}</p>
        {loadErr && <div className="loc-actions"><button className="btn btn-primary" onClick={load}>{A.retry}</button><button className="btn" onClick={() => signOut()}>{A.signOut}</button></div>}
      </div></div>
    )
  }
  if (session === undefined) return <div className="auth" />

  const sent = view.startsWith('sent')
  const title = { signin: A.signIn, signup: A.signUp, forgot: A.forgot }[view] || A.checkTitle
  const go = (v) => { setView(v); setMsg(null) }
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit} noValidate>
        <div className="brand"><BrandMark />Garage</div>
        <p className="sub">{A.tagline}</p>
        <h1>{title}</h1>
        {sent ? (
          <>
            <p className="auth-note"><Icon name="check" size={20} />{view === 'sent-confirm' ? A.checkConfirm(f.email.trim()) : A.checkReset(f.email.trim())}</p>
            <button type="button" className="btn" onClick={() => go('signin')}>{A.back}</button>
          </>
        ) : (
          <>
            {(
              <label className="field"><span>{A.email}</span>
                <span className="input"><input type="email" autoComplete="email" inputMode="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></span></label>
            )}
            {view !== 'forgot' && (
              <label className="field"><span>{A.password}</span>
                <span className="input"><input type="password" autoComplete={view === 'signin' ? 'current-password' : 'new-password'} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></span>
                {view !== 'signin' && <small className="sub">{A.passwordHint}</small>}</label>
            )}
            {msg && <p className="auth-error" role="alert"><Icon name="alert" size={18} />{msg}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? A.working : { signin: A.signIn, signup: A.signUp, forgot: A.sendReset }[view]}</button>
            <div className="auth-links">
              {view === 'signin' && <><button type="button" className="link" onClick={() => go('signup')}>{A.toSignUp}</button><button type="button" className="link quiet" onClick={() => go('forgot')}>{A.forgot}</button></>}
              {view === 'signup' && <button type="button" className="link" onClick={() => go('signin')}>{A.toSignIn}</button>}
              {view === 'forgot' && <button type="button" className="link" onClick={() => go('signin')}>{A.back}</button>}
            </div>
          </>
        )}
        <p className="auth-legal">{view === 'signup' ? STR[lang].legal.agree : ''} <button type="button" className="link quiet" onClick={() => setLegal('privacy')}>{STR[lang].legal.privacy}</button> <button type="button" className="link quiet" onClick={() => setLegal('terms')}>{STR[lang].legal.terms}</button></p>
      </form>
      {legal && <LegalSheet page={legal} lang={lang} onClose={() => setLegal(null)} />}
    </div>
  )
}
