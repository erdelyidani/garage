import { createRoot } from 'react-dom/client'
import './tokens.css'
import './app.css'
import App from './App.jsx'
import AuthGate from './auth.jsx'
import { HOSTED } from './cloud.js'

// The hosted app asks you to sign in and keeps your data in your account.
// Anywhere else (the review preview) it runs on demo data kept in the browser.
const root = createRoot(document.getElementById('root'))
import('./motion.js').then((m) => { m.installSheetDrag(); m.installScrollLock() })
const book = /^#book=([a-f0-9]{16,})/.exec(location.hash)
if (book && HOSTED) import('./share.jsx').then(({ ServiceBook }) => root.render(<ServiceBook token={book[1]} />))
else if (location.search.includes('maptest')) import('./geo.jsx').then(({ MapTest }) => root.render(<MapTest />))
else root.render(HOSTED ? <AuthGate /> : <App />)

// Offline support on the hosted app. The review preview does not allow service workers.
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname.endsWith('github.io')) {
  navigator.serviceWorker.register('sw.js').catch(() => {})
}
