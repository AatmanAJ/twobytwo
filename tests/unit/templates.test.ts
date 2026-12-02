import { describe, it, expect } from 'vitest'
import {
  normalizeChart, encodeTemplate, decodeTemplate, templateFromChart, chartFromQuery, getTemplate, buildScene, layout, parseItems,
  callTool, type SceneNode,
} from '../../src/core'

const find = (n: SceneNode | string, pred: (n: SceneNode) => boolean, out: SceneNode[] = []): SceneNode[] => {
  if (typeof n === 'string') return out
  if (pred(n)) out.push(n)
  for (const c of n.c ?? []) find(c, pred, out)
  return out
}
const ty = (n: SceneNode) => Number(String(n.a?.transform).match(/translate\(([-\d.]+) ([-\d.]+)\)/)![2])
const tx = (n: SceneNode) => Number(String(n.a?.transform).match(/translate\(([-\d.]+) ([-\d.]+)\)/)![1])

describe('shareable templates', () => {
  const chart = normalizeChart({ title: 'Who cooks', credit: '@me', axes: { x: { min: 'Raw', max: 'Burnt' }, y: { min: 'Bland', max: 'Spicy' } }, cells: ['a', 'b', 'c', 'd'], items: [{ kind: 'emoji', emoji: '🔥', name: 'fire', x: 10, y: 10 }], style: { theme: 'ink' } })

  it('templateFromChart drops items and credit unless asked', () => {
    const t = templateFromChart(chart)
    expect(t.items).toHaveLength(0)
    expect(t.credit).toBeUndefined()
    expect(t.cells).toEqual(['a', 'b', 'c', 'd'])
    expect(templateFromChart(chart, { keepItems: true }).items).toHaveLength(1)
  })

  it('round-trips through a link code', () => {
    const code = encodeTemplate({ name: 'Cook chart', blurb: 'who cooks', author: '@me', chart: templateFromChart(chart) })
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/)
    const t = decodeTemplate(code)
    expect(t.name).toBe('Cook chart')
    expect(t.author).toBe('@me')
    expect(t.chart.axes.y.max).toBe('Spicy')
    expect(t.chart.style.theme).toBe('ink')
  })

  it('rejects chart codes and garbage as templates', () => {
    expect(() => decodeTemplate('nope!')).toThrow()
    expect(() => decodeTemplate('eJyrVkrLz1eyUkpKLFKqBQAhsgS5')).toThrow()
  })

  it('/new?tpl= starts a chart from a shared template, plus extra items', () => {
    const code = encodeTemplate({ name: 'Cook chart', blurb: '', chart: templateFromChart(chart) })
    const c = chartFromQuery(new URLSearchParams({ tpl: code, items: '@a:10,10' }))
    expect(c.axes.x.max).toBe('Burnt')
    expect(c.items).toHaveLength(1)
  })

  it('make_template MCP tool returns working links', async () => {
    const r = await callTool({ baseUrl: 'https://x.test', renderSvg: async () => '', renderPng: async () => new Uint8Array() }, 'make_template', { name: 'Rizz chart', x_axis: ['No rizz', 'Rizz'], y_axis: ['Mid', 'Iconic'], items: '@a:80,80' })
    expect(r.isError).toBeFalsy()
    const text = (r.content[0] as { text: string }).text
    const code = text.match(/\/t#t=([A-Za-z0-9_-]+)/)![1]
    expect(text).toContain('https://x.test/new?tpl=')
    const t = decodeTemplate(code)
    expect(t.name).toBe('Rizz chart')
    expect(t.chart.title).toBe('Rizz chart')
    expect(t.chart.items).toHaveLength(1)
  })
})

describe('axis tags outside the plot', () => {
  it('puts 2x2 tags past the arrow tips by default, inside when asked', () => {
    const c = normalizeChart({ title: 'T', axes: { x: { min: 'Left', max: 'Right' }, y: { min: 'Bottom', max: 'Top' } } })
    const L = layout(c)
    const tag = (ch: typeof c, k: string) => find(buildScene(ch), n => n.a?.['data-axis'] === k)[0]
    expect(ty(tag(c, 'y-max'))).toBeLessThan(L.plot.y)
    expect(ty(tag(c, 'y-min'))).toBeGreaterThan(L.plot.y + L.plot.h)
    expect(tx(tag(c, 'x-min'))).toBeLessThan(L.plot.x)
    expect(tx(tag(c, 'x-max'))).toBeGreaterThan(L.plot.x + L.plot.w)
    const inside = normalizeChart({ ...c, style: { axisLabels: 'inside' } })
    const Li = layout(inside)
    expect(ty(tag(inside, 'y-max'))).toBeGreaterThan(Li.plot.y)
  })
})

describe('dense layout', () => {
  const handles = Array.from({ length: 110 }, (_, i) => `@user_${i}:${(i * 37) % 97 + 1},${(i * 61) % 97 + 1}`).join('; ')
  const chart = normalizeChart({ ...getTemplate('ai-creators')!.chart, items: parseItems(handles) })
  const scene = buildScene(chart)
  const names = find(scene, n => n.a?.class === 'tbt-name')
  const badges = find(scene, n => n.a?.['data-key'] !== undefined)

  it('labels every person: beside the avatar, or with a numbered badge in the key', () => {
    expect(names.length + badges.length).toBe(110)
    expect(names.length).toBeGreaterThan(80)
    if (badges.length) expect(find(scene, n => n.a?.['data-part'] === 'key')).toHaveLength(1)
  })

  it('keeps names inside the plot', () => {
    const L = layout(chart)
    for (const n of names) {
      const t = (n.c![0] as SceneNode).a!
      expect(Number(t.x)).toBeGreaterThan(L.plot.x)
      expect(Number(t.x)).toBeLessThan(L.plot.x + L.plot.w)
      expect(Number(t.y)).toBeGreaterThan(L.plot.y)
      expect(Number(t.y)).toBeLessThan(L.plot.y + L.plot.h)
    }
  })
})
