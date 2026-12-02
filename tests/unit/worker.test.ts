import { describe, it, expect, beforeAll } from 'vitest'
import { Resvg } from '@resvg/resvg-js'
import { createApp } from '../../worker/app'
import { encodeChart, normalizeChart } from '../../src/core'

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])
const kv = () => { const m = new Map<string, string>(); return { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v) }, _m: m } }
const assets = { fetch: async (r: Request) => new Response('<!doctype html><html><head><title>app</title></head><body><div id="root"></div></body></html>', { headers: { 'content-type': 'text/html' } }) }
let env: { CHARTS: ReturnType<typeof kv>; ASSETS: typeof assets }
let app: ReturnType<typeof createApp>
const fakeFetch = (async (url: string | URL | Request) => {
  const u = String(url instanceof Request ? url.url : url)
  if (u.includes('unavatar.io')) return new Response(new Uint8Array([...PNG, 0, 0]), { headers: { 'content-type': 'image/png' } })
  if (u === 'https://api.github.com/repos/AatmanAJ/twobytwo') return new Response(JSON.stringify({ stargazers_count: 1234 }), { headers: { 'content-type': 'application/json' } })
  return new Response('nope', { status: 404 })
}) as typeof fetch
beforeAll(() => {
  env = { CHARTS: kv(), ASSETS: assets }
  app = createApp({ renderPng: async (svg: string) => new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng(), fetch: fakeFetch })
})
const call = (path: string, init?: RequestInit) => app.fetch(new Request('https://twobytwo.test' + path, init), env as never, { waitUntil() {} } as never)
const chart = normalizeChart({ title: 'Worker chart', items: [{ id: 'a', kind: 'emoji', emoji: '🔥', name: 'fire', x: 70, y: 70 }] })

describe('worker api', () => {
  it('lists templates', async () => {
    const r = await call('/api/templates')
    expect(r.status).toBe(200)
    const j = await r.json() as { templates: { id: string }[] }
    expect(j.templates.length).toBeGreaterThanOrEqual(12)
  })
  it('renders svg from a POSTed chart and from an encoded GET', async () => {
    const r = await call('/api/render?format=svg', { method: 'POST', body: JSON.stringify(chart), headers: { 'content-type': 'application/json' } })
    expect(r.headers.get('content-type')).toMatch(/image\/svg\+xml/)
    expect(await r.text()).toContain('Worker chart')
    const g = await call('/api/render.svg?c=' + encodeChart(chart))
    expect(g.status).toBe(200)
    expect(await g.text()).toContain('Worker chart')
    expect(g.headers.get('access-control-allow-origin')).toBe('*')
  })
  it('renders png', async () => {
    const r = await call('/api/render?format=png', { method: 'POST', body: JSON.stringify(chart) })
    expect(r.headers.get('content-type')).toBe('image/png')
    const b = new Uint8Array(await r.arrayBuffer())
    expect([...b.slice(0, 8)]).toEqual([...PNG])
  })
  it('rejects bad and oversized charts', async () => {
    const bad = await call('/api/render?format=svg', { method: 'POST', body: '{nope' })
    expect(bad.status).toBe(400)
    const huge = normalizeChart({ items: Array.from({ length: 400 }, (_, i) => ({ name: 'n' + i })) })
    const big = await call('/api/render?format=svg', { method: 'POST', body: JSON.stringify(huge) })
    expect([400, 413]).toContain(big.status)
  })
  it('saves charts with short ids and serves share pages with og tags', async () => {
    const r = await call('/api/charts', { method: 'POST', body: JSON.stringify(chart) })
    expect(r.status).toBe(201)
    const j = await r.json() as { id: string; url: string; image: string }
    expect(j.id).toMatch(/^[A-Za-z0-9]{6,12}$/)
    expect(j.url).toContain('/c/' + j.id)
    const g = await call('/api/charts/' + j.id)
    expect((await g.json() as { title: string }).title).toBe('Worker chart')
    const page = await call('/c/' + j.id)
    const html = await page.text()
    expect(html).toContain('og:image')
    expect(html).toContain(`/api/charts/${j.id}.png`)
    expect(html).toContain('twitter:card')
    expect(html).toContain('Worker chart')
    const png = await call(`/api/charts/${j.id}.png`)
    expect(png.headers.get('content-type')).toBe('image/png')
    expect((await call('/api/charts/doesnotexist')).status).toBe(404)
  })
  it('proxies avatars with caching and CORS, rejecting junk handles', async () => {
    const r = await call('/api/avatar/x/karpathy')
    expect(r.status).toBe(200)
    expect(r.headers.get('access-control-allow-origin')).toBe('*')
    expect(r.headers.get('cache-control')).toMatch(/max-age=\d+/)
    expect((await call('/api/avatar/x/' + encodeURIComponent('../../etc'))).status).toBe(400)
    expect((await call('/api/avatar/nope/abc')).status).toBe(400)
  })
  it('serves agent docs: llms.txt, schema.json, openapi', async () => {
    const l = await (await call('/llms.txt')).text()
    expect(l).toMatch(/\/mcp/)
    expect(l).toMatch(/schema\.json/)
    const s = await (await call('/schema.json')).json() as { properties: object }
    expect(s.properties).toBeTruthy()
    const o = await (await call('/openapi.json')).json() as { openapi: string; paths: Record<string, unknown> }
    expect(o.openapi).toMatch(/^3\./)
    expect(Object.keys(o.paths)).toContain('/api/render')
  })
  it('speaks MCP over HTTP', async () => {
    const rpc = async (method: string, params: unknown = {}, id = 1) => {
      const r = await call('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })
      return r.json() as Promise<{ result: Record<string, unknown> }>
    }
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    expect((init.result.serverInfo as { name: string }).name).toMatch(/twobytwo/)
    const list = await rpc('tools/list')
    const names = (list.result.tools as { name: string }[]).map(t => t.name)
    for (const n of ['list_templates', 'create_chart', 'add_items', 'render_chart', 'describe_chart']) expect(names).toContain(n)
    const made = await rpc('tools/call', { name: 'create_chart', arguments: { template: 'x-poster-types', title: 'Agents made this', items: '@karpathy:90,90; @clown:5,5' } })
    const text = JSON.stringify(made.result.content)
    expect(text).toContain('Agents made this')
    expect(text).toMatch(/\/c#c=|\/c\//)
    const png = await rpc('tools/call', { name: 'render_chart', arguments: { chart, format: 'png' } })
    const img = (png.result.content as { type: string; mimeType?: string }[]).find(c => c.type === 'image')
    expect(img?.mimeType).toBe('image/png')
  })
  it('reports a repo\'s star count and rejects junk repos', async () => {
    const r = await call('/api/stars?repo=AatmanAJ/twobytwo')
    expect(await r.json()).toEqual({ repo: 'AatmanAJ/twobytwo', stars: 1234 })
    expect(r.headers.get('cache-control')).toMatch(/max-age=600/)
    const missing = await call('/api/stars?repo=someone/nothing-here')
    expect((await missing.json() as { stars: unknown }).stars).toBeNull()
    expect((await call('/api/stars?repo=../../etc')).status).toBe(400)
  })
  it('falls back to the SPA for app routes', async () => {
    const r = await call('/new')
    expect(r.status).toBe(200)
    expect(await r.text()).toContain('<div id="root">')
  })
})
