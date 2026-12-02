/**
 * Server-side avatar lookup. unavatar.io alone rate-limits hard, so each platform tries a direct
 * source first and falls back down a chain. Every image URL that comes out of a JSON API is checked
 * against a host allowlist before it is fetched (no open proxy / SSRF).
 */
export type AvatarImage = { bytes: Uint8Array; type: string }

const IMAGE_HOSTS = new Set(['pbs.twimg.com', 'abs.twimg.com', 'cdn.bsky.app', 'avatars.githubusercontent.com', 'github.com', 'unavatar.io', 'www.google.com', 'yt3.ggpht.com'])
const RASTER = /^image\/(png|jpe?g|webp|gif|avif)$/
const MAX_BYTES = 2_000_000

const okUrl = (url: unknown): url is string => {
  if (typeof url !== 'string') return false
  try { const u = new URL(url); return u.protocol === 'https:' && IMAGE_HOSTS.has(u.hostname) } catch { return false }
}

type F = typeof fetch
const timeout = (ms: number) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined)

async function image(f: F, url: string, ms: number): Promise<AvatarImage | null> {
  if (!okUrl(url)) return null
  const r = await f(url, { headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' }, signal: timeout(ms) })
  const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!r.ok || !RASTER.test(type)) return null
  if (Number(r.headers.get('content-length') || 0) > MAX_BYTES) return null
  const bytes = new Uint8Array(await r.arrayBuffer())
  return bytes.length >= 8 && bytes.length <= MAX_BYTES ? { bytes, type } : null
}

async function jsonField(f: F, url: string, pick: (j: any) => unknown, ms: number): Promise<string | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await f(url, { headers: { accept: 'application/json' }, signal: timeout(ms) })
  if (!r.ok) return null
  const v = pick(await r.json())
  return okUrl(v) ? v : null
}

const bigger = (u: string) => u.replace(/_normal(\.\w+)$/, '_400x400$1')

/** Ordered sources per platform. Each returns an image or null; throwing counts as a miss. */
function sources(platform: string, handle: string, f: F, ms: number): (() => Promise<AvatarImage | null>)[] {
  const h = encodeURIComponent(handle)
  const viaJson = (url: string, pick: (j: any) => unknown) => async () => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const u = await jsonField(f, url, pick, ms)
    return u ? image(f, bigger(u), ms) : null
  }
  const unavatar = () => image(f, platform === 'domain' ? `https://unavatar.io/${handle}?fallback=false` : `https://unavatar.io/${platform}/${h}?fallback=false`, ms)
  switch (platform) {
    case 'x': return [
      viaJson(`https://api.fxtwitter.com/${h}`, j => j?.user?.avatar_url),
      viaJson(`https://api.vxtwitter.com/${h}`, j => j?.profile_image_url),
      unavatar,
    ]
    case 'github': return [() => image(f, `https://github.com/${h}.png?size=256`, ms), unavatar]
    case 'bluesky': return [
      viaJson(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(handle.includes('.') ? handle : handle + '.bsky.social')}`, j => j?.avatar),
      unavatar,
    ]
    case 'domain': return [
      () => image(f, `https://www.google.com/s2/favicons?domain=${h}&sz=256`, ms),
      unavatar,
    ]
    default: return [unavatar]
  }
}

export async function fetchAvatar(platform: string, handle: string, opts: { fetch?: F; timeoutMs?: number } = {}): Promise<AvatarImage | null> {
  const f = opts.fetch ?? fetch
  const clean = handle.replace(/^@/, '').toLowerCase()
  for (const src of sources(platform, clean, f, opts.timeoutMs ?? 6000)) {
    try { const img = await src(); if (img) return img } catch { /* next source */ }
  }
  return null
}
