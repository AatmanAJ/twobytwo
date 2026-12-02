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

export interface Rect { x: number; y: number; w: number; h: number }

/** The rectangle item centres map onto: the plot inset so avatars and names stay inside the frame. */
export function itemArea(chart: Chart, L: Layout = layout(chart)): Rect {
  const { plot, s } = L
  const half = (chart.style.avatarSize * s) / 2
  const name = chart.style.showNames && chart.style.density !== 'dense' ? Math.max(13, 17 * s * Math.min(1.35, Math.max(0.8, chart.style.avatarSize / 92))) * 1.7 : 0
  const mx = Math.min(plot.w * 0.2, half + 12 * s)
  // equal top/bottom inset keeps y=50 on the middle line, so items never cross into the wrong cell
  const bottom = Math.min(plot.h * 0.25, half + name + 10 * s)
  const top = bottom
  return { x: plot.x + mx, y: plot.y + top, w: plot.w - mx * 2, h: plot.h - top - bottom }
}
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const hitCount = (r: Rect, list: Rect[]) => list.reduce((n, o) => n + (hits(r, o) ? 1 : 0), 0)

const ringWidth = (chart: Chart, s: number) => chart.style.density === 'dense' ? Math.max(1.5, 2 * s) : Math.max(2, 3 * s * Math.min(1.5, chart.style.avatarSize / 72))
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

function itemNodes(chart: Chart, item: Item, L: Layout, theme: Theme, opts: SceneOptions, obstacles: Rect[], hardCount: number, lines: Rect[], names: SceneNode[], placed: Map<string, { x: number; y: number }>, badge?: number): SceneNode {
  const { plot, s } = L
  const A = itemArea(chart, L)
  const at0 = placed.get(item.id)
  let px = r1(at0 ? at0.x : A.x + (item.x / 100) * A.w)
  let py = r1(at0 ? at0.y : A.y + (1 - item.y / 100) * A.h)
  const size = chart.style.avatarSize * (item.size ?? 1) * s
  const half = size / 2
  const ring = item.color || (chart.style.density === 'dense' && !theme.dark ? '#FFFFFF' : theme.ring)
  const sid = (opts.idPrefix ?? '') + item.id.replace(/[^A-Za-z0-9_-]/g, '_')
  const selected = opts.selected?.includes(item.id)
  const nodes: SceneNode[] = []
  const nameSize = Math.max(13, 17 * s * Math.min(1.35, Math.max(0.8, chart.style.avatarSize / 92)))

  if (item.kind === 'text' && !item.image) {
    // sticker-style pill
    const fs = 21 * s * (item.size ?? 1) * Math.max(0.8, chart.style.avatarSize / 92)
    const w = textWidth(item.name, fs, 0.6) + fs * 1.4
    const h = fs * 2
    const at = (dx: number, dy: number): Rect => ({ x: px + dx - w / 2 - 16 * s, y: py + dy - h / 2 - 14 * s, w: w + 32 * s, h: h + 28 * s })
    const blocked = (r: Rect) => hitCount(r, obstacles) + hitCount(r, lines)
    let ox = 0, oy = 0
    if (blocked(at(0, 0))) {
      // spiral search for the nearest free spot that keeps the pill on its own side of the centre
      const cxp = plot.x + plot.w / 2, cyp = plot.y + plot.h / 2
      const inside = (r: Rect) => r.x >= plot.x && r.x + r.w <= plot.x + plot.w && r.y >= plot.y && r.y + r.h <= plot.y + plot.h
      const sameSide = (dx: number, dy: number) => ((px + dx - cxp) * (px - cxp) >= 0 ? 0 : 1) + ((py + dy - cyp) * (py - cyp) >= 0 ? 0 : 1)
      let best = Infinity
      const step = 10 * s
      for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
        const r = at(dx * step, dy * step)
        if (!inside(r)) continue
        const cost = hitCount(r, obstacles) * 100 + hitCount(r, lines) * 30 + sameSide(dx * step, dy * step) * 60 + Math.hypot(dx, dy * 1.4)
        if (cost < best) { best = cost; ox = dx * step; oy = dy * step }
      }
    }
    obstacles.push(at(ox, oy))
    px = r1(px + ox); py = r1(py + oy)
    nodes.push(
      { t: 'rect', a: { x: r1(-w / 2 + 3 * s), y: r1(-h / 2 + 4 * s), width: r1(w), height: r1(h), rx: r1(h / 2), fill: theme.dark ? '#000' : '#0B0B0B', opacity: 0.18 } },
      { t: 'rect', a: { x: r1(-w / 2), y: r1(-h / 2), width: r1(w), height: r1(h), rx: r1(h / 2), fill: item.color || theme.labelBg, stroke: theme.bg, 'stroke-width': r1(2 * s) } },
      { t: 'text', a: { x: 0, y: r1(fs * 0.36), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(fs), fill: item.color ? '#FFFFFF' : theme.labelText }, c: [item.name] },
    )
    if (selected) nodes.unshift({ t: 'rect', a: { x: r1(-w / 2 - 7 * s), y: r1(-h / 2 - 7 * s), width: r1(w + 14 * s), height: r1(h + 14 * s), rx: r1(h / 2 + 7 * s), fill: 'none', stroke: theme.accent, 'stroke-width': r1(2.5 * s), 'stroke-dasharray': `${r1(6 * s)} ${r1(4 * s)}` } })
    return { t: 'g', k: item.id, a: { 'data-item-id': item.id, transform: `translate(${px} ${py})`, class: 'tbt-item' }, c: nodes }
  }

  const clipShape = (inset: number): SceneNode => chart.style.shape === 'circle'
    ? { t: 'circle', a: { cx: 0, cy: 0, r: r1(half - inset) } }
    : { t: 'rect', a: { x: r1(-half + inset), y: r1(-half + inset), width: r1(size - inset * 2), height: r1(size - inset * 2), rx: r1(chart.style.shape === 'rounded' ? size * 0.24 : size * 0.06) } }
  const shape = (inset: number, attrs: Record<string, string | number>): SceneNode => { const n = clipShape(inset); n.a = { ...n.a, ...attrs }; return n }

  const isDense = chart.style.density === 'dense'
  const ringW = ringWidth(chart, s)
  if (selected) nodes.push(shape(-ringW - 6 * s, { fill: 'none', stroke: theme.accent, 'stroke-width': r1(2.5 * s), 'stroke-dasharray': `${r1(6 * s)} ${r1(4 * s)}` }))
  // drop shadow + ring
  const shadow = shape(-ringW, { fill: '#000', opacity: isDense ? (theme.dark ? 0.35 : 0.08) : theme.dark ? 0.45 : 0.16 })
  shadow.a = { ...shadow.a, transform: isDense ? `translate(0 ${r1(2 * s)})` : `translate(${r1(2 * s)} ${r1(5 * s)})` }
  nodes.push(shadow, shape(-ringW, { fill: ring }))

  const href = opts.resolve ? opts.resolve(item) : avatarUrl(item)
  if (opts.ghost?.(item)) {
    const hue = hash(item.id) % 360
    const fg = theme.dark ? `hsl(${hue} 8% 38%)` : `hsl(${hue} 14% 80%)`
    nodes.push(
      { t: 'clipPath', a: { id: `clip-${sid}` }, c: [clipShape(0)] },
      shape(0, { fill: theme.dark ? `hsl(${hue} 8% 22%)` : `hsl(${hue} 16% 93%)` }),
      { t: 'g', a: { 'clip-path': `url(#clip-${sid})`, fill: fg }, c: [
        { t: 'circle', a: { cx: 0, cy: r1(-size * 0.1), r: r1(size * 0.17) } },
        { t: 'circle', a: { cx: 0, cy: r1(size * 0.47), r: r1(size * 0.33) } },
      ] },
    )
  } else if (item.kind === 'emoji' && !item.image) {
    nodes.push(shape(0, { fill: theme.dark ? '#1C1C1C' : '#FFFFFF' }))
    if (opts.emoji === 'image') {
      const e = href || emojiUrl(item.emoji || '⭐')
      nodes.push({ t: 'image', a: { href: e, x: r1(-half * 0.66), y: r1(-half * 0.66), width: r1(size * 0.66), height: r1(size * 0.66) } })
    } else {
      nodes.push({ t: 'text', a: { x: 0, y: r1(size * 0.2), 'text-anchor': 'middle', 'font-size': r1(size * 0.56), 'font-family': "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif" }, c: [item.emoji || '⭐'] })
    }
  } else if (href) {
    nodes.push(
      { t: 'clipPath', a: { id: `clip-${sid}` }, c: [clipShape(0)] },
      ...fallback(item, size, theme, shape),
      { t: 'image', a: { href, x: r1(-half), y: r1(-half), width: r1(size), height: r1(size), preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#clip-${sid})` } },
    )
  } else {
    nodes.push(...fallback(item, size, theme, shape))
  }

  if (badge) {
    const br = Math.max(8 * s, size * 0.17)
    nodes.push({ t: 'g', a: { 'data-key': badge, transform: `translate(${r1(half * 0.74)} ${r1(half * 0.74)})` }, c: [
      { t: 'circle', a: { r: r1(br), fill: theme.bg, stroke: theme.text, 'stroke-width': r1(1.4 * s) } },
      { t: 'text', a: { y: r1(br * 0.38), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 700, 'font-size': r1(br * 1.1), fill: theme.text }, c: [String(badge)] },
    ] })
  }
  if (chart.style.showNames && item.name && chart.style.density !== 'dense') {
    const label = item.handle && item.name === item.handle && item.kind !== 'domain' ? '@' + item.handle : item.name
    const w = textWidth(label, nameSize, 0.58) + nameSize * 0.9
    const below = half + ringW + 5 * s + nameSize * 0.72
    const above = -(half + ringW + 5 * s + nameSize * 0.68)
    const rectAt = (ly: number): Rect => ({ x: px - w / 2, y: py + ly - nameSize * 0.82, w, h: nameSize * 1.5 })
    const hard = obstacles.slice(0, hardCount)
    const plotRect = (r: Rect) => r.y + r.h > plot.y + plot.h ? 1 : r.y < plot.y ? 1 : 0
    const cost = (ly: number) => hitCount(rectAt(ly), hard) * 4 + plotRect(rectAt(ly)) * 3 + hitCount(rectAt(ly), obstacles.slice(hardCount)) + hitCount(rectAt(ly), lines) * 2
    const ly = cost(below) <= cost(above) + 3 ? below : above
    obstacles.push(rectAt(ly))
    // names live in their own layer above every avatar, so a neighbour never hides them
    names.push({ t: 'g', k: 'n-' + item.id, a: { 'data-label-for': item.id, transform: `translate(${px} ${py})`, class: 'tbt-name' }, c: [
      { t: 'rect', a: { x: r1(-w / 2), y: r1(ly - nameSize * 0.82), width: r1(w), height: r1(nameSize * 1.5), rx: r1(nameSize * 0.75), fill: theme.bg, opacity: 0.92 } },
      { t: 'text', a: { x: 0, y: r1(ly + nameSize * 0.18), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(nameSize), fill: theme.text }, c: [label] },
    ] })
  }
  obstacles.push({ x: px - half - ringW, y: py - half - ringW, w: size + ringW * 2, h: size + ringW * 2 })
  return { t: 'g', k: item.id, a: { 'data-item-id': item.id, transform: `translate(${px} ${py})`, class: 'tbt-item' }, c: nodes }
}

/**
 * Display-only relaxation: nudges items so avatars, names, text stickers, axis tags and cell labels
 * don't overlap. Each item stays close to its true spot and inside the cell it was placed in.
 */
function relax(chart: Chart, L: Layout, hard: Rect[]): Map<string, { x: number; y: number }> {
  const { plot, s } = L
  const A = itemArea(chart, L)
  const nameSize = Math.max(13, 17 * s * Math.min(1.35, Math.max(0.8, chart.style.avatarSize / 92)))
  const ringW = ringWidth(chart, s)
  const gap = 8 * s
  const cw = plot.w / chart.grid.cols, ch = plot.h / chart.grid.rows
  const nodes = chart.items.map(it => {
    const ax = A.x + (it.x / 100) * A.w, ay = A.y + (1 - it.y / 100) * A.h
    let w: number, h: number, top: number
    if (it.kind === 'text' && !it.image) {
      const fs = 21 * s * (it.size ?? 1) * Math.max(0.8, chart.style.avatarSize / 92)
      w = textWidth(it.name, fs, 0.6) + fs * 1.4; h = fs * 2; top = -h / 2
    } else {
      const size = chart.style.avatarSize * (it.size ?? 1) * s + ringW * 2
      const label = it.handle && it.name === it.handle && it.kind !== 'domain' ? '@' + it.handle : it.name
      const nw = chart.style.showNames && it.name && chart.style.density !== 'dense' ? textWidth(label, nameSize, 0.58) + nameSize * 0.9 : 0
      w = Math.max(size, nw); top = -size / 2; h = size + (nw ? nameSize * 1.55 + 5 * s : 0)
    }
    const col = Math.min(chart.grid.cols - 1, Math.max(0, Math.floor((ax - plot.x) / cw)))
    const row = Math.min(chart.grid.rows - 1, Math.max(0, Math.floor((ay - plot.y) / ch)))
    const maxD = Math.max(w, h) * 0.9
    return { id: it.id, ax, ay, x: ax, y: ay, w, h, top, col, row, maxD }
  })
  const vLines = Array.from({ length: chart.grid.cols - 1 }, (_, i) => plot.x + (i + 1) * cw)
  const hLines = Array.from({ length: chart.grid.rows - 1 }, (_, i) => plot.y + (i + 1) * ch)
  const rect = (n: typeof nodes[number]): Rect => ({ x: n.x - n.w / 2 - gap / 2, y: n.y + n.top - gap / 2, w: n.w + gap, h: n.h + gap })
  const push = (r: Rect, o: Rect): [number, number] | null => {
    const ox = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x)
    const oy = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y)
    if (ox <= 0 || oy <= 0) return null
    const cx = r.x + r.w / 2 - (o.x + o.w / 2), cy = r.y + r.h / 2 - (o.y + o.h / 2)
    return ox < oy ? [cx >= 0 ? ox : -ox, 0] : [0, cy >= 0 ? oy : -oy]
  }
  for (let iter = 0; iter < 200; iter++) {
    let moved = false
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      for (const o of hard) { const p = push(rect(a), o); if (p) { a.x += p[0] * 0.6; a.y += p[1] * 0.6; moved = true } }
      // keep footprints off the axis / grid lines so nothing straddles a line
      const r = rect(a)
      for (const X of vLines) if (r.x < X && X < r.x + r.w) { a.x += (a.x >= X ? X - r.x : X - (r.x + r.w)) * 0.5; moved = true }
      for (const Y of hLines) if (r.y < Y && Y < r.y + r.h) { const c = r.y + r.h / 2; a.y += (c >= Y ? Y - r.y : Y - (r.y + r.h)) * 0.5; moved = true }
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]
        const p = push(rect(a), rect(b))
        if (!p) continue
        // push along the line between centres (so clamped items can slide sideways), as far as the overlap
        const mag = Math.hypot(p[0], p[1])
        let vx = a.x - b.x, vy = (a.y + a.top + a.h / 2) - (b.y + b.top + b.h / 2)
        const vl = Math.hypot(vx, vy) || 1
        if (Math.hypot(vx, vy) < 1e-3) { vx = 1; vy = 0.3 }
        a.x += (vx / vl) * mag * 0.3; a.y += (vy / vl) * mag * 0.3; b.x -= (vx / vl) * mag * 0.3; b.y -= (vy / vl) * mag * 0.3
        moved = true
      }
    }
    for (const n of nodes) {
      const dx = n.x - n.ax, dy = n.y - n.ay, d = Math.hypot(dx, dy)
      if (d > n.maxD) { n.x = n.ax + (dx / d) * n.maxD; n.y = n.ay + (dy / d) * n.maxD }
      const x0 = plot.x + n.col * cw + 2, x1 = plot.x + (n.col + 1) * cw - 2, y0 = plot.y + n.row * ch + 2, y1 = plot.y + (n.row + 1) * ch - 2
      n.x = Math.min(x1, Math.max(x0, n.x)); n.y = Math.min(y1, Math.max(y0, n.y))
      n.x = Math.min(plot.x + plot.w - n.w / 2, Math.max(plot.x + n.w / 2, n.x))
      n.y = Math.min(plot.y + plot.h - n.h - n.top, Math.max(plot.y - n.top, n.y))
    }
    if (!moved) break
  }
  return new Map(nodes.map(n => [n.id, { x: n.x, y: n.y }]))
}

/**
 * Dense mode: names sit beside their avatar (below, right, left, above or diagonal), pushed further out
 * with a leader line when it's crowded. A name that still can't fit gets a numbered badge and a key entry.
 */
function denseLabels(chart: Chart, L: Layout, theme: Theme, spots: Map<string, { x: number; y: number }>, hard: Rect[], lines: Rect[]) {
  const { plot, s } = L
  const ringW = ringWidth(chart, s)
  const ns = Math.max(11, Math.min(22, chart.style.avatarSize * s * 0.31))
  const A = itemArea(chart, L)
  const pos = (it: Item) => { const p = spots.get(it.id); return { x: r1(p ? p.x : A.x + (it.x / 100) * A.w), y: r1(p ? p.y : A.y + (1 - it.y / 100) * A.h) } }
  const obst: Rect[] = [...hard]
  for (const it of chart.items) {
    const { x, y } = pos(it)
    if (it.kind === 'text' && !it.image) {
      const fs = 21 * s * (it.size ?? 1) * Math.max(0.8, chart.style.avatarSize / 92)
      const w = textWidth(it.name, fs, 0.6) + fs * 1.4
      obst.push({ x: x - w / 2, y: y - fs, w, h: fs * 2 })
    } else {
      const r = (chart.style.avatarSize * (it.size ?? 1) * s) / 2 + ringW
      obst.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 })
    }
  }
  const names: SceneNode[] = [], leaders: SceneNode[] = []
  const badges = new Map<string, number>()
  const key: { n: number; label: string; id: string }[] = []
  const inside = (r: Rect) => r.x >= plot.x + 2 && r.x + r.w <= plot.x + plot.w - 2 && r.y >= plot.y + 2 && r.y + r.h <= plot.y + plot.h - 2
  // crowded items choose first, so they get the close spots
  const people = chart.items.filter(it => !(it.kind === 'text' && !it.image) && it.name)
  const crowd = new Map(people.map(it => { const p = pos(it); return [it.id, people.reduce((n, o) => { const q = pos(o); return n + (Math.hypot(q.x - p.x, q.y - p.y) < chart.style.avatarSize * s * 2.2 ? 1 : 0) }, 0)] }))
  const order = [...people].sort((a, b) => crowd.get(b.id)! - crowd.get(a.id)! || pos(a).y - pos(b).y || pos(a).x - pos(b).x)
  for (const it of order) {
    // no @ in a crowd: shorter names fit beside more avatars and read cleaner
    const label = it.name.replace(/^@/, '')
    const { x: px, y: py } = pos(it)
    const r = (chart.style.avatarSize * (it.size ?? 1) * s) / 2 + ringW
    const w = textWidth(label, ns, 0.56) + 4 * s, h = ns * 1.3
    const g = 4 * s
    let best: { rect: Rect; cost: number; far: boolean } | null = null
    for (let k = 0; k <= 6; k++) {
      const d = k * ns * 0.6
      const c = r * 0.72
      const cands: [Rect, number][] = [
        [{ x: px - w / 2, y: py + r + g + d * 0.8, w, h }, 0],
        [{ x: px + r + g + d, y: py - h / 2, w, h }, 1],
        [{ x: px - r - g - d - w, y: py - h / 2, w, h }, 1.4],
        [{ x: px - w / 2, y: py - r - g - h - d * 0.8, w, h }, 2],
        [{ x: px + c + d * 0.7, y: py + c + d * 0.7, w, h }, 3],
        [{ x: px + c + d * 0.7, y: py - c - h - d * 0.7, w, h }, 3],
        [{ x: px - c - w - d * 0.7, y: py + c + d * 0.7, w, h }, 3.3],
        [{ x: px - c - w - d * 0.7, y: py - c - h - d * 0.7, w, h }, 3.3],
      ]
      for (const [rect, pen] of cands) {
        if (!inside(rect)) continue
        const hitsN = hitCount(rect, obst)
        if (hitsN) continue
        const cost = k * 6 + pen + hitCount(rect, lines) * 4
        if (!best || cost < best.cost) best = { rect, cost, far: k >= 2 }
      }
      if (best && best.cost < (k + 1) * 6) break
    }
    if (!best) {
      const n = key.length + 1
      badges.set(it.id, n)
      key.push({ n, label, id: it.id })
      continue
    }
    const R = best.rect
    obst.push(R)
    const cxr = R.x + R.w / 2, cyr = R.y + R.h / 2
    if (best.far) {
      // leader from the avatar edge to the nearest point of the name
      const tx = Math.min(R.x + R.w, Math.max(R.x, px)), ty = Math.min(R.y + R.h, Math.max(R.y, py))
      const dx = tx - px, dy = ty - py, dl = Math.hypot(dx, dy) || 1
      if (dl > r + 3 * s) leaders.push({ t: 'path', k: 'ld-' + it.id, a: { d: `M${r1(px + (dx / dl) * r)} ${r1(py + (dy / dl) * r)} L${r1(tx)} ${r1(ty)}`, stroke: theme.muted, 'stroke-width': r1(1 * s), opacity: 0.45 } })
    }
    names.push({ t: 'g', k: 'n-' + it.id, a: { 'data-label-for': it.id, class: 'tbt-name' }, c: [
      { t: 'text', a: { x: r1(cxr), y: r1(cyr + ns * 0.35), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(ns), fill: theme.text, stroke: theme.bg, 'stroke-width': r1(ns * 0.22), 'stroke-opacity': 0.85, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, c: [label] },
    ] })
  }
  return { names, leaders, badges, key }
}

/** Placeholder under a photo (and when there is none): a quiet tinted disc with initials, not a loud colour blob. */