import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

/** Optional on-disk cache for upstream avatar fetches (deterministic screenshots, offline dev). */
function cachedFetch(dir?: string): typeof fetch | undefined {
  if (!dir) return undefined
  mkdirSync(dir, { recursive: true })
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const key = join(dir, createHash('sha1').update(url).digest('hex'))
    if (existsSync(key + '.bin')) return new Response(readFileSync(key + '.bin'), { headers: { 'content-type': readFileSync(key + '.type', 'utf8') } })
    const r = await fetch(input, init)
    if (!r.ok) return r
    const buf = Buffer.from(await r.arrayBuffer())
    const type = r.headers.get('content-type') || 'application/octet-stream'
    writeFileSync(key + '.bin', buf); writeFileSync(key + '.type', type)
    return new Response(buf, { headers: { 'content-type': type } })
  }) as typeof fetch
}

/** Mounts the Cloudflare worker API (/api, /mcp, /llms.txt …) on the Vite dev server. */
function devApi(): Plugin {
  return {
    name: 'twobytwo-dev-api',
    configureServer(server) {
      const kv = new Map<string, string>()
      const env = { CHARTS: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => { kv.set(k, v) } } }
      let app: { fetch(r: Request, e: unknown, c: unknown): Promise<Response> } | null = null
      const fontDir = join(process.cwd(), 'assets/fonts')
      const getApp = async () => {
        if (app) return app
        const mod = await server.ssrLoadModule('/worker/app.ts')
        const { Resvg } = await import('@resvg/resvg-js')
        const fontFiles = readdirSync(fontDir).filter(f => f.endsWith('.ttf')).map(f => join(fontDir, f))
        app = mod.createApp({
          offline: process.env.TWOBYTWO_OFFLINE === '1',
          fetch: cachedFetch(process.env.TWOBYTWO_AVATAR_CACHE),
          renderPng: async (svg: string, o?: { width?: number }) => new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Inter Tight' }, fitTo: o?.width ? { mode: 'width', value: o.width } : { mode: 'zoom', value: 2 } }).render().asPng(),
        })
        return app!
      }
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || '/'
        if (!/^\/(api\/|mcp|llms\.txt|schema\.json|openapi\.json|og\.png)/.test(url)) return next()
        try {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const body = chunks.length ? Buffer.concat(chunks) : undefined
          const request = new Request(`http://${req.headers.host}${url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body })
          const r = await (await getApp()).fetch(request, env, { waitUntil() {} })
          res.statusCode = r.status
          r.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch (e) { next(e) }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), devApi()],
  publicDir: 'public',
  server: { port: 5173 },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 },
})
