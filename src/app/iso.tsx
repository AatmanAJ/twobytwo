import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { resolveAvatar } from './ChartView'
import { reducedMotion } from './demos'
import type { Item } from '../core'

// =====================================================================================
// Isometric projection of the 0..100 chart plane. x runs left→right, y bottom→top,
// h is height above the tile tops. The camera yaws by `a` and looks down at `e`.
// =====================================================================================
export type Cam = { a: number; e: number; k: number; ox: number; oy: number }
const D = Math.PI / 180
export const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))

export function proj(c: Cam, x: number, y: number, h = 0): [number, number] {
  const u = x - 50, w = 50 - y, ca = Math.cos(c.a), sa = Math.sin(c.a)
  const ru = u * ca - w * sa, rw = u * sa + w * ca
  return [c.ox + ru * c.k, c.oy + (rw * Math.sin(c.e) - h * Math.cos(c.e)) * c.k]
}
export function unproj(c: Cam, sx: number, sy: number, h = 0): [number, number] {
  const ca = Math.cos(c.a), sa = Math.sin(c.a)
  const ru = (sx - c.ox) / c.k, rw = ((sy - c.oy) / c.k + h * Math.cos(c.e)) / Math.sin(c.e)
  return [ru * ca + rw * sa + 50, 50 - (-ru * sa + rw * ca)]
}
/** SVG matrix that lays plane coordinates (x right, Y = 100 - y down) flat on the surface at height h. */
export function planeMatrix(c: Cam, h = 0) {
  const ca = Math.cos(c.a), sa = Math.sin(c.a), se = Math.sin(c.e), k = c.k
  const [e, f] = proj(c, 0, 100, h)
  return `matrix(${(k * ca).toFixed(4)} ${(k * sa * se).toFixed(4)} ${(-k * sa).toFixed(4)} ${(k * ca * se).toFixed(4)} ${e.toFixed(2)} ${f.toFixed(2)})`
}
export const pts = (p: [number, number][]) => p.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')

/** The two visible sides of a box [x0,x1]×[y0,y1] between heights bot..top: the right (+x) face and the front (−y) face. */
export function sides(c: Cam, x0: number, x1: number, y0: number, y1: number, top: number, bot: number) {
  const right = [proj(c, x1, y1, top), proj(c, x1, y0, top), proj(c, x1, y0, bot), proj(c, x1, y1, bot)]
  const front = [proj(c, x0, y0, top), proj(c, x1, y0, top), proj(c, x1, y0, bot), proj(c, x0, y0, bot)]
  return { right, front }
}
export function topFace(c: Cam, x0: number, x1: number, y0: number, y1: number, h: number) {
  return [proj(c, x0, y1, h), proj(c, x1, y1, h), proj(c, x1, y0, h), proj(c, x0, y0, h)]
}

// =====================================================================================
// IsoBoard: a 2×2 cut into four tiles that lift, with tokens floating over them.
// Drawn once by React, then moved every frame by writing attributes directly.
// =====================================================================================
export type Token = {
  id: string
  x: number
  y: number
  label: string
  kind: 'x' | 'ghost' | 'domain' | 'github'
  handle?: string
  domain?: string
  real?: boolean
  delay?: number
  glyph?: Glyph
}
export type Glyph = 'thread' | 'coin' | 'reply' | 'me' | 'box' | 'hash' | 'grid' | 'nft' | 'bars' | 'pen'
type Sim = { t: Token; x: number; y: number; vx: number; vy: number; f: number; vf: number; born: boolean; t0: number; drag: boolean; ph: number; hot: number; ox: number; oy: number }
type Props = {
  tokens: Token[]
  quads: [string, string, string, string] // TL TR BL BR
  axes: [string, string, string, string] // left right bottom top
  interactive?: boolean
  onMove?: (id: string, x: number, y: number) => void
  fit?: number
  className?: string
  children?: ReactNode // elements with data-anchor="x,y,h" get pinned to that point every frame
  testid?: string
  glow?: number // quadrant index that glows (the finale)
  cy?: number // vertical centre of the slab, 0..1 of the box
  keycap?: { x: number; y: number; href: string; label: string; testid?: string; count?: number | null; onPress?: () => void } // a physical key standing on the board
  ghosts?: number // dashed construction layers under the slab
  onAxis?: () => void // clicking an axis tag (the hero cycles through templates)
}

const T = 9 // tile thickness
const GAP = 1.6
const TILES = [
  { q: 0, x0: 0, x1: 50 - GAP / 2, y0: 50 + GAP / 2, y1: 100 },
  { q: 1, x0: 50 + GAP / 2, x1: 100, y0: 50 + GAP / 2, y1: 100 },
  { q: 2, x0: 0, x1: 50 - GAP / 2, y0: 0, y1: 50 - GAP / 2 },
  { q: 3, x0: 50 + GAP / 2, x1: 100, y0: 0, y1: 50 - GAP / 2 },
]
const quadOf = (x: number, y: number) => (y >= 50 ? 0 : 2) + (x >= 50 ? 1 : 0)
const fmtCount = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(n))
const flip = (el: HTMLElement) => { el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip') }
const FLOAT = 4.2

export function IsoBoard({ tokens, quads, axes, interactive = true, onMove, fit = 1, className, children, testid, glow, cy = 0.5, keycap, onAxis, ghosts = 3 }: Props) {
  const key = useRef({ h: 7, v: 0, hover: false, down: false })
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const sims = useRef(new Map<string, Sim>())
  const cam = useRef<Cam>({ a: 45 * D, e: 30 * D, k: 1, ox: 0, oy: 0 })
  const ptr = useRef({ x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, in: false, cx: -1, cy: -1 })
  const lift = useRef([0, 0, 0, 0])
  const liftV = useRef([0, 0, 0, 0])
  const born = useRef({ t0: 0, done: false })
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const [mode, setMode] = useState<'idle' | 'point' | 'drag'>('idle')
  const read = useRef<HTMLDivElement>(null)
  const readA = useRef<HTMLSpanElement>(null)
  const readB = useRef<HTMLElement>(null)
  const ripples = useRef<{ x: number; y: number; t: number; q: number }[]>([])
  const hop = useRef(performance.now() + 3200)
  const lastQ = useRef(-1)
  const [, force] = useState(0)

  // keep the sim in step with the token list
  for (const t of tokens) {
    const s = sims.current.get(t.id)
    if (s) { s.t = t; continue }
    sims.current.set(t.id, { t, x: t.x, y: t.y, vx: 0, vy: 0, f: 160, vf: 0, born: false, t0: performance.now() + (t.delay ?? 0), drag: false, ph: Math.random() * 6, hot: 0, ox: 0, oy: 0 })
  }

  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setSize({ w: r.width, h: r.height }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!size.w) return
    const root = svg.current!
    const still = reducedMotion()
    let raf = 0, last = performance.now(), visible = true
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    io.observe(root)
    const q = (sel: string) => root.querySelector(sel)
    const set = (sel: string, attr: string, v: string) => { const n = q(sel); if (n) n.setAttribute(attr, v) }
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (!visible) { last = now; return }
      const dt = Math.min(0.033, (now - last) / 1000); last = now
      const P = ptr.current
      P.sx += (P.x - P.sx) * 0.06; P.sy += (P.y - P.sy) * 0.06
      const { w, h } = size
      const C = cam.current
      C.a = (45 + (still ? 0 : (P.sx - 0.5) * 9)) * D
      C.e = (30 + (still ? 0 : (P.sy - 0.5) * -5)) * D
      const span = 100 * (Math.cos(C.a) + Math.sin(C.a))
      C.k = Math.min((w * 0.86 * fit) / span, (h * 0.8 * fit) / (span * Math.sin(C.e) + (T + 24) * Math.cos(C.e)))
      C.ox = w / 2; C.oy = h * cy + (FLOAT * 0.5 * Math.cos(C.e) * C.k)

      // which tile is hot
      let hotQ = -1
      const d = drag.current
      if (d) { const s = sims.current.get(d.id); if (s) hotQ = quadOf(s.x, s.y) }
      else if (P.in && interactive && P.cx >= 0) {
        const [px, py] = unproj(C, P.cx, P.cy, 0)
        if (px >= 0 && px <= 100 && py >= 0 && py <= 100) hotQ = quadOf(px, py)
      }
      // the board assembles: tiles fall in back to front, then settle
      if (!born.current.t0) { born.current.t0 = now; if (!still) for (let i = 0; i < 4; i++) lift.current[i] = 46 + [0, 1, 1, 2][i] * 14 }
      const age = now - born.current.t0
      for (let i = 0; i < 4; i++) {
        const g = root.querySelector<SVGGElement>(`.t${i}`)
        const start = 120 + [0, 1, 1, 2][i] * 120
        if (!still && age < start) { if (g) g.style.opacity = '0'; continue }
        if (g && g.style.opacity) g.style.opacity = ''
        const target = (i === hotQ ? (d ? 3.4 : 2.2) : 0) + (glow === i ? 2.6 + (still ? 0 : Math.sin(now / 700) * 0.8) : 0)
        liftV.current[i] += ((target - lift.current[i]) * 170 - liftV.current[i] * 15) * dt
        lift.current[i] += liftV.current[i] * dt
      }
      root.dataset.hot = String(hotQ)
      const rd = read.current
      if (rd && !d) {
        if (P.in && interactive && hotQ >= 0 && P.cx >= 0) {
          const [px, py] = unproj(C, P.cx, P.cy, lift.current[hotQ])
          rd.classList.add('on')
          rd.style.transform = `translate3d(${(P.cx + 16).toFixed(0)}px, ${(P.cy + 18).toFixed(0)}px, 0)`
          const a = `x ${Math.round(clamp(px, 0, 100))} · y ${Math.round(clamp(py, 0, 100))}`
          if (readA.current && readA.current.textContent !== a) readA.current.textContent = a
          if (readB.current && readB.current.textContent !== quads[hotQ]) { readB.current.textContent = quads[hotQ]; flip(readB.current) }
        } else rd.classList.remove('on')
      } else if (rd) rd.classList.add('on')
      // when nobody is touching it, someone on the board fidgets now and then
      if (!still && !d && !P.in && now > hop.current) {
        hop.current = now + 1600 + Math.random() * 1800
        const pool = [...sims.current.values()].filter(x => x.born && !x.drag && x.f < FLOAT + 2)
        const pick = pool[Math.floor(Math.random() * pool.length)]
        if (pick) pick.vf = 34
      }

      // base plate
      const bt = -T, bb = -T - 3.2
      const bs = sides(C, -3, 103, -3, 103, bt, bb)
      set('.b-top', 'points', pts(topFace(C, -3, 103, -3, 103, bt)))
      set('.b-r', 'points', pts(bs.right)); set('.b-f', 'points', pts(bs.front))
      set('.b-plane', 'transform', planeMatrix(C, bt))
      for (let g = 1; g <= 3; g++) set(`.ghost-${g}`, 'points', pts(topFace(C, -3, 103, -3, 103, bb - g * 13)))
      const gd = ghosts * 13
      const [l0, l1] = [proj(C, -3, -3, bb), proj(C, -3, -3, bb - gd)]
      const [r0, r1] = [proj(C, 103, -3, bb), proj(C, 103, -3, bb - gd)]
      const [f0, f1] = [proj(C, 103, 103, bb), proj(C, 103, 103, bb - gd)]
      set('.gl-1', 'd', `M${l0[0]},${l0[1]}L${l1[0]},${l1[1]}M${r0[0]},${r0[1]}L${r1[0]},${r1[1]}M${f0[0]},${f0[1]}L${f1[0]},${f1[1]}`)

      // tiles
      for (const t of TILES) {
        const L = lift.current[t.q], top = L, bot = L - T
        const s = sides(C, t.x0, t.x1, t.y0, t.y1, top, bot)
        const band = sides(C, t.x0, t.x1, t.y0, t.y1, top - T * 0.38, bot + T * 0.14)
        set(`.t${t.q} .top`, 'points', pts(topFace(C, t.x0, t.x1, t.y0, t.y1, top)))
        set(`.t${t.q} .sr`, 'points', pts(s.right)); set(`.t${t.q} .sf`, 'points', pts(s.front))
        set(`.t${t.q} .br`, 'points', pts(band.right)); set(`.t${t.q} .bf`, 'points', pts(band.front))
        set(`.t${t.q} .plane`, 'transform', planeMatrix(C, top))
      }
      set('.axes-top', 'transform', planeMatrix(C, 0))
      // the key
      if (keycap) {
        const K = key.current, kq = quadOf(keycap.x, keycap.y), base = lift.current[kq]
        const tgt = K.down ? 1.6 : K.hover ? 4.2 : 7
        K.v += ((tgt - K.h) * 260 - K.v * 18) * dt; K.h += K.v * dt
        const kx0 = keycap.x - 11, kx1 = keycap.x + 11, ky0 = keycap.y - 11, ky1 = keycap.y + 11
        const ks = sides(C, kx0, kx1, ky0, ky1, base + K.h, base), kb = sides(C, kx0, kx1, ky0, ky1, base + K.h * 0.45, base + 0.6)
        set('.key .top', 'points', pts(topFace(C, kx0, kx1, ky0, ky1, base + K.h)))
        set('.key .sr', 'points', pts(ks.right)); set('.key .sf', 'points', pts(ks.front))
        set('.key .br', 'points', pts(kb.right)); set('.key .bf', 'points', pts(kb.front))
        set('.key .plane', 'transform', planeMatrix(C, base + K.h))
        set('.key-shadow', 'transform', planeMatrix(C, base))
      }
      // axis tags
      const tag = (sel: string, x: number, y: number) => { const [a, b] = proj(C, x, y, -T); set(sel, 'transform', `translate(${a.toFixed(1)} ${b.toFixed(1)})`) }
      const o = w < 620 ? 24 : 19
      tag('.ax-l', -o, 50); tag('.ax-r', 100 + o, 50); tag('.ax-b', 50, -o); tag('.ax-t', 50, 100 + o)

      // tokens
      for (const s of sims.current.values()) {
        const g = q(`[data-body="${s.t.id}"]`) as SVGGElement | null
        if (!g) continue
        if (!s.born) {
          if (now < s.t0) { g.style.opacity = '0'; continue }
          s.born = true; g.classList.add('in'); g.style.opacity = ''
          if (still) s.f = FLOAT
        }
        if (!s.drag) {
          s.vx += ((s.t.x - s.x) * 120 - s.vx * 14) * dt; s.vy += ((s.t.y - s.y) * 120 - s.vy * 14) * dt
          s.x += s.vx * dt; s.y += s.vy * dt
        }
        // make room for whoever is being dragged
        let tox = 0, toy = 0
        if (d && !s.drag) {
          const dr = sims.current.get(d.id)
          if (dr) { const dx = s.x - dr.x, dy = s.y - dr.y, dd = Math.hypot(dx, dy) || 1; if (dd < 13) { const k = (13 - dd) * 0.55; tox = (dx / dd) * k; toy = (dy / dd) * k } }
        }
        s.ox += (tox - s.ox) * Math.min(1, dt * 12); s.oy += (toy - s.oy) * Math.min(1, dt * 12)
        const tq = quadOf(s.x, s.y)
        const ft = (s.drag ? 15 : FLOAT + (s.hot ? 3.5 : 0)) + (still ? 0 : Math.sin(now / 900 + s.ph) * 0.5)
        s.vf += ((ft - s.f) * 140 - s.vf * (s.f > ft + 30 ? 6 : 11)) * dt
        s.f += s.vf * dt
        const base = lift.current[tq]
        const sx = s.x + s.ox, sy = s.y + s.oy
        const [px, py] = proj(C, sx, sy, base)
        const [ax, ay] = proj(C, sx, sy, base + Math.max(0, s.f))
        const R = Math.max(14, Math.min(26, C.k * 3.5))
        g.querySelector('.tok')!.setAttribute('transform', `translate(${ax.toFixed(1)} ${(ay - R).toFixed(1)})`)
        g.querySelector('.face')!.setAttribute('transform', `scale(${(R / 30).toFixed(3)})`)
        g.querySelector('.tok-label')!.setAttribute('transform', `translate(${(R + 7).toFixed(1)} 0)`)
        g.querySelector('.stem')!.setAttribute('d', `M${px.toFixed(1)},${py.toFixed(1)}L${ax.toFixed(1)},${(ay - 2).toFixed(1)}`)
        const sh = g.querySelector('.shadow')!
        sh.setAttribute('transform', planeMatrix(C, base))
        sh.setAttribute('cx', sx.toFixed(2)); sh.setAttribute('cy', (100 - sy).toFixed(2))
        const spread = 2.6 + Math.max(0, s.f) * 0.12
        sh.setAttribute('r', spread.toFixed(2))
        sh.setAttribute('opacity', clamp(0.3 - Math.max(0, s.f - FLOAT) * 0.012, 0.08, 0.3).toFixed(3))
        const pin = g.querySelector('.pin')!
        pin.setAttribute('transform', planeMatrix(C, base)); pin.setAttribute('cx', sx.toFixed(2)); pin.setAttribute('cy', (100 - sy).toFixed(2))
        if (s.drag) {
          if (lastQ.current >= 0 && lastQ.current !== tq && box.current && !still) {
            const n = document.createElement('span')
            n.className = 'iso-arg'; n.textContent = '+1 argument'
            n.style.left = `${ax.toFixed(0)}px`; n.style.top = `${(ay - R * 2 - 10).toFixed(0)}px`
            box.current.appendChild(n); setTimeout(() => n.remove(), 1100)
          }
          lastQ.current = tq
          const pr = q('.proj')!
          pr.setAttribute('transform', planeMatrix(C, base))
          pr.setAttribute('d', `M${s.x.toFixed(1)},${(100 - s.y).toFixed(1)}H${tq % 2 ? 50 + GAP / 2 : 50 - GAP / 2}M${s.x.toFixed(1)},${(100 - s.y).toFixed(1)}V${tq < 2 ? 50 - GAP / 2 : 50 + GAP / 2}`)
          const r = read.current
          if (r) {
            r.style.transform = `translate3d(${(ax + R + 14).toFixed(0)}px, ${(ay - R * 1.6).toFixed(0)}px, 0)`
            if (readA.current) readA.current.textContent = `x ${Math.round(s.x)} · y ${Math.round(s.y)}`
            if (readB.current && readB.current.textContent !== quads[tq]) { readB.current.textContent = quads[tq]; flip(readB.current) }
          }
        }
      }
      // html pinned to the board
      box.current?.querySelectorAll<HTMLElement>('[data-anchor]').forEach(n => {
        const [x, y, hh] = (n.dataset.anchor || '50,50,0').split(',').map(Number)
        const [a, b] = proj(C, x, y, lift.current[quadOf(x, y)] + hh)
        n.style.transform = `translate3d(${a.toFixed(1)}px, ${b.toFixed(1)}px, 0) translate(-50%, -50%)`
      })
      // ripples: a ring that spreads on the tile where something landed
      const rp = ripples.current
      for (let i = rp.length - 1; i >= 0; i--) if (now - rp[i].t > 900) rp.splice(i, 1)
      const rings = root.querySelectorAll<SVGCircleElement>('.ripple')
      rings.forEach((n, i) => {
        const r = rp[i]
        if (!r || now < r.t) { n.setAttribute('opacity', '0'); return }
        const k = (now - r.t) / 900
        n.setAttribute('transform', planeMatrix(C, lift.current[r.q]))
        n.setAttribute('cx', r.x.toFixed(2)); n.setAttribute('cy', (100 - r.y).toFixed(2))
        n.setAttribute('r', (3 + k * 16).toFixed(2)); n.setAttribute('opacity', ((1 - k) * 0.7).toFixed(3))
      })
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); io.disconnect() }
  }, [size, fit, interactive, quads, glow, cy])

  const local = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const pmove = (e: React.PointerEvent) => {
    const p = local(e), P = ptr.current
    P.x = p.x / size.w; P.y = p.y / size.h; P.cx = p.x; P.cy = p.y; P.in = e.pointerType === 'mouse' || !!drag.current
    if (!interactive) return
    const d = drag.current
    if (d) {
      const s = sims.current.get(d.id)!
      const C = cam.current
      const [x, y] = unproj(C, p.x - d.dx, p.y - d.dy, lift.current[quadOf(s.x, s.y)])
      const nx = clamp(x, 3, 97), ny = clamp(y, 3, 97)
      s.vx = (nx - s.x) * 40; s.vy = (ny - s.y) * 40
      s.x = nx; s.y = ny
    }
  }
  const down = (id: string) => (e: React.PointerEvent<SVGGElement>) => {
    if (!interactive) return
    const s = sims.current.get(id)
    if (!s?.born) return
    e.preventDefault(); e.stopPropagation()
    const p = local(e), C = cam.current
    const [ax, ay] = proj(C, s.x, s.y, lift.current[quadOf(s.x, s.y)])
    drag.current = { id, dx: p.x - ax, dy: p.y - ay }
    s.drag = true
    ;(e.currentTarget.ownerSVGElement ?? e.currentTarget as unknown as Element).setPointerCapture?.(e.pointerId)
    box.current!.setPointerCapture(e.pointerId)
    setMode('drag')
  }
  const up = () => {
    const d = drag.current
    if (!d) return
    const s = sims.current.get(d.id)!
    s.drag = false
    s.t = { ...s.t, x: Math.round(s.x), y: Math.round(s.y) }
    s.x = s.t.x; s.y = s.t.y; s.vx = s.vy = 0; s.vf = -40
    ripples.current.push({ x: s.x, y: s.y, t: performance.now(), q: quadOf(s.x, s.y) })
    drag.current = null
    lastQ.current = -1
    setMode(ptr.current.in ? 'point' : 'idle')
    onMove?.(d.id, s.t.x, s.t.y)
    force(n => n + 1)
  }
  const burst = (cx: number, cy: number) => {
    const el = box.current
    if (!el || reducedMotion()) return
    const r = el.getBoundingClientRect()
    for (let i = 0; i < 18; i++) {
      const sp = document.createElement('i')
      sp.className = 'spark'
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4, d = 50 + Math.random() * 70
      sp.style.left = `${cx - r.left}px`; sp.style.top = `${cy - r.top}px`
      sp.style.setProperty('--dx', `${Math.cos(a) * d}px`); sp.style.setProperty('--dy', `${Math.sin(a) * d - 20}px`); sp.style.setProperty('--s', String(0.6 + Math.random() * 0.9))
      el.appendChild(sp)
      setTimeout(() => sp.remove(), 900)
    }
  }
  const hover = (id: string, on: boolean) => () => { const s = sims.current.get(id); if (s) s.hot = on ? 1 : 0 }

  return (
    <div ref={box} className={'iso' + (size.w && size.w < 620 ? ' compact' : '') + (className ? ' ' + className : '')} data-mode={mode} data-testid={testid}
      onPointerMove={pmove} onPointerUp={up} onPointerCancel={up}
      onPointerEnter={() => { if (mode === 'idle') setMode('point') }}
      onPointerLeave={() => { ptr.current.in = false; ptr.current.x = 0.5; ptr.current.y = 0.5; if (!drag.current) setMode('idle') }}>
      <svg ref={svg} width={size.w} height={size.h} viewBox={`0 0 ${size.w || 1} ${size.h || 1}`} aria-hidden="true">
        <defs>
          <pattern id="iso-dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r=".32" className="dot" /></pattern>
          <clipPath id="iso-face"><circle r="27" /></clipPath>
        </defs>
        <g className="ghosts">
          {[1, 2, 3].slice(0, ghosts).map(g => <polygon key={g} className={`ghost ghost-${g}`} />)}
          <path className="ghost gl-1" />
        </g>
        <g className="base">
          <polygon className="b-r side" /><polygon className="b-f side" />
          <polygon className="b-top" />
          <g className="b-plane">
            <path className="axis" d={`M-3,50H103M50,-3V103`} />
          </g>
        </g>
        {TILES.map(t => (
          <g key={t.q} className={`tile t${t.q}` + (glow === t.q ? ' glow' : '')}>
            <polygon className="sr side" /><polygon className="sf side" />
            <polygon className="br band" /><polygon className="bf band" />
            <polygon className="top" />
            <g className="plane">
              <rect x={t.x0 + 2.2} y={100 - t.y1 + 2.2} width={t.x1 - t.x0 - 4.4} height={t.y1 - t.y0 - 4.4} className="inset" />
              <rect x={t.x0 + 2.2} y={100 - t.y1 + 2.2} width={t.x1 - t.x0 - 4.4} height={t.y1 - t.y0 - 4.4} fill="url(#iso-dots)" />
              <text key={quads[t.q]} x={t.x1 - 4.4} y={100 - t.y0 - 4} textAnchor="end" className="qlabel">{quads[t.q].toUpperCase()}</text>
            </g>
          </g>
        ))}
        <g className="axes-top">
          <path className="ax-halo" d="M-15,50H115M50,-15V115M111,46.6 115,50 111,53.4M-11,46.6 -15,50 -11,53.4M46.6,-11 50,-15 53.4,-11M46.6,111 50,115 53.4,111" />
          <path className="ax-shaft" d="M-15,50H115M50,-15V115" />
          <path className="ax-head" d="M111,46.6 115,50 111,53.4M-11,46.6 -15,50 -11,53.4M46.6,-11 50,-15 53.4,-11M46.6,111 50,115 53.4,111" />
        </g>
        <path className="proj" />
        {keycap && (
          <a href={keycap.href} target="_blank" rel="noreferrer" className="key" data-testid={keycap.testid} aria-label={keycap.label}
            onPointerEnter={() => { key.current.hover = true }} onPointerLeave={() => { key.current.hover = false; key.current.down = false }}
            onPointerDown={() => { key.current.down = true }} onPointerUp={() => { key.current.down = false }}
            onClick={e => { burst(e.clientX, e.clientY); keycap.onPress?.() }}>
            <rect className="key-shadow" x={keycap.x - 12} y={100 - keycap.y - 10} width="26" height="26" rx="2" />
            <polygon className="sr side" /><polygon className="sf side" />
            <polygon className="br band" /><polygon className="bf band" />
            <polygon className="top" />
            <g className="plane">
              <path className="key-star" transform={`translate(${keycap.x - 6.6} ${100 - keycap.y - 2.2}) scale(.42)`} d="M0,-10 2.9,-3.9 9.5,-3.1 4.6,1.5 5.9,8.1 0,4.8 -5.9,8.1 -4.6,1.5 -9.5,-3.1 -2.9,-3.9Z" />
              <text className="key-big" x={keycap.x - 3.2} y={100 - keycap.y - 0.2}>{keycap.count != null ? fmtCount(keycap.count) : 'STAR'}</text>
              <text className="key-tx" x={keycap.x} y={100 - keycap.y + 7.4} textAnchor="middle">{keycap.count != null ? 'STARS · ADD YOURS' : 'ON GITHUB'}</text>
            </g>
          </a>
        )}
        {[0, 1, 2].map(i => <circle key={i} className="ripple" r="0" opacity="0" />)}
        {[...tokens].sort((a, b) => (a.x - a.y) - (b.x - b.y)).map(t => (
          <g key={t.id} className={'body' + (t.id === 'you' ? ' you' : '') + (t.real ? ' real' : ' anon')} data-body={t.id}
            onPointerDown={down(t.id)} onPointerEnter={hover(t.id, true)} onPointerLeave={hover(t.id, false)}>
            <circle className="shadow" r="3" />
            <circle className="pin" r=".9" />
            <path className="stem" />
            <g className="tok">
              <TokenFace t={t} />
            </g>
          </g>
        ))}
        <g className="axtags">
          {(['l', 'r', 'b', 't'] as const).map((k, i) => (
            <g key={k} className={'axtag-g ax-' + k + (onAxis ? ' clickable' : '')} onClick={onAxis} role={onAxis ? 'button' : undefined} aria-label={onAxis ? 'Try another chart' : undefined}
              tabIndex={onAxis && i === 1 ? 0 : undefined} onKeyDown={e => { if (onAxis && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onAxis() } }}>
              <AxisTag key={axes[i]} text={axes[i]} />
            </g>
          ))}
        </g>
      </svg>
      {children}
      <div className="iso-read" ref={read} aria-hidden="true"><span ref={readA} /><b ref={readB} /></div>
    </div>
  )
}

function AxisTag({ text }: { text: string }) {
  const w = Math.max(40, text.length * 6.3 + 18)
  return (
    <g className="axtag-in">
      <rect x={-w / 2} y={-10} width={w} height={20} rx={3} className="axtag-bg" />
      <text y={4} textAnchor="middle" className="axtag-tx">{text}</text>
    </g>
  )
}

/** A token is drawn at radius 30 and scaled. Real handles get their photo; archetypes get the default-avatar silhouette. */
function TokenFace({ t }: { t: Token }) {
  const src = t.kind === 'ghost' ? null : resolveAvatar({ kind: t.kind, handle: t.handle, domain: t.domain, name: t.label } as Item)
  const lw = Math.max(40, t.label.length * 6.6 + 16)
  return (
    <g>
      <g className="face">
        {t.id === 'you' && <circle r="31.5" className="pulse" />}
        <circle r="31.5" className="tok-ring" />
        <circle r="27" className="tok-bg" />
        {src
          ? <><text className="tok-ini" y="7" textAnchor="middle">{t.label.replace(/^@/, '').slice(0, 2).toUpperCase()}</text>
              <image href={src} x="-27" y="-27" width="54" height="54" clipPath="url(#iso-face)" preserveAspectRatio="xMidYMid slice" onError={e => { e.currentTarget.style.display = 'none' }} /></>
          : <GlyphArt g={t.glyph ?? 'me'} />}
      </g>
      <g className="tok-label">
        <rect x="0" y="-10" width={lw} height="20" rx="10" />
        <text x={lw / 2} y="4" textAnchor="middle">{t.label}</text>
      </g>
    </g>
  )
}

/** Line-art badges for the archetypes: drawn like the reference's isometric objects, ink with one red accent.
 *  Kept as markup strings so the same drawings can also become image data URIs for charts. */
const GLYPHS: Record<Glyph, string> = {
  thread: '<text class="gl-serif" x="-1" y="9" text-anchor="middle">1/</text><circle class="gl-red" cx="13" cy="-11" r="3"/>',
  coin: [8, 2, -4].map((y, i) => `<path d="M-12,${y} v4 a12,4.2 0 0 0 24,0 v-4" class="gl-fill"/><ellipse cx="0" cy="${y}" rx="12" ry="4.2" class="${i === 2 ? 'gl-redfill' : 'gl-fill'}"/>`).join(''),
  reply: '<path d="M-14,-11 h28 a4,4 0 0 1 4,4 v13 a4,4 0 0 1 -4,4 h-14 l-8,7 v-7 h-6 a4,4 0 0 1 -4,-4 v-13 a4,4 0 0 1 4,-4z" class="gl-fill"/>' + [-7, 0, 7].map(x => `<circle cx="${x}" cy="-1" r="2.1" class="gl-red"/>`).join(''),
  me: '<circle r="14" class="gl-fill"/><circle cx="-5" cy="-3" r="1.9" class="gl-ink"/><circle cx="5" cy="-3" r="1.9" class="gl-ink"/><path d="M-6,6 h12" class="gl-line"/><path d="M13,-14 q3,5 0,7 q-3,-2 0,-7z" class="gl-red"/>',
  box: '<path d="M0,-14 L13,-7 L13,8 L0,15 L-13,8 L-13,-7Z" class="gl-fill"/><path d="M-13,-7 L0,0 L13,-7 M0,0 V15" class="gl-line"/><path d="M-6.5,-10.5 L6.5,-3.5" class="gl-redline"/>',
  hash: '<text class="gl-mono" x="0" y="6" text-anchor="middle"><tspan class="gl-red-tx">#</tspan>47</text>',
  grid: '<rect x="-13" y="-11" width="26" height="22" rx="1.5" class="gl-fill"/><path d="M-13,-3.7 h26 M-13,3.7 h26 M-4.3,-11 v22 M4.3,-11 v22" class="gl-line thin"/><rect x="-13" y="-11" width="8.7" height="7.3" class="gl-redfill"/>',
  nft: '<path d="M0,-15 L13,-7.5 L13,7.5 L0,15 L-13,7.5 L-13,-7.5Z" class="gl-fill"/><rect x="-5" y="-5" width="10" height="10" class="gl-redfill"/>',
  bars: '<path d="M-14,12 H14" class="gl-line"/>' + [[-10, 8], [-2, 14], [6, 22]].map(([x, h], i) => `<rect x="${x}" y="${12 - h}" width="6" height="${h}" class="${i === 2 ? 'gl-redfill' : 'gl-fill'}"/>`).join(''),
  pen: '<path d="M0,-14 L9,2 L3,12 H-3 L-9,2Z" class="gl-fill"/><path d="M0,-14 V2" class="gl-line"/><circle cx="0" cy="3" r="2.4" class="gl-red"/>',
}
function GlyphArt({ g }: { g: Glyph }) {
  return <g className="gl" dangerouslySetInnerHTML={{ __html: GLYPHS[g] }} />
}
const GLYPH_CSS = '.gl-fill{fill:#fff;stroke:#0A0A0A;stroke-width:2.1;stroke-linejoin:round}.gl-redfill{fill:#E5321D;stroke:#0A0A0A;stroke-width:2.1}.gl-line{fill:none;stroke:#0A0A0A;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}.thin{stroke-width:1.4}.gl-redline{fill:none;stroke:#E5321D;stroke-width:2.6}.gl-red{fill:#E5321D}.gl-ink{fill:#0A0A0A}.gl-serif{font-family:Georgia,serif;font-style:italic;font-size:27px;fill:#0A0A0A}.gl-mono{font-family:Menlo,monospace;font-size:16px;font-weight:700;fill:#0A0A0A}.gl-red-tx{fill:#E5321D}'
const uriCache = new Map<string, string>()
/** The archetype badge as an image, for charts drawn by the real renderer. */
export function glyphUri(g: Glyph, bg = '#F3F1EB') {
  const k = g + bg
  let u = uriCache.get(k)
  if (!u) {
    u = 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -30 60 60" width="120" height="120"><style>${GLYPH_CSS}</style><rect x="-30" y="-30" width="60" height="60" fill="${bg}"/><g transform="scale(1.15)">${GLYPHS[g]}</g></svg>`)
    uriCache.set(k, u)
  }
  return u
}
export const GLYPH_NAMES: Glyph[] = ['reply', 'thread', 'coin', 'me', 'box', 'hash', 'grid', 'nft', 'bars', 'pen']

// =====================================================================================
// Stripes: the warm band from the reference. It runs edge to edge and draws itself in.
// =====================================================================================
export const STRIPES = ['#FFB72B', '#FF9220', '#F7652A', '#E33B27', '#B91F1E']
export function Stripes({ className, notches }: { className?: string; notches?: (number | string)[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('in'); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect() } }, { rootMargin: '0px 0px -6% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className={'stripes' + (className ? ' ' + className : '')} aria-hidden="true">
      {STRIPES.map((c, i) => <i key={c} style={{ background: c, ['--i' as string]: i } as CSSProperties} />)}
      {notches?.map(n => <b key={n} className="notch" style={{ left: typeof n === 'number' ? `${n}%` : n }} />)}
    </div>
  )
}

// =====================================================================================
// Dust: the speckle that rises off the stripes. Particles drift, twinkle and part around the pointer.
// =====================================================================================
export function Dust({ density = 1 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const still = reducedMotion()
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true
    type P = { x: number; y: number; ox: number; oy: number; c: number; s: number; f: number; ph: number; a: number }
    let ps: P[] = []
    const mouse = { x: -999, y: -999 }
    const seed = () => {
      const r = cv.getBoundingClientRect()
      w = r.width; h = r.height; dpr = Math.min(2, devicePixelRatio || 1)
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
      const n = Math.round((w * h) / 120 * density)
      ps = Array.from({ length: n }, () => {
        const t = Math.pow(Math.random(), 3.1) // dense at the bottom
        const y = h - t * h
        const c = t < 0.18 ? (Math.random() < 0.5 ? 2 : 1) : t < 0.5 ? (Math.random() < 0.6 ? 1 : 0) : 0
        return { x: Math.random() * w, y, ox: 0, oy: 0, c, s: Math.random() < 0.2 ? 2.2 : 1.4, f: 0.6 + Math.random() * 1.6, ph: Math.random() * 6.3, a: 0.35 + (1 - t) * 0.65 }
      })
    }
    seed()
    const ro = new ResizeObserver(seed); ro.observe(cv)
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting }); io.observe(cv)
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top }
    const leave = () => { mouse.x = mouse.y = -999 }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerleave', leave)
    const cols = ['#FFB72B', '#FF8A1E', '#EE4B26']
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (!visible) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = cols[c]
        for (const p of ps) {
          if (p.c !== c) continue
          if (!still) {
            const dx = p.x + p.ox - mouse.x, dy = p.y + p.oy - mouse.y, d2 = dx * dx + dy * dy
            if (d2 < 9000) { const d = Math.sqrt(d2) || 1, k = (1 - d / 95) * 3.2; p.ox += (dx / d) * k; p.oy += (dy / d) * k }
            p.ox *= 0.93; p.oy *= 0.93
          }
          const tw = still ? 1 : 0.55 + 0.45 * Math.sin(now / 1000 * p.f + p.ph)
          ctx.globalAlpha = p.a * tw
          ctx.fillRect(p.x + p.ox, p.y + p.oy + (still ? 0 : Math.sin(now / 2400 + p.ph) * 1.2), p.s, p.s)
        }
      }
      ctx.globalAlpha = 1
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave) }
  }, [density])
  return <canvas ref={ref} className="dust" aria-hidden="true" />
}

// =====================================================================================
// The model, drawn: three layers of a chart pulled apart. Hover and they spread further.
// =====================================================================================
const MINIS: [number, number, boolean][] = [[22, 72, false], [36, 84, false], [16, 30, false], [70, 74, true], [84, 64, true], [62, 88, true], [78, 24, false]]
export function IsoStack() {
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [w, setW] = useState(0)
  const spread = useRef({ v: 0, t: 0.55, vel: 0 })
  const yaw = useRef({ t: 0, v: 0 })
  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setW(el.getBoundingClientRect().width)); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!w) return
    const root = svg.current!
    const still = reducedMotion()
    const h = w * 0.92
    let raf = 0, last = performance.now(), on = false
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) spread.current.t = Math.max(spread.current.t, 0.55) }, { threshold: 0.3 })
    io.observe(root)
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (!on) { last = now; return }
      const dt = Math.min(0.033, (now - last) / 1000); last = now
      const S = spread.current
      const tgt = S.t + (still ? 0 : Math.sin(now / 1600) * 0.05)
      S.vel += ((tgt - S.v) * 60 - S.vel * 9) * dt; S.v += S.vel * dt
      const Y = yaw.current; Y.v += (Y.t - Y.v) * 0.06
      const C: Cam = { a: (45 + (still ? 0 : Y.v * 12)) * D, e: 30 * D, k: (w * 0.7) / 141.4, ox: w * 0.47, oy: h * 0.68 }
      const gapH = 16 + S.v * 30
      root.querySelectorAll<SVGGElement>('.layer').forEach((g, i) => {
        const hh = i * gapH
        g.querySelector('.top')!.setAttribute('points', pts(topFace(C, 0, 100, 0, 100, hh)))
        const s = sides(C, 0, 100, 0, 100, hh, hh - 4)
        g.querySelector('.sr')!.setAttribute('points', pts(s.right)); g.querySelector('.sf')!.setAttribute('points', pts(s.front))
        g.querySelector('.plane')!.setAttribute('transform', planeMatrix(C, hh))
        const [tx, ty] = proj(C, 100, 0, hh)
        g.querySelector('.ltag')!.setAttribute('transform', `translate(${(tx + 18).toFixed(1)} ${(ty - 2).toFixed(1)})`)
        g.querySelectorAll<SVGGElement>('.mini').forEach(m => {
          const x = Number(m.dataset.x), y = Number(m.dataset.y)
          const [bx, by] = proj(C, x, y, hh), [fx, fy] = proj(C, x, y, hh + 5)
          m.querySelector('.mini-stem')!.setAttribute('d', `M${bx.toFixed(1)},${by.toFixed(1)}L${fx.toFixed(1)},${fy.toFixed(1)}`)
          m.querySelector('.mini-face')!.setAttribute('transform', `translate(${fx.toFixed(1)} ${(fy - 9).toFixed(1)})`)
        })
        const [lx, ly] = proj(C, 100, 0, hh - 2)
        g.querySelector('.lline')!.setAttribute('d', `M${lx.toFixed(1)},${ly.toFixed(1)}H${(tx + 14).toFixed(1)}`)
      })
      const posts = [[0, 100], [100, 100], [0, 0], [100, 0]] as const
      root.querySelectorAll<SVGPathElement>('.post').forEach((p, i) => {
        const [x, y] = posts[i]
        const [a, b] = proj(C, x, y, -4), [c, d] = proj(C, x, y, gapH * 2 + 6)
        p.setAttribute('d', `M${a.toFixed(1)},${b.toFixed(1)}L${c.toFixed(1)},${d.toFixed(1)}`)
      })
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); io.disconnect() }
  }, [w])
  const h = w * 0.92
  const LAYERS = ['Axes', 'People', 'Style']
  return (
    <div className="iso-stack" ref={box} onPointerEnter={() => { spread.current.t = 1 }} onPointerLeave={() => { spread.current.t = 0.55; yaw.current.t = 0 }}
      onPointerMove={e => { if (e.pointerType !== 'mouse') return; const r = box.current!.getBoundingClientRect(); yaw.current.t = (e.clientX - r.left) / r.width - 0.5 }}>
      <svg ref={svg} width={w} height={h} viewBox={`0 0 ${w || 1} ${h || 1}`} aria-hidden="true">
        <defs><pattern id="stk-dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r=".32" className="dot" /></pattern><clipPath id="stk-face"><circle r="8" /></clipPath></defs>
        {[0, 1, 2, 3].map(i => <path key={i} className="post" />)}
        {LAYERS.map((name, i) => (
          <g key={name} className={'layer l' + i}>
            <polygon className="sr side" /><polygon className="sf side" />
            <polygon className="top" />
            <g className="plane">
              {i === 0 && <>
                <rect x="0" y="0" width="100" height="100" fill="url(#stk-dots)" />
                <path className="axis" d="M4,50H96M50,4V96" />
                <path className="axis arr" d="M92,47 96,50 92,53M47,8 50,4 53,8" />
              </>}
              {i === 1 && MINIS.map(([x, y], j) => <circle key={j} cx={x} cy={100 - y} r="3.2" className="mini-shadow" />)}
              {i === 2 && <>
                {STRIPES.map((c, j) => <rect key={c} x="0" y={78 + j * 4.4} width="100" height="4.4" fill={c} />)}
                <text x="6" y="16" className="stk-title">How cooked is your job?</text>
                <rect x="6" y="22" width="34" height="2.2" className="stk-line" />
              </>}
            </g>
            {i === 1 && MINIS.map(([x, y, hot], j) => (
              <g key={j} className={'mini' + (hot ? ' hot' : '')} data-x={x} data-y={y}>
                <path className="mini-stem" />
                <g className="mini-face"><circle r="9" className="mini-ring" /><g clipPath="url(#stk-face)"><circle cy="-2" r="3.4" className="mini-head" /><ellipse cy="9" rx="7" ry="5.6" className="mini-body" /></g></g>
              </g>
            ))}
            <path className="lline" />
            <g className="ltag"><rect x="0" y="-11" width="84" height="22" rx="3" /><text x="10" y="4">{String(i + 1).padStart(2, '0')}</text><text x="30" y="4" className="nm">{name}</text></g>
          </g>
        ))}
      </svg>
    </div>
  )
}

// =====================================================================================
// The "plot yourself" field under the hero copy.
// =====================================================================================
export function PlotYourself({ onAdd, done, quad }: { onAdd: (h: string) => void; done: string | null; quad?: string }) {
  const [v, setV] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const h = v.trim().replace(/^@/, '')
    if (/^[A-Za-z0-9_]{1,15}$/.test(h)) onAdd(h)
  }
  if (done) return <p className="plot-done"><i className="live" />@{done} → <b key={quad} className="plot-q">{quad}</b><span>Drag yourself if that’s wrong.</span></p>
  return (
    <form className="plot" onSubmit={submit}>
      <label htmlFor="plot-in">Plot yourself</label>
      <span className="at">@</span>
      <input id="plot-in" value={v} onChange={e => setV(e.target.value.replace(/[^A-Za-z0-9_@]/g, '').slice(0, 16))} placeholder="yourhandle" data-testid="hero-handle" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" />
      <button type="submit" aria-label="Put me on the board">↵</button>
    </form>
  )
}
