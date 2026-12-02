import { describe, it, expect } from 'vitest'
import { fetchAvatar } from '../../src/core'

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])
const png = () => new Response(PNG, { headers: { 'content-type': 'image/png' } })
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } })
const miss = () => new Response('no', { status: 429 })

function mock(routes: Record<string, () => Response>) {
  const seen: string[] = []
  const f = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u)
    seen.push(url)
    const hit = Object.keys(routes).find(k => url.startsWith(k))
    return hit ? routes[hit]() : miss()
  }) as typeof fetch
  return { f, seen }
}

describe('avatar lookup chain', () => {
  it('gets X photos from a direct source at full size, without touching unavatar', async () => {
    const { f, seen } = mock({
      'https://api.fxtwitter.com/karpathy': () => json({ user: { avatar_url: 'https://pbs.twimg.com/profile_images/1/abc_normal.jpg' } }),
      'https://pbs.twimg.com/': png,
    })
    const img = await fetchAvatar('x', '@Karpathy', { fetch: f })
    expect(img?.type).toBe('image/png')
    expect(seen).toContain('https://pbs.twimg.com/profile_images/1/abc_400x400.jpg')
    expect(seen.some(u => u.includes('unavatar'))).toBe(false)
  })
  it('falls down the chain when a source is rate-limited', async () => {
    const { f, seen } = mock({ 'https://unavatar.io/x/dhh': png })
    expect(await fetchAvatar('x', 'dhh', { fetch: f })).not.toBeNull()
    expect(seen.length).toBe(3)
  })
  it('uses site favicons for domains and GitHub directly', async () => {
    const a = mock({ 'https://www.google.com/s2/favicons?domain=openai.com': png })
    expect(await fetchAvatar('domain', 'openai.com', { fetch: a.f })).not.toBeNull()
    const b = mock({ 'https://github.com/torvalds.png': png })
    expect(await fetchAvatar('github', 'torvalds', { fetch: b.f })).not.toBeNull()
  })
  it('never fetches an image URL on a host outside the allowlist', async () => {
    const { f, seen } = mock({ 'https://api.fxtwitter.com/evil': () => json({ user: { avatar_url: 'https://169.254.169.254/latest/meta-data' } }), 'https://169.254.169.254': png })
    expect(await fetchAvatar('x', 'evil', { fetch: f })).toBeNull()
    expect(seen.some(u => u.includes('169.254'))).toBe(false)
  })
  it('rejects SVG and non-image answers', async () => {
    const { f } = mock({ 'https://github.com/x.png': () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }) })
    expect(await fetchAvatar('github', 'x', { fetch: f })).toBeNull()
  })
})
