import { describe, it, expect } from 'vitest'
import {
  createChart, normalizeChart, encodeChart, decodeChart, parseItems, chartFromQuery,
  toSVG, templates, getTemplate, declutter, avatarUrl, themes, describeChart, chartJsonSchema,
} from '../../src/core'

const lum = (hex: string) => {
  const h = hex.replace('#', '')
  const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('core: model', () => {
  it('createChart has sane defaults', () => {
    const c = createChart()
    expect(c.version).toBe(1)
    expect(c.grid).toEqual({ cols: 2, rows: 2 })
    expect(c.items).toEqual([])
    expect(typeof c.title).toBe('string')
    expect(c.axes.x.min && c.axes.x.max && c.axes.y.min && c.axes.y.max).toBeTruthy()
    expect(themes[c.style.theme]).toBeTruthy()
  })

  it('normalizeChart clamps coordinates, fills ids and fixes bad values', () => {
    const c = normalizeChart({ title: 'T', items: [{ name: 'a', x: 140, y: -20 }, { name: 'b', x: 50, y: 50, id: 'keep' }], style: { theme: 'nope', avatarSize: 9999 } })
    expect(c.items[0].x).toBe(100)
    expect(c.items[0].y).toBe(0)
    expect(c.items[0].id).toMatch(/\w+/)
    expect(c.items[1].id).toBe('keep')
    expect(themes[c.style.theme]).toBeTruthy()
    expect(c.style.avatarSize).toBeLessThanOrEqual(200)
    expect(() => normalizeChart('garbage' as unknown)).toThrow()
    const ids = new Set(normalizeChart({ items: [{ id: 'x', name: 'a' }, { id: 'x', name: 'b' }] }).items.map(i => i.id))
    expect(ids.size).toBe(2)
  })

  it('encode/decode roundtrips and is URL safe and compact', () => {
    const c = normalizeChart({ title: 'Who ships?', items: Array.from({ length: 30 }, (_, i) => ({ kind: 'x', handle: `user${i}`, name: `user${i}`, x: i * 3, y: 100 - i * 3 })) })
    const enc = encodeChart(c)
    expect(enc).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(enc.length).toBeLessThan(2000)
    const back = decodeChart(enc)
    expect(back.title).toBe('Who ships?')
    expect(back.items.length).toBe(30)
    expect(back.items[7].x).toBe(21)
    expect(() => decodeChart('!!!not-valid')).toThrow()
  })
})

describe('core: shorthand + URL API', () => {
  it('parseItems understands handles, platforms, emoji and domains', () => {
    const items = parseItems('@karpathy:80,90; @sama:20,30; github:torvalds:50,50; 🤡 Clown:10,10; openai.com:70,20; "Plain Text":5,5')
    expect(items.map(i => i.kind)).toEqual(['x', 'x', 'github', 'emoji', 'domain', 'text'])
    expect(items[0]).toMatchObject({ handle: 'karpathy', x: 80, y: 90 })
    expect(items[3]).toMatchObject({ emoji: '🤡', name: 'Clown' })
    expect(items[4]).toMatchObject({ domain: 'openai.com' })
    expect(items[5]).toMatchObject({ name: 'Plain Text' })
    const loose = parseItems('@a @b, @c\n@d')
    expect(loose.map(i => i.handle)).toEqual(['a', 'b', 'c', 'd'])
    loose.forEach(i => { expect(i.x).toBeGreaterThanOrEqual(0); expect(i.x).toBeLessThanOrEqual(100) })
  })

  it('chartFromQuery builds a chart from human-writable params', () => {
    const p = new URLSearchParams('title=AI creators&x=Talks,Ships&y=Shitposts,Teaches&items=@a:10,90;@b:90,10&theme=ink&grid=3x3')
    const c = chartFromQuery(p)
    expect(c.title).toBe('AI creators')
    expect(c.axes.x).toMatchObject({ min: 'Talks', max: 'Ships' })
    expect(c.axes.y).toMatchObject({ min: 'Shitposts', max: 'Teaches' })
    expect(c.items.length).toBe(2)
    expect(c.style.theme).toBe('ink')
    expect(c.grid).toEqual({ cols: 3, rows: 3 })
    const t = chartFromQuery(new URLSearchParams('template=x-poster-types'))
    expect(t.cells?.join(' ')).toMatch(/Shitposter/)
  })
})

describe('core: SVG renderer', () => {
  const chart = normalizeChart({ title: 'Ships vs <script>"', subtitle: 'sub', axes: { x: { min: 'Talks', max: 'Ships' }, y: { min: 'Bait', max: 'Teaches' } }, credit: '@me', items: [{ id: 'i1', kind: 'emoji', emoji: '🔥', name: 'Fire', x: 80, y: 80 }, { id: 'i2', kind: 'text', name: 'Words', x: 20, y: 20 }] })
  it('renders a well-formed svg with title, axes, items and credit', () => {
    const svg = toSVG(chart)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('Talks')
    expect(svg).toContain('Teaches')
    expect(svg).toContain('data-item-id="i1"')
    expect(svg).toContain('data-item-id="i2"')
    expect(svg).toContain('@me')
    const open = (svg.match(/<g[\s>]/g) || []).length, close = (svg.match(/<\/g>/g) || []).length
    expect(open).toBe(close)
  })
  it('escapes user text', () => {
    const svg = toSVG(chart)
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&lt;script&gt;')
  })
  it('respects aspect ratio and places items by coordinates', () => {
    const wide = toSVG({ ...chart, style: { ...chart.style, aspect: '16:9' } })
    const vb = wide.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/)!
    expect(Number(vb[1]) / Number(vb[2])).toBeCloseTo(16 / 9, 1)
    const sq = toSVG(chart)
    const pos = (id: string) => { const m = sq.match(new RegExp(`data-item-id="${id}"[^>]*transform="translate\\(([\\d.]+)[ ,]([\\d.]+)\\)`))!; return [Number(m[1]), Number(m[2])] }
    const [x1, y1] = pos('i1'), [x2, y2] = pos('i2')
    expect(x1).toBeGreaterThan(x2)
    expect(y1).toBeLessThan(y2)
  })
  it('draws cell labels for 3x3 alignment grids', () => {
    const t = getTemplate('alignment')!
    expect(t.chart.grid).toEqual({ cols: 3, rows: 3 })
    expect(t.chart.cells?.length).toBe(9)
    const svg = toSVG(t.chart)
    expect((svg.match(/data-cell="/g) || []).length).toBe(9)
  })
  it('every theme renders and has readable text', () => {
    for (const [id, th] of Object.entries(themes)) {
      const svg = toSVG({ ...chart, style: { ...chart.style, theme: id } })
      expect(svg).toContain(`data-theme="${id}"`)
      expect(contrast(th.text, th.bg)).toBeGreaterThanOrEqual(4.5)
    }
    expect(Object.keys(themes).length).toBeGreaterThanOrEqual(6)
  })
})

describe('core: templates, layout, avatars, agents', () => {
  it('ships a template library for X and everyone else', () => {
    expect(templates.length).toBeGreaterThanOrEqual(12)
    expect(new Set(templates.map(t => t.id)).size).toBe(templates.length)
    const cats = new Set(templates.map(t => t.category))
    expect(cats.has('x')).toBe(true)
    expect(cats.size).toBeGreaterThanOrEqual(4)
    for (const t of templates) expect(() => normalizeChart(t.chart)).not.toThrow()
    const xp = getTemplate('x-poster-types')!
    const words = (xp.chart.cells || []).join(' ') + JSON.stringify(xp.chart.axes)
    for (const w of ['Shitpost', 'Ships', 'Teaches', 'Idiot']) expect(words).toMatch(new RegExp(w, 'i'))
  })
  it('declutter separates overlapping items without leaving the plot', () => {
    const items = normalizeChart({ items: Array.from({ length: 8 }, (_, i) => ({ id: 'n' + i, name: 'n' + i, x: 50 + (i % 2) * 0.5, y: 50 })) }).items
    const out = declutter(items, { minDistance: 8 })
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      expect(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y)).toBeGreaterThanOrEqual(7.9)
    }
    out.forEach(o => { expect(o.x).toBeGreaterThanOrEqual(0); expect(o.x).toBeLessThanOrEqual(100) })
    const far = declutter([{ ...items[0], x: 10, y: 10 }, { ...items[1], x: 90, y: 90 }], { minDistance: 8 })
    expect(far[0]).toMatchObject({ x: 10, y: 10 })
  })
  it('builds avatar urls for many platforms', () => {
    expect(avatarUrl({ kind: 'x', handle: '@Karpathy' } as never)).toBe('https://unavatar.io/x/karpathy')
    expect(avatarUrl({ kind: 'github', handle: 'torvalds' } as never)).toBe('https://unavatar.io/github/torvalds')
    expect(avatarUrl({ kind: 'domain', domain: 'https://www.openai.com/x' } as never)).toBe('https://unavatar.io/openai.com')
    expect(avatarUrl({ kind: 'x', handle: 'sama' } as never, { proxy: '/api/avatar' })).toBe('/api/avatar/x/sama')
    expect(avatarUrl({ kind: 'image', image: 'https://e.com/a.png' } as never)).toBe('https://e.com/a.png')
    expect(avatarUrl({ kind: 'emoji', emoji: '🔥' } as never)).toBeNull()
  })
  it('describes a chart in plain text for agents', () => {
    const c = normalizeChart({ axes: { x: { min: 'Talks', max: 'Ships' }, y: { min: 'Bait', max: 'Teaches' } }, items: [{ name: 'karpathy', x: 90, y: 95 }, { name: 'clown', x: 5, y: 5 }] })
    const d = describeChart(c)
    expect(d).toMatch(/karpathy/)
    expect(d).toMatch(/Ships/)
    expect(d.indexOf('karpathy')).toBeLessThan(d.indexOf('clown'))
  })
  it('exposes a JSON schema for agents', () => {
    const s = chartJsonSchema as unknown as { type: string; properties: Record<string, unknown>; required: string[] }
    expect(s.type).toBe('object')
    expect(s.properties.items).toBeTruthy()
    expect(s.properties.axes).toBeTruthy()
    expect(JSON.stringify(s)).toContain('"x"')
  })
})
