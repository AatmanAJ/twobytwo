import type { Chart, Item, Theme } from './types'
import { themes } from './themes'
import { avatarUrl, emojiUrl, initials, cellIndex } from './model'

/** A tiny framework-free scene graph. Serialised to an SVG string, or rendered by React. */
export interface SceneNode {
  t: string
  a?: Record<string, string | number | undefined>
  c?: (SceneNode | string)[]
  k?: string
}

export interface SceneOptions {
  /** draw these items as neutral placeholder people (template previews) */
  ghost?: (item: Item) => boolean
  /** Resolve an item to an image href. Return null for no image. Defaults to unavatar.io urls. */
  resolve?: (item: Item) => string | null | undefined
  /** emoji as system text (browser) or as twemoji images (server / png). */
  emoji?: 'text' | 'image'
  /** currently selected item ids (editor only) */
  selected?: string[]
  /** extra CSS (for embedded @font-face) */
  fontCss?: string
  /** draw empty-state hint */
  hint?: string
  /** prefix for svg ids, so several charts can share a page */
  idPrefix?: string
}

export const FONT = {
  serif: "'Instrument Serif', 'Times New Roman', Georgia, serif",
  sans: "'Inter Tight', 'Inter', 'Helvetica Neue', Arial, sans-serif",
  mono: "'JetBrains Mono', 'SFMono-Regular', Menlo, monospace",
}

export function canvasSize(aspect: Chart['style']['aspect']) {
  switch (aspect) {
    case '16:9': return { W: 1600, H: 900 }
    case '4:5': return { W: 1200, H: 1500 }
    case '5:4': return { W: 1500, H: 1200 }
    case '9:16': return { W: 1080, H: 1920 }
    default: return { W: 1200, H: 1200 }
  }
}

const r1 = (n: number) => Math.round(n * 10) / 10
const textWidth = (s: string, size: number, k = 0.56) => {
  let w = 0
  for (const ch of s) w += /[A-Z0-9@#%&WM]/.test(ch) ? 0.66 : /[il.,:;'|! ]/.test(ch) ? 0.3 : /[⺀-￿]/.test(ch) ? 1 : 0.55
  return w * size * (k / 0.56)
}

function wrap(text: string, size: number, maxW: number, k: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w
    if (textWidth(next, size, k) > maxW && cur) { lines.push(cur); cur = w } else cur = next
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) { const rest = lines.slice(maxLines - 1).join(' '); lines.length = maxLines - 1; lines.push(rest) }
  return lines
}

export interface Layout {
  W: number; H: number; s: number
  pad: number
  titleLines: string[]; titleSize: number; subtitleLines: string[]; subtitleSize: number
  plot: { x: number; y: number; w: number; h: number }
  footerY: number
  stripeH: number
  /** 2×2 axis tags outside the plot: tag size, gap to the frame, and whether X tags run vertically */
  tags: { outside: boolean; ls: number; h: number; gap: number; xRotated: boolean }
}

const PILL_K = 0.66
const pillW = (label: string, size: number) => textWidth(label, size, PILL_K) + size * 1.6

export function layout(chart: Chart): Layout {
  const { W, H } = canvasSize(chart.style.aspect)
  const s = Math.min(W, H) / 1200
  const theme = themes[chart.style.theme] ?? themes.paper
  const pad = 56 * s + (W > H ? 40 * s : 0)
  const serif = chart.style.font === 'serif'
  const denseK = chart.style.density === 'dense' ? 0.74 : 1
  let titleSize = (serif ? 68 : 54) * s * (W < H ? 1.1 : 1) * denseK
  const k = serif ? 0.43 : chart.style.font === 'mono' ? 0.62 : 0.55
  let titleLines = chart.title ? wrap(chart.title, titleSize, W - pad * 2, k) : []
  if (titleLines.length > 1) { titleSize *= 0.86; titleLines = wrap(chart.title, titleSize, W - pad * 2, k) }
  const subtitleSize = 24 * s * (denseK < 1 ? 0.88 : 1)
  const subtitleLines = chart.subtitle ? wrap(chart.subtitle, subtitleSize, W - pad * 2, 0.5, 2) : []
  const stripeH = theme.stripes ? 44 * s : 0
  let top = pad + (titleLines.length ? titleLines.length * titleSize * 1.02 + 8 * s : 0) + (subtitleLines.length ? subtitleLines.length * subtitleSize * 1.35 + 6 * s : 0) + (titleLines.length || subtitleLines.length ? 28 * s : 0)
  const footer = 52 * s
  let bottom = H - pad * 0.7 - footer - stripeH
  const is2x2 = chart.grid.cols === 2 && chart.grid.rows === 2
  const ls = Math.max(12, 19 * s)
  const textTags = chart.style.axisStyle === 'text'
  const tagH = textTags ? ls * 1.5 : ls * 2.1
  const gap = 12 * s
  const { x: X, y: Y } = chart.axes
  const outside = is2x2 && chart.style.axisLabels !== 'inside'
  let side = 0, xRotated = false
  if (outside) {
    // tags sit past the arrow tips: Y above and below, X left and right (sideways if they're long)
    if (Y.min || Y.max) { top += tagH + gap; bottom -= tagH + gap }
    if (X.min || X.max) {
      const tw = (l: string) => textTags ? textWidth(l, ls, 0.55) : pillW(l, ls)
      const wx = Math.max(X.min ? tw(X.min) : 0, X.max ? tw(X.max) : 0)
      xRotated = textTags || wx > Math.max(W * (W > H ? 0.15 : 0.11), tagH * 2.6)
      side = (xRotated ? tagH : wx) + gap
    }
  }
  const availW = W - pad * 2 - side * 2
  const availH = bottom - top
  const plotW = W > H ? Math.min(availW, availH * 1.9) : availW
  const plot = { x: (W - plotW) / 2, y: top, w: plotW, h: availH }
  if (!is2x2) {
    // N×M grids keep their axis labels in gutters: rotated Y on the left, X underneath
    const g = 46 * s
    plot.x += g; plot.w -= g; plot.h -= g
  }
  return { W, H, s, pad, titleLines, titleSize, subtitleLines, subtitleSize, plot, footerY: H - pad * 0.7 - footer - stripeH + footer * 0.62, stripeH, tags: { outside, ls, h: tagH, gap, xRotated } }
}
