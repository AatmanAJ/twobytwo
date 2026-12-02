import type { Chart, Item } from './types'
import { avatarUrl, emojiUrl, cleanDomain } from './model'
import { PLATFORMS } from './types'
import { fetchAvatar } from './avatars'

const toB64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/**
 * Fetch every avatar/emoji image and return item-id → data: URI, so the SVG is
 * self-contained (needed for PNG rasterisers and canvas export).
 */
/** Hosts a server may fetch avatars from. Anything else is left as a monogram (no open proxy / SSRF). */
export const SAFE_IMAGE_HOSTS = ['unavatar.io', 'cdn.jsdelivr.net', 'pbs.twimg.com', 'abs.twimg.com', 'avatars.githubusercontent.com', 'github.com', 'yt3.ggpht.com', 'cdn.bsky.app']
export const safeImageUrl = (url: string) => { try { const u = new URL(url); return u.protocol === 'https:' && SAFE_IMAGE_HOSTS.includes(u.hostname) } catch { return false } }

async function readCapped(r: Response, max: number): Promise<Uint8Array | null> {
  const len = Number(r.headers.get('content-length') || 0)
  if (len > max) return null
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); return b.length > max ? null : b }
  const reader = r.body.getReader()
  const parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) { await reader.cancel(); return null }
    parts.push(value)
  }
  const out = new Uint8Array(total)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export async function inlineImages(chart: Chart, opts: {
  fetch?: typeof fetch; proxy?: string; emoji?: boolean; timeoutMs?: number; concurrency?: number
  /** return false to skip a URL (servers pass safeImageUrl) */
  allow?: (url: string) => boolean
} = {}): Promise<Map<string, string>> {
  const f = opts.fetch ?? fetch
  const out = new Map<string, string>()
  const jobs: [Item, string][] = []
  const lookups: Item[] = []
  for (const it of chart.items) {
    if (it.image?.startsWith('data:')) { out.set(it.id, it.image); continue }
    // no proxy (CLI, worker): look profiles and site logos up through the source chain, not one rate-limited host
    if (!opts.proxy && !it.image && ((it.kind === 'domain' && it.domain) || ((PLATFORMS as readonly string[]).includes(it.kind) && it.handle))) { lookups.push(it); continue }
    const url = it.kind === 'emoji' && !it.image ? (opts.emoji === false ? null : emojiUrl(it.emoji || '⭐')) : avatarUrl(it, { proxy: opts.proxy })
    if (url && (!opts.allow || opts.allow(url))) jobs.push([it, url])
  }
  let next = 0
  const worker = async () => {
    while (next < jobs.length) {
      const [it, url] = jobs[next++]
      try {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 6000)
        const r = await f(url, { signal: ctrl.signal })
        clearTimeout(timer)
        if (!r.ok) continue
        const type = (r.headers.get('content-type') || 'image/png').split(';')[0]
        if (!type.startsWith('image/')) continue
        const buf = await readCapped(r, 2_000_000)
        if (!buf || buf.byteLength < 8) continue
        out.set(it.id, `data:${type};base64,${toB64(buf.buffer as ArrayBuffer)}`)
      } catch { /* leave the monogram fallback */ }
    }
  }
  let nextLookup = 0
  const lookupWorker = async () => {
    while (nextLookup < lookups.length) {
      const it = lookups[nextLookup++]
      const domain = it.kind === 'domain' ? cleanDomain(it.domain!) : ''
      const img = await fetchAvatar(it.kind, it.kind === 'domain' ? domain : it.handle!, { fetch: f, timeoutMs: opts.timeoutMs ?? 6000 })
      if (img) out.set(it.id, `data:${img.type};base64,${toB64(img.bytes.buffer as ArrayBuffer)}`)
    }
  }
  await Promise.all([
    ...Array.from({ length: Math.min(opts.concurrency ?? 8, jobs.length) }, worker),
    ...Array.from({ length: Math.min(opts.concurrency ?? 8, lookups.length) }, lookupWorker),
  ])
  return out
}
