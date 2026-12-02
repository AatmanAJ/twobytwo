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