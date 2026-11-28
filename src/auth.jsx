// Sign in, create account, password reset. Shown by the hosted app before the garage opens.
import { useEffect, useState } from 'react'
import { STR } from './i18n.js'
import { sb, makeApi, HOME_URL, isOffline, readCache } from './cloud.js'
import { setDownloader } from './files.js'
import { Icon, BrandMark } from './ui.jsx'
import App from './App.jsx'
import { LegalSheet } from './legal.jsx'
import { Skeleton } from './views.jsx'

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
  if (m.includes('invitation') || m.includes('database error saving new user') || m.includes('unexpected_failure')) return A.invite
  if (m.includes('invalid login') || m.includes('invalid_credentials')) return A.wrong
  if (m.includes('not confirmed')) return A.unconfirmed
  if (m.includes('at least') || m.includes('weak')) return A.short
  if (m.includes('rate') || m.includes('security purposes')) return A.rate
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

  useEffect(() => {
    sb.auth.getSession().then(({ data: d }) => setSession(d.session || null))
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setView('recovery')
      setSession(s || null)
      if (!s) setData(null)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const uid = session?.user?.id
  const load = () => {
    if (!uid) return
    const api = makeApi(session.user)
    setDownloader(api.download)
    setLoadErr(false)
    api.loadAll().then((all) => setData({ api, ...all })).catch((e) => {
      // No connection: open the copy kept on this device. Changes are sent when the connection returns.
      const cached = isOffline(e) && readCache(uid)
      if (cached) setData({ api, ...cached, offlineStart: true }); else setLoadErr(true)
    })
  }
  useEffect(load, [uid])

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { const { error } = await fn(); if (error) throw error; return true }
    catch (e) { setMsg(explain(e, A)); return false }
    finally { setBusy(false) }
  }
  const submit = async (e) => {
    e.preventDefault()
    const email = f.email.trim()
    if (view === 'signin') await run(() => sb.auth.signInWithPassword({ email, password: f.password }))
    else if (view === 'signup') {
      if (f.password.length < 8) return setMsg(A.short)
      if (await run(() => sb.auth.signUp({ email, password: f.password, options: { emailRedirectTo: HOME_URL } }))) setView('sent-confirm')
    } else if (view === 'forgot') {
      await run(() => sb.auth.resetPasswordForEmail(email, { redirectTo: HOME_URL })); setView('sent-reset')
    } else if (view === 'recovery') {
      if (f.password.length < 8) return setMsg(A.short)
      if (await run(() => sb.auth.updateUser({ password: f.password }))) { setF({ ...f, password: '' }); setView('signin') }
    }
  }

  if (session && view !== 'recovery') {
    if (data) return <App key={uid} cloud={data} />
    return (
      !loadErr ? <Skeleton label={A.loading} /> : <div className="auth"><div className="auth-card auth-wait">
        <BrandMark />
        <p>{A.loadFailed}</p>
        {loadErr && <div className="loc-actions"><button className="btn btn-primary" onClick={load}>{A.retry}</button><button className="btn" onClick={() => sb.auth.signOut()}>{A.signOut}</button></div>}
      </div></div>
    )
  }
  if (session === undefined) return <div className="auth" />

  const sent = view.startsWith('sent')
  const title = { signin: A.signIn, signup: A.signUp, forgot: A.forgot, recovery: A.setPassword }[view] || A.checkTitle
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
            {view !== 'recovery' && (
              <label className="field"><span>{A.email}</span>
                <span className="input"><input type="email" autoComplete="email" inputMode="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></span></label>
            )}
            {view !== 'forgot' && (
              <label className="field"><span>{view === 'recovery' ? A.newPassword : A.password}</span>
                <span className="input"><input type="password" autoComplete={view === 'signin' ? 'current-password' : 'new-password'} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></span>
                {view !== 'signin' && <small className="sub">{A.passwordHint}</small>}</label>
            )}
            {msg && <p className="auth-error" role="alert"><Icon name="alert" size={18} />{msg}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? A.working : { signin: A.signIn, signup: A.signUp, forgot: A.sendReset, recovery: A.savePassword }[view]}</button>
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
