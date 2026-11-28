import { createRoot } from 'react-dom/client'
import './tokens.css'
import './app.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)

// Offline support on the hosted app. The review preview does not allow service workers, so a refusal is expected there.
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname.endsWith('github.io')) {
  navigator.serviceWorker.register('sw.js').catch(() => {})
}
