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