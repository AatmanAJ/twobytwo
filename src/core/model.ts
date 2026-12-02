import { strFromU8, strToU8, deflateSync, Inflate } from 'fflate'
import type { Chart, ChartInput, Item, ItemKind, Style, Aspect, Shape, FontPreset, AxisLabels, Density, AxisStyle } from './types'
import { PLATFORMS } from './types'
import { themes, defaultTheme } from './themes'

export const LIMITS = { items: 300, text: 200, cells: 25, imageBytes: 200_000 }

const ASPECTS: Aspect[] = ['1:1', '4:5', '5:4', '16:9', '9:16']
const SHAPES: Shape[] = ['circle', 'rounded', 'square']
const FONTS: FontPreset[] = ['serif', 'sans', 'mono']
const KINDS: ItemKind[] = [...PLATFORMS, 'domain', 'image', 'emoji', 'text']

export const defaultStyle = (): Style => ({
  theme: defaultTheme,
  aspect: '1:1',
  avatarSize: 108,
  shape: 'circle',
  showNames: true,
  arrows: true,
  quadrantTint: true,
  font: 'serif',
  watermark: true,
  axisLabels: 'outside',
  density: 'cozy',
  axisStyle: 'tag',
  guides: false,
})

export function createChart(partial: ChartInput = {}): Chart {
  return normalizeChart({
    title: 'Untitled chart',
    subtitle: '',
    axes: { x: { min: 'Talks', max: 'Ships' }, y: { min: 'Bait', max: 'Teaches' } },
    ...partial,
  })
}

let counter = 0
export function newId(): string {
  counter = (counter + 1) % 1296
  return (Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6) + counter.toString(36)).slice(0, 10)
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const num = (v: unknown, d: number) => { const n = typeof v === 'string' ? parseFloat(v) : (v as number); return Number.isFinite(n) ? n : d }
const str = (v: unknown, d = '', max = LIMITS.text) => (typeof v === 'string' ? v : v == null ? d : String(v)).slice(0, max)
const round = (n: number) => Math.round(n * 100) / 100

export function normalizeItem(raw: Partial<Item>, index = 0): Item {
  if (!raw || typeof raw !== 'object') throw new Error('item must be an object')
  const kind = KINDS.includes(raw.kind as ItemKind) ? (raw.kind as ItemKind)
    : raw.emoji ? 'emoji' : raw.image ? 'image' : raw.domain ? 'domain' : raw.handle ? 'x' : 'text'
  const handle = raw.handle ? str(raw.handle).replace(/^@/, '').trim().slice(0, 64) : undefined
  const domain = raw.domain ? cleanDomain(str(raw.domain)) : undefined
  const auto = autoPosition(index)
  const item: Item = {
    id: str(raw.id, '', 40) || newId(),
    kind,
    name: str(raw.name, '').trim() || handle || domain || raw.emoji || 'Item',
    x: round(clamp(num(raw.x, auto.x), 0, 100)),
    y: round(clamp(num(raw.y, auto.y), 0, 100)),
  }
  if (handle) item.handle = handle
  if (domain) item.domain = domain
  if (raw.image) { const im = str(raw.image, '', LIMITS.imageBytes); if (/^(https:\/\/|http:\/\/|data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,)/i.test(im)) item.image = im }
  if (raw.emoji) item.emoji = str(raw.emoji, '', 16)
  if (raw.size != null) item.size = round(clamp(num(raw.size, 1), 0.4, 3))
  if (raw.color && /^#[0-9a-f]{3,8}$/i.test(String(raw.color))) item.color = String(raw.color)
  if (raw.note) item.note = str(raw.note, '', 280)
  return item
}

export function normalizeChart(input: unknown): Chart {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('chart must be an object')
  const c = input as ChartInput
  const s = (c.style || {}) as Record<string, unknown>
  const d = defaultStyle()
  const style: Style = {
    theme: typeof s.theme === 'string' && themes[s.theme] ? s.theme : d.theme,
    aspect: ASPECTS.includes(s.aspect as Aspect) ? (s.aspect as Aspect) : d.aspect,
    avatarSize: clamp(Math.round(num(s.avatarSize, d.avatarSize)), 24, 200),
    shape: SHAPES.includes(s.shape as Shape) ? (s.shape as Shape) : d.shape,
    showNames: typeof s.showNames === 'boolean' ? s.showNames : d.showNames,
    arrows: typeof s.arrows === 'boolean' ? s.arrows : d.arrows,
    quadrantTint: typeof s.quadrantTint === 'boolean' ? s.quadrantTint : d.quadrantTint,
    font: FONTS.includes(s.font as FontPreset) ? (s.font as FontPreset) : d.font,
    watermark: typeof s.watermark === 'boolean' ? s.watermark : d.watermark,
    axisLabels: s.axisLabels === 'inside' || s.axisLabels === 'outside' ? (s.axisLabels as AxisLabels) : d.axisLabels,
    density: s.density === 'dense' || s.density === 'cozy' ? (s.density as Density) : d.density,
    axisStyle: s.axisStyle === 'text' || s.axisStyle === 'tag' ? (s.axisStyle as AxisStyle) : d.axisStyle,
    guides: typeof s.guides === 'boolean' ? s.guides : d.guides,
  }
  const cols = clamp(Math.round(num(c.grid?.cols, 2)), 1, 5)
  const rows = clamp(Math.round(num(c.grid?.rows, 2)), 1, 5)
  // keep one past the limit so callers can still report 'too many items'
  const rawItems = Array.isArray(c.items) ? c.items.slice(0, LIMITS.items + 1) : []
  const seen = new Set<string>()
  const items = rawItems.map((r, i) => {
    const it = normalizeItem(r as Partial<Item>, i)
    while (seen.has(it.id)) it.id = newId()
    seen.add(it.id)
    return it
  })
  const chart: Chart = {
    version: 1,
    title: str(c.title, 'Untitled chart'),
    subtitle: str(c.subtitle, ''),
    axes: {
      x: { min: str(c.axes?.x?.min, ''), max: str(c.axes?.x?.max, '') },
      y: { min: str(c.axes?.y?.min, ''), max: str(c.axes?.y?.max, '') },
    },
    grid: { cols, rows },
    items,
    style,
  }
  if (Array.isArray(c.cells) && c.cells.some(Boolean)) {
    const n = cols * rows
    chart.cells = Array.from({ length: n }, (_, i) => str(c.cells![i], '', 80))
  }
  if (c.credit) chart.credit = str(c.credit, '', 80)
  return chart
}

/** Deterministic spread for items without coordinates (R2 low-discrepancy sequence). */
export function autoPosition(i: number) {
  const g = 1.32471795724474602596
  const a1 = 1 / g, a2 = 1 / (g * g)
  return { x: round(12 + ((0.5 + a1 * (i + 1)) % 1) * 76), y: round(12 + ((0.5 + a2 * (i + 1)) % 1) * 76) }
}

// ---------- encode / decode ----------

const b64url = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const unb64url = (s: string) => {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('invalid chart code')
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  const out = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i)
  return out
}

/** Strip defaults so links stay short. */
function compact(chart: Chart) {
  const d = defaultStyle() as unknown as Record<string, unknown>
  const style: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(chart.style)) if (d[k] !== v) style[k] = v
  return {
    ...chart,
    style,
    items: chart.items.map(({ id, ...rest }) => ({ ...rest, id: id.length > 6 ? undefined : id })),
  }
}

export function encodeChart(chart: Chart): string {
  return b64url(deflateSync(strToU8(JSON.stringify(compact(chart))), { level: 9 }))
}

/** inflate with an output cap, so a tiny link can't expand into gigabytes */
function inflateCapped(data: Uint8Array, max: number): Uint8Array {
  const parts: Uint8Array[] = []
  let total = 0
  const inf = new Inflate((chunk: Uint8Array) => {
    total += chunk.length
    if (total > max) throw new Error('chart code expands too far')
    parts.push(chunk)
  })
  inf.push(data, true)
  const out = new Uint8Array(total)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export function decodeChart(code: string): Chart {
  let json: unknown
  if (code.length > 400_000) throw new Error('chart code too long')
  try { json = JSON.parse(strFromU8(inflateCapped(unb64url(code.trim()), 3_000_000))) } catch { throw new Error('invalid chart code') }
  return normalizeChart(json)
}

// ---------- shareable templates ----------

/** A template anyone can make, share as a link, and remix. */
export interface SharedTemplate {
  name: string
  blurb: string
  author?: string
  /** the chart a template starts from: axes, grid, cell labels, style, and optional starter items */
  chart: Chart
}

/** Turn a chart into a reusable template chart. Items are dropped unless keepItems is set. */
export function templateFromChart(chart: Chart, opts: { keepItems?: boolean } = {}): Chart {
  const c = normalizeChart(JSON.parse(JSON.stringify(chart)))
  if (!opts.keepItems) c.items = []
  delete c.credit
  return c
}

export function normalizeTemplate(raw: unknown): SharedTemplate {
  if (!raw || typeof raw !== 'object') throw new Error('template must be an object')
  const r = raw as Record<string, unknown>
  const chart = normalizeChart(r.chart)
  const t: SharedTemplate = { name: str(r.name, '', 80).trim() || chart.title || 'Untitled template', blurb: str(r.blurb, '', 200), chart }
  if (typeof r.author === 'string' && r.author.trim()) t.author = str(r.author, '', 60).trim()
  return t
}

export function encodeTemplate(t: SharedTemplate): string {
  const n = normalizeTemplate(t)
  return b64url(deflateSync(strToU8(JSON.stringify({ tpl: 1, name: n.name, blurb: n.blurb || undefined, author: n.author, chart: compact(n.chart) })), { level: 9 }))
}

export function decodeTemplate(code: string): SharedTemplate {
  let json: Record<string, unknown>
  if (code.length > 400_000) throw new Error('template code too long')
  try { json = JSON.parse(strFromU8(inflateCapped(unb64url(code.trim()), 3_000_000))) } catch { throw new Error('invalid template code') }
  if (!json || json.tpl !== 1) throw new Error('invalid template code')
  return normalizeTemplate(json)
}

// ---------- shorthand parsing ----------

const EMOJI_RE = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*|\p{Regional_Indicator}{2})/u
const DOMAIN_RE = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:\/\S*)?$/i
const HANDLE_RE = /^@?[A-Za-z0-9_.-]{1,64}$/
const PROFILE_URL_RE = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(x\.com|twitter\.com|github\.com|bsky\.app\/profile|youtube\.com\/@?|instagram\.com|tiktok\.com\/@|reddit\.com\/u(?:ser)?|twitch\.tv|threads\.net\/@)\/?([A-Za-z0-9_.-]+)\/?$/i
const URL_HOST_KIND: [RegExp, ItemKind][] = [
  [/^(x|twitter)\.com/, 'x'], [/^github/, 'github'], [/^bsky/, 'bluesky'], [/^youtube/, 'youtube'],
  [/^instagram/, 'instagram'], [/^tiktok/, 'tiktok'], [/^reddit/, 'reddit'], [/^twitch/, 'twitch'], [/^threads/, 'threads'],
]
const IMG_URL_RE = /^(https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg|avif)(?:\?\S*)?|data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+)$/i
const PLATFORM_ALIASES: Record<string, ItemKind> = {
  x: 'x', twitter: 'x', gh: 'github', github: 'github', bsky: 'bluesky', bluesky: 'bluesky', yt: 'youtube', youtube: 'youtube',
  ig: 'instagram', instagram: 'instagram', tiktok: 'tiktok', tt: 'tiktok', reddit: 'reddit', twitch: 'twitch', threads: 'threads',
  domain: 'domain', site: 'domain', img: 'image', image: 'image', text: 'text',
}

export function cleanDomain(s: string): string {
  return s.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0].toLowerCase()
}

/** Parse one token (without coordinates) into an item, or null when it isn't recognisable on its own. */
function parseToken(body: string, strict: boolean): Partial<Item> | null {
  const t = body.trim()
  if (!t) return null
  const q = t.match(/^"(.*)"$|^'(.*)'$/)
  if (q) return { kind: 'text', name: (q[1] ?? q[2]).trim() }
  if (t.startsWith('@') && HANDLE_RE.test(t)) return { kind: 'x', handle: t.slice(1), name: t.slice(1) }
  const pu = t.match(PROFILE_URL_RE)
  if (pu) {
    const kind = URL_HOST_KIND.find(([re]) => re.test(pu[1].toLowerCase()))?.[1] ?? 'x'
    return { kind, handle: pu[2], name: pu[2] }
  }
  if (IMG_URL_RE.test(t)) return { kind: 'image', image: t, name: t.startsWith('data:') ? 'Image' : (t.split('/').pop() || 'Image').split(/[?.]/)[0] }
  const pf = t.match(/^([a-z]+):(.+)$/i)
  if (pf && PLATFORM_ALIASES[pf[1].toLowerCase()]) {
    const kind = PLATFORM_ALIASES[pf[1].toLowerCase()]
    const v = pf[2].trim()
    if (kind === 'domain') return { kind, domain: cleanDomain(v), name: cleanDomain(v) }
    if (kind === 'image') return { kind, image: v, name: 'Image' }
    if (kind === 'text') return { kind, name: v }
    const h = v.replace(/^@/, '')
    return HANDLE_RE.test(h) ? { kind, handle: h, name: h } : null
  }
  const em = t.match(EMOJI_RE)
  if (em) return { kind: 'emoji', emoji: em[1], name: t.slice(em[1].length).trim() || em[1] }
  const dm = t.match(DOMAIN_RE)
  if (dm && !/\s/.test(t)) return { kind: 'domain', domain: dm[1].toLowerCase(), name: dm[1].toLowerCase() }
  return strict ? null : { kind: 'text', name: t }
}

const COORD_RE = /^(.*?)\s*[:=@]\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/s

/**
 * Parse human shorthand into items.
 *   "@karpathy:80,90; github:torvalds; 🤡 Clown:10,10; openai.com; \"Plain\":5,5"
 * Segments split on ; and newlines. A segment without coordinates may hold
 * several handles separated by spaces or commas. Coordinates are 0–100.
 */
export function parseItems(text: string, startIndex = 0): Item[] {
  const out: Partial<Item>[] = []
  for (const seg of text.split(/[;\n]+/)) {
    const s = seg.trim()
    if (!s) continue
    const m = s.match(COORD_RE)
    if (m && m[1].trim()) {
      const it = parseToken(m[1], false)
      if (it) out.push({ ...it, x: Number(m[2]), y: Number(m[3]) })
      continue
    }
    const parts = s.split(/[\s,]+/).filter(Boolean)
    const parsed = parts.map(p => parseToken(p, true))
    if (parts.length > 1 && parsed.every(p => p && p.kind !== 'emoji')) out.push(...(parsed as Partial<Item>[]))
    else { const it = parseToken(s, false); if (it) out.push(it) }
  }
  return out.map((it, i) => normalizeItem(it, startIndex + i))
}

// ---------- URL API ----------

const pair = (v: string | null) => {
  if (!v) return undefined
  const [min, ...rest] = v.split(/\s*(?:,|\||↔|<->)\s*/)
  return { min: min ?? '', max: rest.join(', ') }
}

export function chartFromQuery(p: URLSearchParams, getTemplate?: (id: string) => { chart: Chart } | undefined): Chart {
  const code = p.get('c')
  const tpl = p.get('tpl')
  let base: Chart = code ? decodeChart(code) : tpl ? decodeTemplate(tpl).chart : createChart({ title: 'Untitled chart' })
  const tid = p.get('template') || p.get('t')
  if (tid) {
    const t = (getTemplate ?? lazyTemplate)(tid)
    if (t) base = normalizeChart(JSON.parse(JSON.stringify(t.chart)))
  }
  const x = pair(p.get('x')), y = pair(p.get('y'))
  const style: Record<string, unknown> = { ...base.style }
  for (const k of ['theme', 'aspect', 'shape', 'font', 'axisLabels', 'density', 'axisStyle'] as const) if (p.get(k)) style[k] = p.get(k)
  if (p.get('size')) style.avatarSize = Number(p.get('size'))
  if (p.get('names')) style.showNames = p.get('names') !== '0'
  if (p.get('guides')) style.guides = p.get('guides') !== '0'
  const g = p.get('grid')?.match(/^(\d)x(\d)$/)
  const items = p.get('items') ? parseItems(p.get('items')!, base.items.length) : []
  return normalizeChart({
    ...base,
    title: p.get('title') ?? base.title,
    subtitle: p.get('subtitle') ?? base.subtitle,
    credit: p.get('credit') ?? base.credit,
    axes: { x: x ?? base.axes.x, y: y ?? base.axes.y },
    grid: g ? { cols: +g[1], rows: +g[2] } : base.grid,
    cells: p.get('cells') ? p.get('cells')!.split('|') : base.cells,
    items: [...base.items, ...items],
    style,
  })
}

let templateLookup: ((id: string) => { chart: Chart } | undefined) | null = null
export function registerTemplates(fn: (id: string) => { chart: Chart } | undefined) { templateLookup = fn }
const lazyTemplate = (id: string) => templateLookup?.(id)

// ---------- layout helpers ----------

/** Push overlapping items apart (in 0–100 plot units). Items that don't overlap stay put. */
export function declutter(items: Item[], opts: { minDistance?: number; iterations?: number } = {}): Item[] {
  const min = opts.minDistance ?? 8
  const pts = items.map(i => ({ ...i }))
  for (let iter = 0; iter < (opts.iterations ?? 300); iter++) {
    let moved = false
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j]
      let dx = b.x - a.x, dy = b.y - a.y
      let d = Math.hypot(dx, dy)
      if (d >= min) continue
      if (d < 1e-6) { const ang = (i * 2.399 + j * 1.13) % (Math.PI * 2); dx = Math.cos(ang); dy = Math.sin(ang); d = 1 }
      const push = (min - d) / 2 + 0.01
      const ux = dx / d, uy = dy / d
      a.x -= ux * push; a.y -= uy * push
      b.x += ux * push; b.y += uy * push
      for (const p of [a, b]) {
        if (p.x < 0) p.x = 0; if (p.x > 100) p.x = 100
        if (p.y < 0) p.y = 0; if (p.y > 100) p.y = 100
      }
      moved = true
    }
    if (!moved) break
  }
  return pts.map(p => ({ ...p, x: round(p.x), y: round(p.y) }))
}

export function avatarUrl(item: Pick<Item, 'kind' | 'handle' | 'domain' | 'image' | 'emoji'>, opts: { proxy?: string } = {}): string | null {
  if (item.image) return item.image
  const base = opts.proxy ? opts.proxy.replace(/\/$/, '') : 'https://unavatar.io'
  if (item.kind === 'domain' && item.domain) {
    const d = cleanDomain(item.domain)
    return opts.proxy ? `${base}/domain/${d}` : `${base}/${d}`
  }
  if ((PLATFORMS as readonly string[]).includes(item.kind) && item.handle) {
    const h = item.handle.replace(/^@/, '').toLowerCase()
    return `${base}/${item.kind}/${encodeURIComponent(h)}`
  }
  return null
}

export function emojiUrl(emoji: string): string {
  const cps = [...emoji].map(c => c.codePointAt(0)!).filter(c => c !== 0xfe0f).map(c => c.toString(16))
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${cps.join('-')}.svg`
}

export function initials(name: string): string {
  const w = name.replace(/^@/, '').split(/[\s._-]+/).filter(Boolean)
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[1][0] : w[0]?.[1] ?? '')).toUpperCase()
}

/** Which cell (row-major) a point falls in. */
export function cellIndex(chart: Chart, item: { x: number; y: number }) {
  const { cols, rows } = chart.grid
  const c = Math.min(cols - 1, Math.floor((item.x / 100) * cols))
  const r = Math.min(rows - 1, Math.floor(((100 - item.y) / 100) * rows))
  return r * cols + c
}

export function describeChart(chart: Chart): string {
  const { x, y } = chart.axes
  const lines = [
    `# ${chart.title}`,
    chart.subtitle ? chart.subtitle : '',
    `X axis: ${x.min || 'low'} (0) → ${x.max || 'high'} (100)`,
    `Y axis: ${y.min || 'low'} (0) → ${y.max || 'high'} (100)`,
    `Grid: ${chart.grid.cols}x${chart.grid.rows}, theme ${chart.style.theme}, ${chart.items.length} item(s)`,
    '',
  ].filter((l, i) => l || i > 2)
  const ranked = [...chart.items].sort((a, b) => b.x + b.y - (a.x + a.y))
  const lean = (v: number, lo: string, hi: string) => v >= 66 ? `strongly ${hi}` : v > 55 ? `leans ${hi}` : v <= 33 ? `strongly ${lo}` : v < 45 ? `leans ${lo}` : 'neutral'
  for (const it of ranked) {
    const cell = chart.cells?.[cellIndex(chart, it)]
    const who = it.handle ? `${it.name} (${it.kind === 'x' ? '@' : it.kind + ':'}${it.handle})` : it.domain ? `${it.name} (${it.domain})` : it.emoji && it.name !== it.emoji ? `${it.emoji} ${it.name}` : it.name
    lines.push(`- ${who} at x=${it.x}, y=${it.y}: ${lean(it.x, x.min || 'low', x.max || 'high')}, ${lean(it.y, y.min || 'low', y.max || 'high')}${cell ? ` — in "${cell}"` : ''}`)
  }
  if (!ranked.length) lines.push('(no items yet)')
  return lines.join('\n')
}
