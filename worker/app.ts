import {
  normalizeChart, decodeChart, chartFromQuery, toSVG, templates, getTemplate, categories, inlineImages,
  chartJsonSchema, agentTools, callTool, clampScale, safeImageUrl, canvasSize, encodeChart, describeChart, fetchAvatar, LIMITS, esc, PLATFORMS,
  type Chart, type AgentRuntime,
} from '../src/core'
import { llmsTxt, openApi } from './docs'

export interface KV { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> }
export interface Env { CHARTS?: KV; ASSETS?: { fetch(req: Request): Promise<Response> } }
export interface Ctx { waitUntil(p: Promise<unknown>): void }
export interface Deps {
  renderPng: (svg: string, opts?: { width?: number }) => Promise<Uint8Array>
  fetch?: typeof fetch
  /** skip upstream avatar fetches (tests, offline dev) */
  offline?: boolean
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type, authorization, mcp-session-id, mcp-protocol-version, accept' }
const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS, ...extra } })
const err = (message: string, status = 400) => json({ error: message }, status)

class HttpError extends Error { constructor(public status: number, message: string) { super(message) } }

const MAX_BODY = 1_500_000
const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const MAX_PIXELS = 16_000_000
const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
const newShortId = () => { const b = new Uint8Array(8); crypto.getRandomValues(b); return [...b].map(x => ID_ALPHABET[x % ID_ALPHABET.length]).join('') }
const AVATAR_PLATFORMS = new Set<string>([...PLATFORMS, 'domain'])

function check(chart: Chart) {
  if (chart.items.length > LIMITS.items) throw new HttpError(413, `too many items (max ${LIMITS.items})`)
  return chart
}

async function readChart(req: Request): Promise<Chart> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'chart too large')
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new HttpError(400, 'body must be chart JSON') }
  try { return check(normalizeChart(data)) } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, (e as Error).message) }
}

function chartFromUrl(url: URL): Chart {
  try { return check(chartFromQuery(url.searchParams, getTemplate)) } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, (e as Error).message) }
}

/** Nothing found: a transparent image, so the chart's own theme-aware initials show through. */
const BLANK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'

export function createApp(deps: Deps) {
  const f = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))

  async function svgFor(chart: Chart, origin: string) {
    const imgs = deps.offline ? new Map<string, string>() : await inlineImages(chart, { fetch: f, allow: safeImageUrl })
    return toSVG(chart, { resolve: it => imgs.get(it.id) ?? null, emoji: deps.offline ? 'text' : 'image' })
  }
  async function pngFor(chart: Chart, origin: string, width?: number) {
    const { W, H } = canvasSize(chart.style.aspect)
    const maxW = Math.floor(Math.sqrt(MAX_PIXELS * W / H))
    return deps.renderPng(await svgFor(chart, origin), { width: width ? Math.min(width, maxW) : Math.min(1600, maxW) })
  }
  const imageResponse = async (chart: Chart, format: string, origin: string, width?: number, cache = 'public, max-age=300') => {
    if (format === 'svg') return new Response(await svgFor(chart, origin), { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': cache, ...CORS } })
    const png = await pngFor(chart, origin, width)
    return new Response(png as BodyInit, { headers: { 'content-type': 'image/png', 'cache-control': cache, ...CORS } })
  }

  async function saveChart(env: Env, chart: Chart) {
    if (!env.CHARTS) throw new HttpError(501, 'short links need a CHARTS KV binding')
    const id = newShortId()
    await env.CHARTS.put('c:' + id, JSON.stringify(chart))
    return id
  }
  async function loadChart(env: Env, id: string) {
    if (!/^[A-Za-z0-9]{6,12}$/.test(id) || !env.CHARTS) return null
    const raw = await env.CHARTS.get('c:' + id)
    return raw ? normalizeChart(JSON.parse(raw)) : null
  }

  function runtime(env: Env, origin: string): AgentRuntime {
    return {
      baseUrl: origin,
      renderSvg: c => svgFor(c, origin),
      renderPng: (c, a) => pngFor(c, origin, Math.round(1200 * clampScale(a.scale))),
      shorten: env.CHARTS ? async c => `${origin}/c/${await saveChart(env, c)}` : undefined,
    }
  }

  async function mcp(req: Request, env: Env, origin: string): Promise<Response> {
    if (req.method === 'GET') return new Response('twobytwo MCP endpoint. POST JSON-RPC 2.0 (streamable HTTP, stateless).', { status: 405, headers: { allow: 'POST', ...CORS } })
    let msg: unknown
    const raw = await req.text()
    if (raw.length > MAX_BODY) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'request too large' } }, 413)
    try { msg = JSON.parse(raw) } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) }
    const handle = async (m: { id?: unknown; method?: string; params?: Record<string, unknown> }) => {
      if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.method !== 'string') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }
      const id = m.id ?? null
      if (m.id === undefined) return null // notification
      switch (m.method) {
        case 'initialize':
          return { jsonrpc: '2.0', id, result: { protocolVersion: SUPPORTED_PROTOCOLS.includes(m.params?.protocolVersion as string) ? m.params!.protocolVersion : SUPPORTED_PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'twobytwo', version: '0.1.0' }, instructions: 'Make 2x2 / alignment / aura charts. Typical flow: list_templates → create_chart (with items shorthand "@handle:x,y; ...") → render_chart (png). x/y are 0–100, 100 = right/top.' } }
        case 'ping': return { jsonrpc: '2.0', id, result: {} }
        case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: agentTools } }
        case 'tools/call': {
          const p = m.params ?? {}
          const result = await callTool(runtime(env, origin), String(p.name), (p.arguments as Record<string, unknown>) ?? {})
          return { jsonrpc: '2.0', id, result }
        }
        default: return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${m.method}` } }
      }
    }
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map(handle))).filter(Boolean)
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS })
    }
    const out = await handle(msg as never)
    return out ? json(out) : new Response(null, { status: 202, headers: CORS })
  }

  async function avatar(platform: string, handle: string, ctx: Ctx): Promise<Response> {
    if (!AVATAR_PLATFORMS.has(platform)) throw new HttpError(400, 'unknown platform')
    const ok = platform === 'domain' ? /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(handle) : /^[A-Za-z0-9_.-]{1,64}$/.test(handle) && !handle.includes('..')
    if (!ok) throw new HttpError(400, 'bad handle')
    const headers = { ...CORS, 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" }
    const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
    const key = new Request(`https://avatar.cache/${platform}/${handle.toLowerCase()}`)
    if (cache) { const hit = await cache.match(key); if (hit) return hit }
    let res: Response | null = null
    if (!deps.offline) {
      const img = await fetchAvatar(platform, handle, { fetch: f, timeoutMs: 7000 })
      if (img) res = new Response(img.bytes as unknown as BodyInit, { headers: { ...headers, 'content-type': img.type } })
    }
    if (!res) res = new Response(BLANK, { headers: { ...headers, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=600', 'x-avatar-fallback': '1' } })
    if (cache) ctx.waitUntil(cache.put(key, res.clone()))
    return res
  }

  async function sharePage(req: Request, env: Env, id: string, origin: string): Promise<Response> {
    const chart = await loadChart(env, id)
    if (!chart) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('not found', { status: 404 })
    const shell = env.ASSETS ? await (await env.ASSETS.fetch(new Request(origin + '/index.html'))).text() : '<!doctype html><html><head></head><body><div id="root"></div></body></html>'
    const title = esc(chart.title)
    const desc = esc(chart.subtitle || `${chart.axes.x.min} ↔ ${chart.axes.x.max} · ${chart.axes.y.min} ↔ ${chart.axes.y.max} · ${chart.items.length} on the chart. Make your own on twobytwo.`)
    const img = `${origin}/api/charts/${id}.png`
    const meta = `
<title>${title} · twobytwo</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="${img}">
<meta property="og:url" content="${origin}/c/${id}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${img}">
<script>window.__TBT_CHART__=${JSON.stringify(chart).replace(/</g, '\\u003c')}</script>`
    const html = shell.replace(/<title>[\s\S]*?<\/title>/, () => '').replace('</head>', () => meta + '\n</head>')
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } })
  }

  async function route(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(req.url)
    const origin = url.origin
    const p = url.pathname
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })

    if (p === '/mcp' || p === '/mcp/') return mcp(req, env, origin)
    if (p === '/llms.txt') return new Response(llmsTxt(origin), { headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } })
    if (p === '/schema.json') return json(chartJsonSchema)
    if (p === '/openapi.json') return json(openApi(origin))

    if (p === '/api/stars') {
      // the landing page's live star count, cached at the edge so visitors don't each hit GitHub's rate limit
      const repo = url.searchParams.get('repo') || ''
      if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repo)) return err('repo must be owner/name')
      if (deps.offline) return json({ repo, stars: null })
      const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
      const key = new Request(`https://stars.twobytwo/${repo.toLowerCase()}`)
      const hit = cache ? await cache.match(key) : undefined
      if (hit) return hit
      let stars: number | null = null
      try {
        const r = await (deps.fetch ?? fetch)(`https://api.github.com/repos/${repo}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'twobytwo' } })
        if (r.ok) { const j = await r.json() as { stargazers_count?: unknown }; if (typeof j.stargazers_count === 'number') stars = j.stargazers_count }
      } catch { /* GitHub unreachable: no count */ }
      const res = json({ repo, stars }, 200, { 'cache-control': `public, max-age=${stars == null ? 60 : 600}` })
      if (cache) ctx.waitUntil(cache.put(key, res.clone()))
      return res
    }
    if (p === '/api/templates') return json({ categories, templates: templates.map(t => ({ id: t.id, name: t.name, category: t.category, blurb: t.blurb, chart: t.chart, editor: `${origin}/new?template=${t.id}` })) })
    if (p.startsWith('/api/templates/')) {
      const t = getTemplate(p.split('/')[3] ?? '')
      return t ? json(t) : err('template not found', 404)
    }

    let m = p.match(/^\/api\/render(?:\.(png|svg))?$/)
    if (m) {
      const chart = req.method === 'POST' ? await readChart(req) : chartFromUrl(url)
      const format = m[1] || url.searchParams.get('format') || 'png'
      if (format !== 'png' && format !== 'svg') throw new HttpError(400, 'format must be png or svg')
      const w = Number(url.searchParams.get('width')) || undefined
      return imageResponse(chart, format, origin, w && Math.min(4096, Math.max(200, w)))
    }
    if (p === '/api/describe') {
      const chart = req.method === 'POST' ? await readChart(req) : chartFromUrl(url)
      return new Response(describeChart(chart), { headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } })
    }
    if (p === '/api/encode' && req.method === 'POST') {
      const chart = await readChart(req)
      const code = encodeChart(chart)
      return json({ code, url: `${origin}/c#c=${code}` })
    }

    if (p === '/api/charts' && req.method === 'POST') {
      const chart = await readChart(req)
      const id = await saveChart(env, chart)
      return json({ id, url: `${origin}/c/${id}`, image: `${origin}/api/charts/${id}.png`, svg: `${origin}/api/charts/${id}.svg` }, 201)
    }
    m = p.match(/^\/api\/charts\/([A-Za-z0-9]+)(?:\.(png|svg|json))?$/)
    if (m) {
      const chart = await loadChart(env, m[1])
      if (!chart) return err('chart not found', 404)
      if (!m[2] || m[2] === 'json') return json(chart, 200, { 'cache-control': 'public, max-age=60' })
      return imageResponse(chart, m[2], origin, undefined, 'public, max-age=86400')
    }

    m = p.match(/^\/api\/avatar\/([a-z]+)\/(.+)$/)
    if (m) { let h: string; try { h = decodeURIComponent(m[2]) } catch { throw new HttpError(400, 'bad handle') } return avatar(m[1], h, ctx) }
    if (p.startsWith('/api/')) return err('not found', 404)

    m = p.match(/^\/c\/([A-Za-z0-9]{6,12})$/)
    if (m) return sharePage(req, env, m[1], origin)

    if (p === '/og.png' || p === '/og') {
      // the designed card in public/og.png wins; the rendered template is the fallback
      if (p === '/og.png' && env.ASSETS) { const a = await env.ASSETS.fetch(req); if (a.ok && /image\//.test(a.headers.get('content-type') || '')) return a }
      const t = getTemplate('x-poster-types')!
      return imageResponse(t.chart, 'png', origin, 1200, 'public, max-age=86400')
    }

    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('not found', { status: 404 })
  }

  return {
    async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
      try { return await route(req, env, ctx) } catch (e) {
        if (e instanceof HttpError) return err(e.message, e.status)
        console.error(e)
        return err('internal error: ' + (e as Error).message, 500)
      }
    },
  }
}

export { decodeChart }
