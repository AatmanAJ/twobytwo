import { useEffect, useState, type ReactNode, type AnchorHTMLAttributes, type RefObject } from 'react'
import { navigate, useColorMode, setSaveErrorHandler } from './store'
import { Icon } from './icons'

/** The repo the star buttons point at. Forks: set VITE_REPO at build time; the landing page shows its live star count. */
export const REPO: string = (import.meta.env.VITE_REPO as string | undefined) || 'https://github.com/AatmanAJ/twobytwo'

export function Link({ to, children, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={to} {...rest} onClick={e => {
      rest.onClick?.(e)
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || /^https?:/.test(to)) return
      e.preventDefault(); navigate(to)
    }}>{children}</a>
  )
}

export function Logo({ small }: { small?: boolean }) {
  return (
    <Link to="/" className="logo" aria-label="twobytwo home">
      <svg width={small ? 20 : 24} height={small ? 20 : 24} viewBox="0 0 64 64" aria-hidden="true">
        <rect x="3" y="3" width="58" height="58" rx="15" fill="currentColor" />
        <path d="M32 15v34M15 32h34" stroke="var(--bg)" strokeWidth="5" strokeLinecap="round" />
        <circle className="dot" cx="44.5" cy="19.5" r="6" fill="var(--bg)" />
      </svg>
      <span>twobytwo</span>
    </Link>
  )
}

export function ModeToggle() {
  const { mode, toggle } = useColorMode()
  return (
    <button className="icon-btn" data-testid="color-mode" onClick={toggle} title={mode === 'dark' ? 'Light mode' : 'Dark mode'} aria-label="Toggle colour mode">
      <Icon name={mode === 'dark' ? 'sun' : 'moon'} />
    </button>
  )
}

/** Section label: a small coloured tile with an icon, then the name. */
export function Eyebrow({ children, tone = 'gray', icon }: { children: ReactNode; tone?: string; icon?: string }) {
  return <div className="eyebrow"><span className={'sq ' + tone}>{icon ? <Icon name={icon} size={10} /> : null}</span>{children}</div>
}

/** A hairline section rule (kept for pages that used the old stripe divider). */
export function Stripes({ className = '' }: { className?: string }) {
  return <hr className={'rule ' + className} aria-hidden="true" />
}

/** Fade + slide elements with .reveal in as they scroll into view. */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const mark = () => el.querySelectorAll('.reveal:not(.in)')
    if (typeof IntersectionObserver === 'undefined') { mark().forEach(n => n.classList.add('in')); return }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
    const watch = () => mark().forEach(n => io.observe(n))
    watch()
    const mo = new MutationObserver(watch)
    mo.observe(el, { childList: true, subtree: true })
    return () => { io.disconnect(); mo.disconnect() }
  }, [root])
}

// ---------- toasts ----------
type Toast = { id: number; text: string; tone?: 'ok' | 'err' }
let push: ((t: Toast) => void) | null = null
let tid = 0
export function toast(text: string, tone: Toast['tone'] = 'ok') { push?.({ id: ++tid, text, tone }) }
setSaveErrorHandler(m => toast(m, 'err'))

export function Toaster() {
  const [list, setList] = useState<Toast[]>([])
  useEffect(() => {
    push = t => { setList(l => [...l.slice(-2), t]); setTimeout(() => setList(l => l.filter(x => x.id !== t.id)), 2600) }
    return () => { push = null }
  }, [])
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map(t => <div key={t.id} className={'toast ' + (t.tone ?? '')}>{t.tone === 'err' ? <Icon name="x" size={14} /> : <Icon name="check" size={14} />}{t.text}</div>)}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) { return <kbd className="kbd">{children}</kbd> }
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'
