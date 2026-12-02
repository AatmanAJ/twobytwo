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
function fallback(item: Item, size: number, theme: Theme, shape: (inset: number, a: Record<string, string | number>) => SceneNode): SceneNode[] {
  const hue = hash(item.handle || item.domain || item.name) % 360
  const bg = item.color || (theme.dark ? `hsl(${hue} 16% 19%)` : `hsl(${hue} 38% 91%)`)
  const fg = item.color ? '#FFFFFF' : theme.dark ? `hsl(${hue} 32% 74%)` : `hsl(${hue} 34% 34%)`
  return [
    shape(0, { fill: bg }),
    { t: 'text', a: { x: 0, y: r1(size * 0.125), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(size * 0.34), 'letter-spacing': r1(size * 0.01), fill: fg }, c: [initials(item.name)] },
  ]
}

function pill(x: number, y: number, label: string, size: number, theme: Theme, anchor: 'start' | 'middle' | 'end', key: string, rotate: 0 | 90 | -90 = 0, text?: { color: string }): { node: SceneNode; rect: Rect } {
  const w = text ? textWidth(label, size, 0.55) : pillW(label, size)
  const h = size * (text ? 1.5 : 2.1)
  const left = anchor === 'start' ? 0 : anchor === 'end' ? -w : -w / 2
  const node: SceneNode = text ? {
    t: 'g', k: key, a: { 'data-axis': key, transform: `translate(${r1(x)} ${r1(y)})${rotate ? ` rotate(${rotate})` : ''}` },
    c: [{ t: 'text', a: { x: r1(left + w / 2), y: r1(size * 0.36), 'text-anchor': 'middle', 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(size), fill: text.color }, c: [label] }],
  } : {
    t: 'g', k: key, a: { 'data-axis': key, transform: `translate(${r1(x)} ${r1(y)})${rotate ? ` rotate(${rotate})` : ''}` },
    c: [
      { t: 'rect', a: { x: r1(left), y: r1(-h / 2), width: r1(w), height: r1(h), rx: r1(h * 0.18), fill: theme.labelBg } },
      { t: 'text', a: { x: r1(left + w / 2), y: r1(size * 0.36), 'text-anchor': 'middle', 'font-family': FONT.mono, 'font-weight': 600, 'font-size': r1(size), 'letter-spacing': r1(size * 0.02), fill: theme.labelText }, c: [label] },
    ],
  }
  const rect = rotate === -90 ? { x: x - h / 2, y: y - (left + w), w: h, h: w } : rotate === 90 ? { x: x - h / 2, y: y + left, w: h, h: w } : { x: x + left, y: y - h / 2, w, h }
  return { node, rect }
}

export function buildScene(chart: Chart, opts: SceneOptions = {}): SceneNode {
  const P = (opts.idPrefix ?? '') + 'tbt-'
  const theme = themes[chart.style.theme] ?? themes.paper
  const L = layout(chart)
  const { W, H, s, plot, pad } = L
  const titleFont = chart.style.font === 'serif' ? FONT.serif : chart.style.font === 'mono' ? FONT.mono : FONT.sans
  const titleWeight = chart.style.font === 'serif' ? 400 : 700
  const defs: SceneNode[] = []
  const body: SceneNode[] = []
  const obstacles: Rect[] = []

  if (opts.fontCss) defs.push({ t: 'style', c: [opts.fontCss] })
  // background patterns
  const pat = theme.pattern ?? 'none'
  if (pat !== 'none') {
    const g = 24 * s
    defs.push({
      t: 'pattern', a: { id: P + 'pat', width: r1(g), height: r1(g), patternUnits: 'userSpaceOnUse' },
      c: [pat === 'dots'
        ? { t: 'circle', a: { cx: r1(g / 2), cy: r1(g / 2), r: r1(1.1 * s), fill: theme.grid } }
        : pat === 'lines'
          ? { t: 'path', a: { d: `M0 ${r1(g)} H${r1(g)}`, stroke: theme.grid, 'stroke-width': r1(1.2 * s) } }
          : { t: 'path', a: { d: `M${r1(g)} 0 V${r1(g)} M0 ${r1(g)} H${r1(g)}`, stroke: theme.grid, 'stroke-width': r1(1 * s), fill: 'none' } }],
    })
  }

  body.push({ t: 'rect', k: 'bg', a: { x: 0, y: 0, width: W, height: H, fill: theme.bg } })

  // header
  let y = pad
  const head: SceneNode[] = []
  L.titleLines.forEach((line, i) => {
    head.push({ t: 'text', k: 'title' + i, a: { x: r1(pad), y: r1(y + L.titleSize * 0.82 + i * L.titleSize * 1.02), 'font-family': titleFont, 'font-weight': titleWeight, 'font-size': r1(L.titleSize), 'letter-spacing': r1(L.titleSize * -0.018), fill: theme.text }, c: [line] })
  })
  y += L.titleLines.length * L.titleSize * 1.02 + 8 * s
  L.subtitleLines.forEach((line, i) => {
    head.push({ t: 'text', k: 'sub' + i, a: { x: r1(pad), y: r1(y + L.subtitleSize + i * L.subtitleSize * 1.35), 'font-family': FONT.sans, 'font-size': r1(L.subtitleSize), fill: theme.muted }, c: [line] })
  })
  if (head.length) body.push({ t: 'g', k: 'header', a: { 'data-part': 'header' }, c: head })

  // plot frame
  const { cols, rows } = chart.grid
  const cw = plot.w / cols, ch = plot.h / rows
  const plotNodes: SceneNode[] = []
  const radius = 14 * s
  plotNodes.push({ t: 'clipPath', a: { id: P + 'plot' }, c: [{ t: 'rect', a: { x: r1(plot.x), y: r1(plot.y), width: r1(plot.w), height: r1(plot.h), rx: r1(radius) } }] })
  const tintOn = chart.style.quadrantTint && cols === 2 && rows === 2
  const cellsG: SceneNode[] = []
  const A0 = itemArea(chart, L)
  const predicted: Rect[] = chart.items.map(it => {
    const sz = chart.style.avatarSize * (it.size ?? 1) * s
    const x = A0.x + (it.x / 100) * A0.w, y = A0.y + (1 - it.y / 100) * A0.h
    return { x: x - sz / 2 - 4 * s, y: y - sz / 2 - 4 * s, w: sz + 8 * s, h: sz + 8 * s + (chart.style.showNames ? 30 * s : 0) }
  })
  const cellLabels: SceneNode[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c
    const tint = tintOn ? theme.tints[i] : theme.tints[0] === theme.bg ? theme.bg : (r + c) % 2 ? theme.tints[1] : theme.tints[0]
    const cell: SceneNode[] = [{ t: 'rect', a: { x: r1(plot.x + c * cw), y: r1(plot.y + r * ch), width: r1(cw), height: r1(ch), fill: tint } }]
    const label = chart.cells?.[i]
    if (label) {
      const fs = Math.max(12, 18 * s)
      const is2x2 = cols === 2 && rows === 2
      const up0 = label.toUpperCase()
      const tw0 = textWidth(up0, fs, 0.62) + up0.length * fs * 0.08
      // corners of the cell, outer corner first for quadrants; pick the first that no avatar covers
      const corners: [boolean, boolean][] = is2x2 ? [[c === 1, r === 1], [c === 0, r === 1], [c === 1, r === 0]] : [[false, false], [true, false], [false, true], [true, true]]
      const rectFor = ([rt, bt]: [boolean, boolean]): Rect => {
        const lx = rt ? plot.x + (c + 1) * cw - 18 * s : plot.x + c * cw + 18 * s
        const ly = bt ? plot.y + (r + 1) * ch - 18 * s : plot.y + r * ch + 18 * s + fs
        return { x: (rt ? lx - tw0 : lx) - 6 * s, y: ly - fs - 4 * s, w: tw0 + 12 * s, h: fs * 1.3 + 8 * s }
      }
      const pick = corners[0] // fixed corner: consistent beats clever; the chip keeps it readable over avatars
      void rectFor; void predicted
      const right = pick[0]
      const bottom = pick[1]
      const lx = right ? plot.x + (c + 1) * cw - 18 * s : plot.x + c * cw + 18 * s
      const ly = bottom ? plot.y + (r + 1) * ch - 18 * s : plot.y + r * ch + 18 * s + fs
      const up = label.toUpperCase()
      const tw = textWidth(up, fs, 0.62) + up.length * fs * 0.08
      const rx = right ? lx - tw : lx
      obstacles.push({ x: rx - 6 * s, y: ly - fs - 4 * s, w: tw + 12 * s, h: fs * 1.3 + 8 * s })
      cellLabels.push({ t: 'g', k: 'cl' + i, c: [
        { t: 'rect', a: { x: r1(rx - 6 * s), y: r1(ly - fs * 1.05), width: r1(tw + 12 * s), height: r1(fs * 1.5), rx: r1(4 * s), fill: tint, opacity: 0.88 } },
        { t: 'text', a: { x: r1(lx), y: r1(ly), 'text-anchor': right ? 'end' : 'start', 'font-family': FONT.mono, 'font-weight': 600, 'font-size': r1(fs), 'letter-spacing': r1(fs * 0.08), fill: theme.text, opacity: 0.62 }, c: [up] },
      ] })
    }
    cellsG.push({ t: 'g', k: 'cell' + i, a: label != null && chart.cells ? { 'data-cell': i } : {}, c: cell })
  }
  if (theme.plotGradient) {
    defs.push({ t: 'linearGradient', a: { id: P + 'pg', x1: 0, y1: 0, x2: 0, y2: 1 }, c: [{ t: 'stop', a: { offset: 0, 'stop-color': theme.plotGradient[0] } }, { t: 'stop', a: { offset: 1, 'stop-color': theme.plotGradient[1] } }] })
    cellsG.push({ t: 'rect', k: 'pg', a: { x: r1(plot.x), y: r1(plot.y), width: r1(plot.w), height: r1(plot.h), fill: 'url(#' + P + 'pg)', opacity: tintOn && new Set(theme.tints).size > 1 ? 0.6 : 1 } })
  }
  plotNodes.push({ t: 'g', k: 'cells', a: { 'clip-path': 'url(#' + P + 'plot)' }, c: [...cellsG, ...(pat !== 'none' ? [{ t: 'rect', a: { x: r1(plot.x), y: r1(plot.y), width: r1(plot.w), height: r1(plot.h), fill: 'url(#' + P + 'pat)' } }] : [])] })
  // grid lines between cells (for non 2x2)
  const lines: SceneNode[] = []
  const guides = chart.style.guides
  if (guides && cols === 2 && rows === 2) {
    for (const f of [0.25, 0.75]) {
      lines.push({ t: 'path', a: { d: `M${r1(plot.x + plot.w * f)} ${r1(plot.y)} V${r1(plot.y + plot.h)}`, stroke: theme.grid, 'stroke-width': r1(1.2 * s) } })
      lines.push({ t: 'path', a: { d: `M${r1(plot.x)} ${r1(plot.y + plot.h * f)} H${r1(plot.x + plot.w)}`, stroke: theme.grid, 'stroke-width': r1(1.2 * s) } })
    }
  }
  if (!(cols === 2 && rows === 2)) {
    for (let c = 1; c < cols; c++) lines.push({ t: 'path', a: { d: `M${r1(plot.x + c * cw)} ${r1(plot.y)} V${r1(plot.y + plot.h)}`, stroke: theme.axis, 'stroke-width': r1(1.5 * s), opacity: 0.35 } })
    for (let r = 1; r < rows; r++) lines.push({ t: 'path', a: { d: `M${r1(plot.x)} ${r1(plot.y + r * ch)} H${r1(plot.x + plot.w)}`, stroke: theme.axis, 'stroke-width': r1(1.5 * s), opacity: 0.35 } })
  }
  plotNodes.push({ t: 'rect', k: 'frame', a: { x: r1(plot.x), y: r1(plot.y), width: r1(plot.w), height: r1(plot.h), rx: r1(radius), fill: 'none', stroke: guides ? theme.grid : theme.axis, 'stroke-width': r1(1.5 * s), opacity: guides ? 1 : 0.22, 'stroke-dasharray': guides ? undefined : `${r1(5 * s)} ${r1(5 * s)}` } })
  if (lines.length) plotNodes.push({ t: 'g', k: 'gridlines', c: lines })

  // the cross axes
  const cx = plot.x + plot.w / 2, cy = plot.y + plot.h / 2
  const axisLines: Rect[] = cols === 2 && rows === 2 ? [{ x: cx - 3 * s, y: plot.y, w: 6 * s, h: plot.h }, { x: plot.x, y: cy - 3 * s, w: plot.w, h: 6 * s }] : []
  const aw = 3 * s
  const inset = (L.tags.outside ? 8 : 22) * s
  // guides mode: thin dashed centre lines edge to edge, like the classic dense creator charts
  const dash = guides ? { 'stroke-dasharray': `${r1(6 * s)} ${r1(6 * s)}`, 'stroke-linecap': 'butt' } : { 'stroke-linecap': 'round' }
  const lw = guides ? 1.6 * s : aw
  const ins = guides && !chart.style.arrows ? 0 : inset
  const axes: SceneNode[] = [
    { t: 'path', a: { d: `M${r1(plot.x + ins)} ${r1(cy)} H${r1(plot.x + plot.w - ins)}`, stroke: theme.axis, 'stroke-width': r1(lw), ...dash } },
    { t: 'path', a: { d: `M${r1(cx)} ${r1(plot.y + ins)} V${r1(plot.y + plot.h - ins)}`, stroke: theme.axis, 'stroke-width': r1(lw), ...dash } },
  ]
  if (chart.style.arrows) {
    const a = 14 * s
    const tri = (x: number, y: number, dx: number, dy: number) => {
      const px = -dy, py = dx
      return `M${r1(x + dx * a)} ${r1(y + dy * a)} L${r1(x + px * a * 0.62)} ${r1(y + py * a * 0.62)} L${r1(x - px * a * 0.62)} ${r1(y - py * a * 0.62)} Z`
    }
    axes.push({ t: 'path', a: { d: [tri(plot.x + plot.w - inset, cy, 1, 0), tri(plot.x + inset, cy, -1, 0), tri(cx, plot.y + inset, 0, -1), tri(cx, plot.y + plot.h - inset, 0, 1)].join(' '), fill: theme.axis } })
  }
  const showAxes = cols === 2 && rows === 2 || cols % 2 === 1 || rows % 2 === 1
  if (showAxes && (cols === 2 && rows === 2)) plotNodes.push({ t: 'g', k: 'axes', a: { 'data-part': 'axes' }, c: axes })

  // axis end labels
  const ls = L.tags.ls
  const off = inset + 26 * s
  const placed: { node: SceneNode; rect: Rect }[] = []
  const { x: X, y: Y } = chart.axes
  const tx = (c?: string) => chart.style.axisStyle === 'text' ? { color: c ?? theme.muted } : undefined
  if (L.tags.outside) {
    const { h: th, gap } = L.tags
    if (Y.max) placed.push(pill(cx, plot.y - gap - th / 2, Y.max, ls, theme, 'middle', 'y-max', 0, tx(theme.good ?? (theme.dark ? '#5FD38D' : '#14A06F'))))
    if (Y.min) placed.push(pill(cx, plot.y + plot.h + gap + th / 2, Y.min, ls, theme, 'middle', 'y-min', 0, tx(theme.bad ?? (theme.dark ? '#F07B6E' : '#D62F1F'))))
    if (L.tags.xRotated) {
      if (X.min) placed.push(pill(plot.x - gap - th / 2, cy, X.min, ls, theme, 'middle', 'x-min', -90, tx()))
      if (X.max) placed.push(pill(plot.x + plot.w + gap + th / 2, cy, X.max, ls, theme, 'middle', 'x-max', 90, tx()))
    } else {
      if (X.min) placed.push(pill(plot.x - gap, cy, X.min, ls, theme, 'end', 'x-min', 0, tx()))
      if (X.max) placed.push(pill(plot.x + plot.w + gap, cy, X.max, ls, theme, 'start', 'x-max', 0, tx()))
    }
  } else if (cols === 2 && rows === 2) {
    if (X.min) placed.push(pill(plot.x + off, cy - ls * 2.3, X.min, ls, theme, 'start', 'x-min', 0, tx()))
    if (X.max) placed.push(pill(plot.x + plot.w - off, cy - ls * 2.3, X.max, ls, theme, 'end', 'x-max', 0, tx()))
    if (Y.max) placed.push(pill(cx, plot.y + off, Y.max, ls, theme, 'middle', 'y-max', 0, tx(theme.good ?? (theme.dark ? '#5FD38D' : '#14A06F'))))
    if (Y.min) placed.push(pill(cx, plot.y + plot.h - off, Y.min, ls, theme, 'middle', 'y-min', 0, tx(theme.bad ?? (theme.dark ? '#F07B6E' : '#D62F1F'))))
  } else {
    const gy = plot.y + plot.h + 24 * s, gx = plot.x - 24 * s
    const ls2 = ls
    if (X.min) placed.push(pill(plot.x, gy, '← ' + X.min, ls2, theme, 'start', 'x-min'))
    if (X.max) placed.push(pill(plot.x + plot.w, gy, X.max + ' →', ls2, theme, 'end', 'x-max'))
    if (Y.max) placed.push(pill(gx, plot.y, Y.max + ' →', ls2, theme, 'end', 'y-max', -90))
    if (Y.min) placed.push(pill(gx, plot.y + plot.h, '← ' + Y.min, ls2, theme, 'start', 'y-min', -90))
  }
  const labels = placed.map(p => p.node)
  obstacles.push(...placed.map(p => p.rect))
  if (labels.length) plotNodes.push({ t: 'g', k: 'labels', c: labels })
  body.push({ t: 'g', k: 'plot', a: { 'data-part': 'plot' }, c: plotNodes })

  if (!chart.items.length && opts.hint) {
    body.push({ t: 'text', k: 'hint', a: { x: r1(cx), y: r1(cy + plot.h * 0.22), 'text-anchor': 'middle', 'font-family': FONT.serif, 'font-style': 'italic', 'font-size': r1(30 * s), fill: theme.muted }, c: [opts.hint] })
  }

  // items, sorted so larger ones sit behind
  const order = [...chart.items].sort((a, b) => (b.size ?? 1) - (a.size ?? 1))
  if (cellLabels.length) body.push({ t: 'g', k: 'cell-labels', a: { 'data-part': 'cell-labels' }, c: cellLabels })
  const names: SceneNode[] = []
  const hardCount = obstacles.length
  const spots = relax(chart, L, obstacles.slice(0, hardCount))
  const dense = chart.style.density === 'dense' && chart.style.showNames ? denseLabels(chart, L, theme, spots, obstacles.slice(0, hardCount), axisLines) : null
  if (dense?.leaders.length) body.push({ t: 'g', k: 'leaders', a: { 'data-part': 'leaders' }, c: dense.leaders })
  body.push({ t: 'g', k: 'items', a: { 'data-part': 'items' }, c: order.map(it => itemNodes(chart, it, L, theme, opts, obstacles, hardCount, axisLines, names, spots, dense?.badges.get(it.id))) })
  if (dense) names.push(...dense.names)
  if (names.length) body.push({ t: 'g', k: 'names', a: { 'data-part': 'names' }, c: names })

  // footer
  const foot: SceneNode[] = []
  const fs = 19 * s
  if (chart.credit) foot.push({ t: 'text', k: 'credit', a: { x: r1(pad), y: r1(L.footerY), 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(fs), fill: theme.text }, c: [chart.credit] })
  let keyX = pad + (chart.credit ? textWidth(chart.credit, fs, 0.56) + 36 * s : 0)
  if (dense?.key.length) {
    // names that couldn't fit next to their avatar get a number and a line in the key
    const ks = fs * 0.74
    const maxX = W - pad - (chart.style.watermark ? 190 * s : 0)
    const kn: SceneNode[] = [{ t: 'text', a: { x: r1(keyX), y: r1(L.footerY), 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(ks), fill: theme.muted }, c: ['Key'] }]
    keyX += textWidth('Key', ks, 0.56) + 18 * s
    let shown = 0
    for (const k of dense.key) {
      const name = k.label.replace(/^@/, '')
      const w = textWidth(`${k.n} ${name}`, ks, 0.56) + 22 * s
      if (keyX + w > maxX - (shown < dense.key.length - 1 ? 60 * s : 0)) break
      kn.push({ t: 'text', a: { x: r1(keyX), y: r1(L.footerY), 'font-family': FONT.sans, 'font-weight': 600, 'font-size': r1(ks), fill: theme.text }, c: [{ t: 'tspan', a: { 'font-weight': 500, fill: theme.muted }, c: [String(k.n)] }, { t: 'tspan', a: { dx: r1(ks * 0.4) }, c: [name] }] })
      keyX += w; shown++
    }
    if (shown < dense.key.length) kn.push({ t: 'text', a: { x: r1(keyX), y: r1(L.footerY), 'font-family': FONT.sans, 'font-size': r1(ks), fill: theme.muted }, c: [`+${dense.key.length - shown} more`] })
    foot.push({ t: 'g', k: 'key', a: { 'data-part': 'key' }, c: kn })
  }
  if (chart.style.watermark) {
    const wmText = 'TWOBYTWO'
    const wfs = fs * 0.86
    const tw = textWidth(wmText, wfs, 0.62) + wmText.length * wfs * 0.12
    const bars = ['#FDB833', '#F7882F', '#EE5522', '#D62F1F', '#A81F16']
    const bw = 5 * s, bh = wfs * 1.05, bx = W - pad - tw - 10 * s - bars.length * bw
    foot.push({ t: 'g', k: 'wm', a: { 'data-part': 'watermark' }, c: [
      ...bars.map((col, i) => ({ t: 'rect', a: { x: r1(bx + i * bw), y: r1(L.footerY - bh * 0.86), width: r1(bw + 0.4), height: r1(bh), fill: col } })),
      { t: 'text', a: { x: r1(W - pad), y: r1(L.footerY), 'text-anchor': 'end', 'font-family': FONT.mono, 'font-weight': 600, 'font-size': r1(wfs), 'letter-spacing': r1(wfs * 0.12), fill: theme.text }, c: [wmText] },
    ] })
  }
  if (foot.length) body.push({ t: 'g', k: 'footer', a: { 'data-part': 'footer' }, c: foot })

  if (theme.stripes) {
    const n = theme.stripes.length
    const sh = L.stripeH / n
    body.push({ t: 'g', k: 'stripes', a: { 'data-part': 'stripes' }, c: theme.stripes.map((col, i) => ({ t: 'rect', a: { x: 0, y: r1(H - L.stripeH + i * sh), width: W, height: r1(sh + 0.5), fill: col } })) })
  }

  return {
    t: 'svg',
    a: { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'data-theme': theme.id, 'font-family': FONT.sans },
    c: [{ t: 'defs', k: 'defs', c: defs }, ...body],
  }
}

const escMap: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (s: string) => s.replace(/[&<>"']/g, c => escMap[c])

export function serialize(n: SceneNode | string): string {
  if (typeof n === 'string') return esc(n)
  const attrs = Object.entries(n.a ?? {}).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => ` ${k}="${esc(String(v))}"`).join('')
  if (n.t === 'style') return `<style>${(n.c ?? []).join('')}</style>`
  const kids = (n.c ?? []).map(serialize).join('')
  return kids || n.t === 'g' ? `<${n.t}${attrs}>${kids}</${n.t}>` : `<${n.t}${attrs}/>`
}

export function toSVG(chart: Chart, opts: SceneOptions = {}): string {
  return serialize(buildScene(chart, opts))
}

export { cellIndex }
