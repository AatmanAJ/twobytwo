import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { IsoBoard, IsoStack, Stripes, STRIPES, Dust, PlotYourself, glyphUri, proj, planeMatrix, sides, topFace, pts, type Token, type Glyph, type Cam } from './iso'
import { normalizeChart, layout, itemArea, templates, type Chart, type Item } from '../core'
import { ChartView } from './ChartView'
import { Icon } from './icons'
import { Link, REPO } from './ui'
import { BRANDS } from './brands'
import { Face, BrandMark, reducedMotion } from './demos'

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
const easeIO = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)
const QUADS = ['Thread professor', 'Ships & teaches', 'Shitposter', 'Silent shipper'] // TL TR BL BR
const quadOf = (x: number, y: number) => (y >= 50 ? 0 : 2) + (x >= 50 ? 1 : 0)

/** Serif-italic emphasis inside a display heading. */
export const Em = ({ children }: { children: ReactNode }) => <em className="serif">{children}</em>

/** Pulls its child a little toward the pointer, and lets go with a spring. */
export function Magnet({ children, pull = 0.28 }: { children: ReactNode; pull?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const move = (e: RPointerEvent) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse' || reducedMotion()) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${(e.clientX - r.left - r.width / 2) * pull}px`)
    el.style.setProperty('--my', `${(e.clientY - r.top - r.height / 2) * pull}px`)
  }
  const leave = () => { ref.current?.style.setProperty('--mx', '0px'); ref.current?.style.setProperty('--my', '0px') }
  return <span className="magnet" ref={ref} onPointerMove={move} onPointerLeave={leave}>{children}</span>
}

/** Cards lean toward the pointer and catch a little light. Attach to the grid, it finds the card. */
export function tilt(e: RPointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const card = (e.target as Element).closest<HTMLElement>('[data-tilt]')
  if (!card) return
  const r = card.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
  card.style.setProperty('--rx', `${(0.5 - y) * 7}deg`)
  card.style.setProperty('--ry', `${(x - 0.5) * 9}deg`)
  card.style.setProperty('--gx', `${x * 100}%`)
  card.style.setProperty('--gy', `${y * 100}%`)
}

export function StarButton({ big }: { big?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const burst = () => {
    const el = ref.current
    if (!el || reducedMotion()) return
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('i')
      s.className = 'spark'
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4, d = 46 + Math.random() * 50
      s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d}px`)
      s.style.setProperty('--s', String(0.5 + Math.random() * 0.9))
      el.appendChild(s)
      setTimeout(() => s.remove(), 900)
    }
  }
  return (
    <a ref={ref} href={REPO} target="_blank" rel="noreferrer" className={'star-btn' + (big ? ' big' : '')} onClick={burst} data-testid={big ? 'star-big' : undefined}>
      <span className="star-ic"><Icon name="star" size={big ? 18 : 14} /></span>
      Star on GitHub
    </a>
  )
}

// =====================================================================================
// HERO — a white sheet on black, cut by the warm stripes. The 2×2 sits on it as an object.
// =====================================================================================
const SEED: Token[] = [
  { id: 'karpathy', kind: 'x', handle: 'karpathy', label: '@karpathy', x: 84, y: 88, real: true, delay: 500 },
  { id: 'simonw', kind: 'x', handle: 'simonw', label: '@simonw', x: 58, y: 64, real: true, delay: 620 },
  { id: 'swyx', kind: 'x', handle: 'swyx', label: '@swyx', x: 93, y: 74, real: true, delay: 740 },
  { id: 'rauchg', kind: 'x', handle: 'rauchg', label: '@rauchg', x: 72, y: 75, real: true, delay: 860 },
  { id: 'thread', kind: 'ghost', glyph: 'thread', label: 'thread guy', x: 34, y: 86, delay: 980 },
  { id: 'course', kind: 'ghost', glyph: 'coin', label: 'course seller', x: 12, y: 64, delay: 1060 },
  { id: 'reply', kind: 'ghost', glyph: 'reply', label: 'reply guy', x: 10, y: 24, delay: 1140 },
  { id: 'me', kind: 'ghost', glyph: 'me', label: 'me, honestly', x: 28, y: 14, delay: 1220 },
  { id: 'silent', kind: 'ghost', glyph: 'box', label: 'silent shipper', x: 80, y: 20, delay: 1300 },
  { id: 'side', kind: 'ghost', glyph: 'hash', label: 'side project #47', x: 58, y: 12, delay: 1380 },
]