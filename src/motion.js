// Touch and motion helpers shared by the whole app: sheets that close by dragging down, a short
// vibration on actions, the "row grows into its sheet" opening, and a hook for "has this scrolled into view".
import { useEffect, useRef, useState } from 'react'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// One pair of document listeners serves every bottom sheet. Dragging starts on the sheet's top strip
// (the handle and the title row) and ends by pressing Escape for it, which every sheet already closes on.
export function installSheetDrag() {
  let d = null
  const down = (e) => {
    d = null
    if (e.touches.length !== 1 || innerWidth >= 620) return
    const t = e.touches[0], sheet = e.target.closest?.('.sheet')
    if (!sheet || sheet.scrollTop > 0 || e.target.closest('button, a, input, select, textarea, label')) return
    if (t.clientY - sheet.getBoundingClientRect().top > 76) return
    d = { sheet, scrim: sheet.closest('.scrim'), x: t.clientX, y: t.clientY, t: performance.now(), dy: 0, on: false }
  }
  const move = (e) => {
    if (!d) return
    const t = e.touches[0]
    d.dy = Math.max(0, t.clientY - d.y)
    if (!d.on) {
      if (Math.abs(t.clientX - d.x) > 12 && Math.abs(t.clientX - d.x) > d.dy) { d = null; return }
      if (d.dy < 6) return
      d.on = true
    }
    e.preventDefault()   // the sheet follows the finger; the page behind must not scroll
    d.sheet.style.animation = 'none'; d.sheet.style.transition = 'none'
    d.sheet.style.transform = `translateY(${d.dy}px)`
    if (d.scrim) d.scrim.style.setProperty('--dim', String(Math.max(0.25, 1 - d.dy / 600)))
  }
  const up = () => {
    if (!d) return
    const { sheet, scrim, dy, on } = d, fast = dy / Math.max(1, performance.now() - d.t) > 0.7
    d = null
    if (!on) return
    sheet.style.transition = 'transform .32s cubic-bezier(.2, .9, .25, 1.15)'
    if (dy > 120 || (fast && dy > 40)) {
      sheet.style.transform = 'translateY(105%)'
      setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 180)
    } else {
      sheet.style.transform = ''
      scrim?.style.removeProperty('--dim')
    }
  }
  addEventListener('touchstart', down, { passive: true })
  addEventListener('touchmove', move, { passive: false })
  addEventListener('touchend', up); addEventListener('touchcancel', up)
}

// A light tap of feedback. Android vibrates; on iPhone the only route a web app has is the system
// tick of a switch control, so a hidden one is flipped. Where neither exists, nothing happens.
let tick = null
export function buzz(ms = 12) {
  try {
    if (navigator.vibrate) return void navigator.vibrate(ms)
    if (!tick) {
      tick = document.createElement('label')
      tick.setAttribute('aria-hidden', 'true'); tick.style.cssText = 'position:fixed;left:-99px;top:-99px;opacity:0;pointer-events:none'
      tick.innerHTML = '<input type="checkbox" switch tabindex="-1">'
      document.body.appendChild(tick)
    }
    tick.click()
  } catch { /* feedback is optional */ }
}

// Opens a sheet as if the tapped row grew into it.
export function growFrom(sheet, from) {
  if (!sheet || !from || calm() || !sheet.animate) return
  const to = sheet.getBoundingClientRect()
  if (!to.width || !to.height) return
  sheet.style.animation = 'none'
  sheet.animate([
    { transformOrigin: 'top left', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${Math.max(0.08, from.height / to.height)})`, opacity: 0.35, borderRadius: '18px' },
    { transformOrigin: 'top left', transform: 'none', opacity: 1 },
  ], { duration: 420, easing: 'cubic-bezier(.2, .9, .25, 1)' })
}

// True once the element has come into view. Used to start chart animations when they are actually seen.
export function useSeen() {
  const ref = useRef(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !ref.current) return
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '0px 0px -12% 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen]
}

// True after the page has been scrolled past `px`. The phone layouts use it to fold tall sticky headers.
export function useScrolled(px = 140) {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const on = () => setPast((document.scrollingElement?.scrollTop || scrollY) > px)
    addEventListener('scroll', on, { passive: true }); on()
    return () => removeEventListener('scroll', on)
  }, [px])
  return past
}
