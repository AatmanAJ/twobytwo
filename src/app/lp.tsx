import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { IsoBoard, IsoStack, Stripes, STRIPES, Dust, PlotYourself, glyphUri, proj, planeMatrix, sides, topFace, pts, type Token, type Glyph, type Cam } from './iso'
import { normalizeChart, layout, itemArea, templates, type Chart, type Item } from '../core'
import { ChartView } from './ChartView'
import { Icon } from './icons'
import { Link, REPO } from './ui'
import { BRANDS } from './brands'
import { Face, BrandMark, reducedMotion } from './demos'

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
const easeIO = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)
const QUADS = ['Thread professor', 'Ships & teaches', 'Shitposter', 'Silent shipper'] // TL TR BL BR
const quadOf = (x: number, y: number) => (y >= 50 ? 0 : 2) + (x >= 50 ? 1 : 0)

/** Serif-italic emphasis inside a display heading. */
export const Em = ({ children }: { children: ReactNode }) => <em className="serif">{children}</em>

/** Pulls its child a little toward the pointer, and lets go with a spring. */
export function Magnet({ children, pull = 0.28 }: { children: ReactNode; pull?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const move = (e: RPointerEvent) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse' || reducedMotion()) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${(e.clientX - r.left - r.width / 2) * pull}px`)
    el.style.setProperty('--my', `${(e.clientY - r.top - r.height / 2) * pull}px`)
  }
  const leave = () => { ref.current?.style.setProperty('--mx', '0px'); ref.current?.style.setProperty('--my', '0px') }
  return <span className="magnet" ref={ref} onPointerMove={move} onPointerLeave={leave}>{children}</span>
}

/** Cards lean toward the pointer and catch a little light. Attach to the grid, it finds the card. */
export function tilt(e: RPointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const card = (e.target as Element).closest<HTMLElement>('[data-tilt]')
  if (!card) return
  const r = card.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
  card.style.setProperty('--rx', `${(0.5 - y) * 7}deg`)
  card.style.setProperty('--ry', `${(x - 0.5) * 9}deg`)
  card.style.setProperty('--gx', `${x * 100}%`)
  card.style.setProperty('--gy', `${y * 100}%`)
}

export function StarButton({ big }: { big?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const burst = () => {
    const el = ref.current
    if (!el || reducedMotion()) return
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('i')
      s.className = 'spark'
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4, d = 46 + Math.random() * 50
      s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d}px`)
      s.style.setProperty('--s', String(0.5 + Math.random() * 0.9))
      el.appendChild(s)
      setTimeout(() => s.remove(), 900)
    }
  }
  return (
    <a ref={ref} href={REPO} target="_blank" rel="noreferrer" className={'star-btn' + (big ? ' big' : '')} onClick={burst} data-testid={big ? 'star-big' : undefined}>
      <span className="star-ic"><Icon name="star" size={big ? 18 : 14} /></span>
      Star on GitHub
    </a>
  )
}

// =====================================================================================
// HERO — a white sheet on black, cut by the warm stripes. The 2×2 sits on it as an object.
// =====================================================================================
const SEED: Token[] = [
  { id: 'karpathy', kind: 'x', handle: 'karpathy', label: '@karpathy', x: 84, y: 88, real: true, delay: 500 },
  { id: 'simonw', kind: 'x', handle: 'simonw', label: '@simonw', x: 58, y: 64, real: true, delay: 620 },
  { id: 'swyx', kind: 'x', handle: 'swyx', label: '@swyx', x: 93, y: 74, real: true, delay: 740 },
  { id: 'rauchg', kind: 'x', handle: 'rauchg', label: '@rauchg', x: 72, y: 75, real: true, delay: 860 },
  { id: 'thread', kind: 'ghost', glyph: 'thread', label: 'thread guy', x: 34, y: 86, delay: 980 },
  { id: 'course', kind: 'ghost', glyph: 'coin', label: 'course seller', x: 12, y: 64, delay: 1060 },
  { id: 'reply', kind: 'ghost', glyph: 'reply', label: 'reply guy', x: 10, y: 24, delay: 1140 },
  { id: 'me', kind: 'ghost', glyph: 'me', label: 'me, honestly', x: 28, y: 14, delay: 1220 },
  { id: 'silent', kind: 'ghost', glyph: 'box', label: 'silent shipper', x: 80, y: 20, delay: 1300 },
  { id: 'side', kind: 'ghost', glyph: 'hash', label: 'side project #47', x: 58, y: 12, delay: 1380 },
]
type Preset = { name: string; tpl: string; quads: [string, string, string, string]; axes: [string, string, string, string] }
const PRESETS: Preset[] = [
  { name: 'What kind of poster are you?', tpl: 'x-poster-types', quads: ['Thread professor', 'Ships & teaches', 'Shitposter', 'Silent shipper'], axes: ['Just yaps', 'Actually ships', 'Idiot / engagement bait', 'Teaches real stuff'] },
  { name: 'Aura chart', tpl: 'x-aura', quads: ['Mysterious', 'Main character', 'Cringe', 'NPC'], axes: ['Tries too hard', 'Effortless', 'Negative aura', 'Infinite aura'] },
  { name: 'Which AI creator to follow', tpl: 'ai-creators', quads: ['Explainer', 'Ships & teaches', 'Hype merchant', 'Quiet builder'], axes: ['Just talks', 'Actually ships', 'Hype and engagement bait', 'Teaches you real stuff'] },
  { name: 'Should you follow them?', tpl: 'x-follow-worthy', quads: ['Fun follow', 'Must follow', 'Mute', 'Bookmark only'], axes: ['Low signal', 'High signal', 'Boring', 'Entertaining'] },
]
export const HERO_QUADS = PRESETS[0].quads
const itemsParam = (ts: Token[]) => encodeURIComponent(ts.map(t => (t.kind === 'ghost' ? `"${t.label}"` : '@' + t.handle) + `:${Math.round(t.x)},${Math.round(t.y)}`).join('; '))

export function Hero() {
  const [tokens, setTokens] = useState<Token[]>(SEED)
  const [you, setYou] = useState<string | null>(null)
  const [pi, setPi] = useState(0)
  const P = PRESETS[pi]
  const link = useMemo(() => `/new?template=${P.tpl}&items=` + itemsParam(tokens), [tokens, P.tpl])
  const yt = tokens.find(t => t.id === 'you')
  const youQuad = yt ? P.quads[(yt.y >= 50 ? 0 : 2) + (yt.x >= 50 ? 1 : 0)] : undefined
  const touched = useRef(false)
  const moved = useCallback((id: string, x: number, y: number) => { touched.current = true; setTokens(ts => ts.map(t => (t.id === id ? { ...t, x, y } : t))) }, [])
  const add = (h: string) => {
    setYou(h)
    setTokens(ts => [...ts.filter(t => t.id !== 'you'), { id: 'you', kind: 'x', handle: h, label: '@' + h, x: 56, y: 40, real: true }])
  }
  return (
    <header className="hero">
      <div className="hero-top">
        <div className="lsheet lsheet-w">
          <div className="hero-copy">
            <p className="ey rise" style={{ ['--d' as string]: '.05s' } as CSSProperties}>The 2×2 chart maker</p>
            <h1 className="display">
              <span className="ln"><span style={{ ['--d' as string]: '.12s' } as CSSProperties}>Put everyone</span></span>
              <span className="ln"><span style={{ ['--d' as string]: '.22s' } as CSSProperties}>in their <em>place.</em></span></span>
            </h1>
            <p className="lede rise" style={{ ['--d' as string]: '.36s' } as CSSProperties}>The free, open-source way to make the 2×2 charts your timeline argues about. Type a handle, drag them where they belong, post it.</p>
            <div className="hero-btns rise" style={{ ['--d' as string]: '.46s' } as CSSProperties}>
              <Magnet><Link to={link} className="kb kb-ink" data-testid="hero-cta">{you ? 'Open this board in the editor' : 'Make a chart'}<Icon name="arrow" size={12} className="nudge" /></Link></Magnet>
              <a href="#templates" className="kb kb-text">See templates</a>
            </div>
            <div className="hero-plot rise" style={{ ['--d' as string]: '.56s' } as CSSProperties}>
              <PlotYourself onAdd={add} done={you} quad={youQuad} />
            </div>
          </div>
          <IsoBoard className="hero-board plane" tokens={tokens} quads={P.quads} axes={P.axes} onMove={moved} onAxis={() => setPi(i => (i + 1) % PRESETS.length)} testid="hero-board" cy={0.5} fit={1.08} />
          <p className="hero-fig rise" style={{ ['--d' as string]: '.9s' } as CSSProperties}><span>Fig. {pi + 1}</span><em key={P.name}>{P.name}</em><i className="lg-only"> · drag anyone, click an axis to switch charts</i></p>
        </div>
      </div>
      <Stripes className="hero-band" notches={['var(--in)', 'calc(100% - var(--in))']} />
      <div className="hero-bot">
        <div className="lsheet lsheet-k">
          <div className="works">
            <span className="works-k">Plots anyone on</span>
            <div className="works-row">
              {BRANDS.map(b => <span key={b.id} className="work" title={b.name} style={{ ['--brand' as string]: /000000|181717/.test(b.color) ? '#fff' : b.color } as CSSProperties}><BrandMark id={b.id} size={15} /><em>{b.name}</em></span>)}
              <span className="work"><Icon name="globe" size={15} /><em>Any website</em></span>
            </div>
          </div>
          <a href="#format" className="scroll-btn" aria-label="Scroll down"><Icon name="arrow" size={13} /></a>
        </div>
      </div>
      <div className="hero-dust"><Dust /></div>
    </header>
  )
}

// =====================================================================================
// THE FORMAT — what a chart is made of, pulled apart.
// =====================================================================================
export function Format() {
  return (
    <section className="sec sec-format" id="format">
      <div className="lsheet lsheet-w format">
        <div className="frame dashed format-art reveal"><IsoStack /><span className="frame-tag">Fig. 2 · A chart, exploded</span></div>
        <div className="format-copy reveal">
          <p className="ey">The format</p>
          <h2 className="display">Two axes. Four arguments. <em>Ten thousand replies.</em></h2>
          <p className="lede">The 2×2 is the internet’s favourite way to start a fight: who ships, who yaps, who has aura, which degree is cooked. twobytwo makes one in a minute, and makes it look like you spent an hour.</p>
          <ul className="spec">
            <li><b>{templates.length}</b><span>templates to remix</span></li>
            <li><b>10</b><span>themes, five sizes</span></li>
            <li><b>100+</b><span>people on one chart</span></li>
          </ul>
          <a href="#how" className="kb kb-ink">See how it works<Icon name="arrow" size={12} className="nudge" /></a>
        </div>
      </div>
    </section>
  )
}

// =====================================================================================
// WHY — four claims in dashed cards; the big one has the stripes ramping up and to the right.
// =====================================================================================
export function Why() {
  return (
    <section className="sec sec-why">
      <div className="why-head reveal">
        <p className="ey center">Why twobytwo</p>
        <h2 className="display">Everything you’d want.<br />Nothing you’d <em>pay for.</em></h2>
      </div>
      <div className="why-grid">
        <article className="card dashed wide ramp-card reveal">
          <header><h3>Made for the timeline</h3><KeyCap icon="download" /></header>
          <p>2400px PNGs sized for X, square to story. Names never collide and nobody sits on a line.</p>
          <IsoSizes />
          <svg className="ramp" viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true">
            {STRIPES.map((c, i) => <path key={c} d={`M-10 ${92 + i * 11}H300C360 ${92 + i * 11} 380 ${-8 + i * 11} 450 ${-8 + i * 11}H620`} stroke={c} strokeWidth="11.5" fill="none" pathLength={1} style={{ ['--i' as string]: i } as CSSProperties} />)}
          </svg>
        </article>
        <article className="card dashed reveal">
          <header><h3>No account</h3><KeyCap icon="link" /></header>
          <div className="why-pack" aria-hidden="true">
            <svg className="mini2" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="2" /><path d="M20 4V36M4 20H36" /><circle cx="29" cy="11" r="3.2" className="r" /><circle cx="11" cy="28" r="3.2" /><circle cx="27" cy="27" r="3.2" /></svg>
            <div className="why-link"><span>twobytwo.app/c#c=</span><i>eJyrVkrOz0tXslIqLUotKkksLs7MyVUKSk3OL0pVslJyzcvJL0pNsVKq0lEqSExOzs8LTkksSczLTlWyMjI0NjDQUcpMTVfNykwFAMfoFTY</i></div>
          </div>
          <p>Charts save in your browser. A link carries the whole chart, so anyone can open it and post their own take.</p>
        </article>
        <article className="card dashed reveal">
          <header><h3>Every profile</h3><KeyCap icon="users" /></header>
          <PasteDemo />
          <p>X, GitHub, Bluesky, YouTube, Instagram, TikTok, Reddit, Twitch, Threads. A website gives you its logo.</p>
        </article>
        <article className="card dashed wide reveal">
          <header><h3>Yours to fork</h3><KeyCap icon="terminal" /></header>
          <p>MIT licensed, no tracking, no watermark tax. Self-host it on Cloudflare with one command.</p>
          <pre className="why-term" aria-hidden="true"><span className="pr">$</span> git clone {REPO.replace('https://', '')}{'\n'}<span className="pr">$</span> npm i && npm run deploy{'\n'}<span className="ok">✓</span> Deployed to <u>your-own.workers.dev</u></pre>
        </article>
      </div>
    </section>
  )
}

/** Five export sizes as isometric sheets; they fan apart when the card is hovered. */
const SIZES: [string, number, number][] = [['1.91:1', 1.91, 1], ['16:9', 16, 9], ['4:5', 4, 5], ['9:16', 9, 16], ['1:1', 1, 1]]
function IsoSizes() {
  const W = 330, H = 220
  const C: Cam = { a: 45 * Math.PI / 180, e: 30 * Math.PI / 180, k: 2.1, ox: 118, oy: 150 }
  return (
    <svg className="sizes" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {SIZES.map(([name, a, b], i) => {
        const m = 46 / Math.max(a, b), w = a * m, h = b * m
        const x0 = 50 - w / 2, x1 = 50 + w / 2, y0 = 50 - h / 2, y1 = 50 + h / 2
        const sd = sides(C, x0, x1, y0, y1, 0, -2.2)
        const [rx, ry] = proj(C, x1, 50, 0)
        const ty = 150 - i * 24 + 16
        return (
          <g key={name} className="sz" style={{ ['--i' as string]: i } as CSSProperties}>
            <polygon className="sz-side" points={pts(sd.right)} /><polygon className="sz-side" points={pts(sd.front)} />
            <polygon className={'sz-top' + (i === SIZES.length - 1 ? ' last' : '')} points={pts(topFace(C, x0, x1, y0, y1, 0))} />
            <g transform={planeMatrix(C, 0)}><path className="sz-cross" d={`M${x0 + 3},50H${x1 - 3}M50,${100 - y1 + 3}V${100 - y0 - 3}`} /></g>
            <path className="sz-lead" d={`M${rx.toFixed(1)},${ry.toFixed(1)} L${(W - 74).toFixed(1)},${ty}`} />
            <g className="sz-tag" transform={`translate(${W - 72} ${ty})`}><rect x="0" y="-8" width={name.length * 6.4 + 10} height="16" rx="2" /><text x="5" y="3.6">{name}</text></g>
          </g>
        )
      })}
    </svg>
  )
}

/** "Every profile": a pasted link turns into the person, over and over. */
const PASTES: { url: string; item: Partial<Item>; name: string }[] = [
  { url: 'x.com/karpathy', item: { kind: 'x', handle: 'karpathy' }, name: '@karpathy' },
  { url: 'github.com/torvalds', item: { kind: 'github', handle: 'torvalds' }, name: 'torvalds' },
  { url: 'anthropic.com', item: { kind: 'domain', domain: 'anthropic.com' }, name: 'Anthropic' },
  { url: 'youtube.com/@3blue1brown', item: { kind: 'youtube', handle: '3blue1brown' }, name: '3Blue1Brown' },
]
function PasteDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0), [n, setN] = useState(0)
  useEffect(() => {
    const el = ref.current!
    let on = false, t = 0
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting })
    io.observe(el)
    const id = setInterval(() => {
      if (!on || reducedMotion()) return
      t++
      setN(c => { const L = PASTES[i].url.length; if (c < L + 14) return c + 1; setI(v => (v + 1) % PASTES.length); return 0 })
    }, 55)
    return () => { clearInterval(id); io.disconnect(); void t }
  }, [i])
  const p = PASTES[i], L = p.url.length, typed = reducedMotion() ? p.url : p.url.slice(0, Math.min(n, L)), done = reducedMotion() || n >= L + 2
  return (
    <div className="paste" ref={ref} aria-hidden="true">
      <div className="paste-in"><Icon name="link" size={13} /><span>{typed}</span>{!done && <i className="caret" />}</div>
      <span className="paste-arrow">→</span>
      <span className={'paste-out' + (done ? ' in' : '')} key={i}>
        <Face item={{ ...p.item, name: p.name } as Item} size={34} />
        <em>{p.name}</em>
      </span>
    </div>
  )
}

/** The little keycap in a card corner, as in the reference. Presses when the card is hovered. */
function KeyCap({ icon }: { icon: string }) {
  return <span className="keycap" aria-hidden="true"><Icon name={icon} size={13} /></span>
}

// =====================================================================================
// STORY — one chart, pinned, that changes as you scroll.
// =====================================================================================
const CAST: (Partial<Item> & { t: string })[] = [
  { id: 's1', kind: 'x', handle: 'karpathy', name: 'karpathy', x: 84, y: 86, t: '@karpathy' },
  { id: 's2', kind: 'x', handle: 'simonw', name: 'simonw', x: 61, y: 67, t: '@simonw' },
  { id: 's3', kind: 'x', handle: 'rauchg', name: 'rauchg', x: 66, y: 91, t: '@rauchg' },
  { id: 's4', kind: 'domain', domain: 'cursor.com', name: 'Cursor', x: 89, y: 61, t: 'cursor.com' },
  { id: 's5', kind: 'image', image: glyphUri('reply'), name: 'reply guys', x: 30, y: 34, t: '"reply guys"' },
  { id: 's6', kind: 'image', image: glyphUri('box'), name: 'silent shippers', x: 76, y: 24, t: '"silent shippers"' },
  { id: 's7', kind: 'image', image: glyphUri('coin'), name: 'course sellers', x: 22, y: 70, t: '"course sellers"' },
  { id: 'me', kind: 'image', image: glyphUri('me'), name: 'me, honestly', x: 18, y: 20, t: '"me, honestly"' },
]
const ME_TO = [78, 74] as const
const LOOKS = [['paper', 'Paper', '#FFFFFF', '#0B0B0B'], ['sunset', 'Sunset', '#FAF8F5', '#EE5522'], ['ink', 'Ink', '#0A0A0A', '#F7882F'], ['blueprint', 'Blueprint', '#0F2A5F', '#7FD1FF'], ['midnight', 'Midnight', '#0A0A0A', '#5FD38D']] as const
// the crowd is archetypes, not fake people: every name is a type of poster, with its badge
const PRE: [string, Glyph][] = [['reply', 'reply'], ['thread', 'thread'], ['course', 'coin'], ['vibe', 'me'], ['build', 'box'], ['ratio', 'hash'], ['prompt', 'grid'], ['alpha', 'nft'], ['growth', 'bars'], ['doom', 'pen']]
const SUF = ['guy', 'lord', 'bro', 'enjoyer', 'maxi', 'farmer', 'poster', 'merchant', 'goblin']
const EXTRAS: Partial<Item>[] = (() => {
  let s = 20261201
  const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const hubs = [[70, 72], [30, 68], [68, 30], [26, 26], [50, 50], [84, 44]]
  return Array.from({ length: 88 }, (_, i) => {
    const [pre, g] = PRE[i % PRE.length], suf = SUF[Math.floor(i / PRE.length) % SUF.length], [hx, hy] = hubs[Math.floor(rnd() * hubs.length)]
    const sp = () => (rnd() + rnd() + rnd() - 1.5) * 36
    return { id: 'p' + i, kind: 'image' as const, image: glyphUri(g, '#EDEBE4'), name: `${pre} ${suf}`, x: clamp(hx + sp(), 4, 96), y: clamp(hy + sp(), 4, 96) }
  })
})()

type Frame = { step: number; shown: number; typed: string; mx: number; my: number; look: number; dense: boolean; n: number; sel: boolean }
function frameAt(p: number): Frame {
  const seg = (a: number, b: number) => clamp((p - a) / (b - a))
  const add = seg(0.015, 0.185) * CAST.length
  const i = Math.min(CAST.length - 1, Math.floor(add)), fr = add - i
  const chars = [...CAST[i].t]
  const d = easeIO(seg(0.225, 0.385))
  return {
    step: Math.min(4, Math.floor(p * 5)),
    shown: add >= CAST.length ? CAST.length : i + (fr > 0.72 ? 1 : 0),
    typed: add >= CAST.length || fr > 0.72 ? '' : chars.slice(0, Math.ceil(clamp(fr / 0.6) * chars.length)).join(''),
    mx: Math.round((18 + (ME_TO[0] - 18) * d) * 2) / 2,
    my: Math.round((20 + (ME_TO[1] - 20) * d + Math.sin(Math.PI * d) * 8) * 2) / 2,
    look: p < 0.42 ? 0 : Math.min(4, Math.floor(seg(0.42, 0.6) * 5)),
    dense: p >= 0.615,
    n: Math.round(easeOut(seg(0.625, 0.78)) * EXTRAS.length),
    sel: p > 0.215 && p < 0.39,
  }
}
const short = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(n))

const STEPS = [
  { k: 'Add', h: <>Type a handle. <Em>There they are.</Em></>, p: 'X, GitHub, Bluesky, YouTube and five more. A website gives you its logo. Paste fifty at once and they spread out by themselves.' },
  { k: 'Place', h: <>Drag them where they <Em>belong.</Em></>, p: 'Including yourself. Nobody is checking.' },
  { k: 'Style', h: <>Ten looks. <Em>One click.</Em></>, p: 'Paper, Sunset, Ink, Blueprint, Midnight and five more, in five sizes from square to story.' },
  { k: 'Scale', h: <>Invite the whole <Em>timeline.</Em></>, p: 'The dense layout keeps a hundred people readable. Names sit beside avatars, and whoever can’t fit gets a numbered key.' },
  { k: 'Post', h: <>Post it. Start the <Em>argument.</Em></>, p: 'A 2400px PNG, an SVG, or a link that carries the whole chart, so anyone can remix it and post their own take.' },
]

export function Story() {
  const root = useRef<HTMLElement>(null)
  const likes = useRef<HTMLSpanElement>(null), reposts = useRef<HTMLSpanElement>(null), replies = useRef<HTMLSpanElement>(null)
  const [f, setF] = useState<Frame>(() => frameAt(0))
  const key = useRef('')
  useEffect(() => {
    const el = root.current!
    let raf = 0, cur = -1, on = false
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on && !raf) raf = requestAnimationFrame(tick) }, { rootMargin: '20% 0px' })
    const tick = () => {
      raf = 0
      if (!on) return
      const r = el.getBoundingClientRect(), span = r.height - window.innerHeight
      const target = clamp(-r.top / Math.max(1, span))
      cur = cur < 0 || reducedMotion() ? target : cur + (target - cur) * 0.16
      if (Math.abs(target - cur) < 0.0004) cur = target
      const en = reducedMotion() ? 1 : easeOut(clamp(1 - r.top / (window.innerHeight * 0.95)))
      el.style.setProperty('--en', en.toFixed(4))
      const e = easeIO(clamp((cur - 0.815) / 0.12))
      el.style.setProperty('--p', cur.toFixed(4)); el.style.setProperty('--e', e.toFixed(4))
      el.toggleAttribute('data-flat', en > 0.999 && e < 0.001)
      const fr = frameAt(cur), k = JSON.stringify(fr)
      if (k !== key.current) { key.current = k; setF(fr) }
      const c = easeOut(clamp((cur - 0.86) / 0.13))
      if (likes.current) likes.current.textContent = short(Math.round(c * 24100))
      if (reposts.current) reposts.current.textContent = short(Math.round(c * 1930))
      if (replies.current) replies.current.textContent = short(Math.round(c * 214))
      raf = requestAnimationFrame(tick)
    }
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [])

  const chart: Chart = useMemo(() => {
    const cast = CAST.slice(0, f.shown).map(({ t: _t, ...it }) => (it.id === 'me' ? { ...it, x: f.mx, y: f.my } : it))
    return normalizeChart({
      title: 'What kind of poster are you?',
      subtitle: f.dense ? '' : 'Place your timeline. Be honest.',
      axes: { x: { min: 'Just yaps', max: 'Actually ships' }, y: { min: 'Idiot / engagement bait', max: 'Teaches real stuff' } },
      cells: f.dense ? undefined : ['Thread Professor', 'Ships & Teaches', 'Shitposter', 'Silent Shipper'],
      items: f.dense ? [...cast, ...EXTRAS.slice(0, f.n)] : cast,
      style: f.dense
        ? { theme: 'midnight', aspect: '1:1', font: 'sans', density: 'dense', axisStyle: 'text', guides: true, arrows: false, quadrantTint: false, avatarSize: 46, watermark: false }
        : { theme: LOOKS[f.look][0], aspect: '1:1', font: 'serif', avatarSize: 108, watermark: false },
    })
  }, [f.shown, f.mx, f.my, f.look, f.dense, f.n])
  const cursor = useMemo(() => {
    const L = layout(chart), A = itemArea(chart, L)
    return { left: `${((A.x + (f.mx / 100) * A.w) / L.W) * 100}%`, top: `${((A.y + (1 - f.my / 100) * A.h) / L.H) * 100}%` }
  }, [f.mx, f.my, f.dense]) // eslint-disable-line react-hooks/exhaustive-deps
  // a measuring crosshair: hover the chart and it reads out where you are
  const meas = useRef<HTMLDivElement>(null)
  const measure = (e: RPointerEvent<HTMLDivElement>) => {
    const el = meas.current
    if (!el || e.pointerType !== 'mouse') return
    const L = layout(chart), A = itemArea(chart, L), r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * L.W, py = ((e.clientY - r.top) / r.height) * L.H
    const x = (px - A.x) / A.w, y = 1 - (py - A.y) / A.h
    if (x < 0 || x > 1 || y < 0 || y > 1) { el.classList.remove('on'); return }
    el.classList.add('on')
    el.style.setProperty('--mx', `${((A.x + x * A.w) / L.W) * 100}%`)
    el.style.setProperty('--my', `${((A.y + (1 - y) * A.h) / L.H) * 100}%`)
    const t = el.querySelector('b')!, q = QUADS[quadOf(x * 100, y * 100)]
    el.querySelector('span')!.textContent = `x .${String(Math.round(x * 99)).padStart(2, '0')} · y .${String(Math.round(y * 99)).padStart(2, '0')} →`
    if (t.textContent !== q) t.textContent = q
  }
  const jump = (i: number) => {
    const el = root.current!
    window.scrollTo({ top: el.offsetTop + ((i + 0.5) / 5) * (el.offsetHeight - window.innerHeight), behavior: 'smooth' })
  }

  return (
    <section className="lp-story" ref={root} id="how" data-step={f.step}>
      <div className="story-pin">
        <div className="story-copy">
          <div className="story-rail" role="tablist" aria-label="How it works">
            {STEPS.map((s, i) => <button key={s.k} role="tab" aria-selected={f.step === i} className={f.step === i ? 'on' : f.step > i ? 'past' : ''} onClick={() => jump(i)}><i />{String(i + 1).padStart(2, '0')}<span>{s.k}</span></button>)}
          </div>
          <div className="story-steps">
            {STEPS.map((s, i) => (
              <div key={s.k} className={'story-step' + (f.step === i ? ' on' : f.step > i ? ' past' : '')} aria-hidden={f.step !== i}>
                <h2>{s.h}</h2>
                <p>{s.p}</p>
                {i === 0 && <div className="w-add">
                  <div className="w-input"><Icon name="plus" size={14} /><span>{f.typed || <em>@handle, site.com or “any name”</em>}{f.typed && <i className="caret" />}</span><kbd className="kbd">↵</kbd></div>
                  <div className="w-marks">{BRANDS.map(b => <span key={b.id} title={b.name} style={{ ['--brand' as string]: /000000|181717/.test(b.color) ? 'var(--ink)' : b.color } as CSSProperties}><BrandMark id={b.id} size={16} /></span>)}<span title="Any website" style={{ ['--brand' as string]: 'var(--blue)' } as CSSProperties}><Icon name="globe" size={16} /></span></div>
                </div>}
                {i === 1 && <div className="w-read"><span className="mono">x <b>{Math.round(f.mx)}</b></span><span className="mono">y <b>{Math.round(f.my)}</b></span><span className="w-quad" key={quadOf(f.mx, f.my)}>{QUADS[quadOf(f.mx, f.my)]}</span></div>}
                {i === 2 && <div className="w-looks">{LOOKS.map(([id, name, bg, dot], n) => <span key={id} className={f.look === n && !f.dense ? 'on' : ''}><i style={{ background: bg }}><u style={{ background: dot }} /></i><b>{name}</b></span>)}<span className="more">+5</span></div>}
                {i === 3 && <div className="w-count"><b className="mono">{f.shown + f.n}</b><span>people on one chart</span><i style={{ ['--v' as string]: `${((f.shown + f.n) / 97) * 100}%` } as CSSProperties} /></div>}
                {i === 4 && <div className="w-post"><Magnet><Link to="/new?template=x-poster-types" className="kb kb-ink">Make a chart<Icon name="arrow" size={12} className="nudge" /></Link></Magnet><StarButton /></div>}
              </div>
            ))}
          </div>
        </div>
        <div className="story-stage">
          <div className="post">
            <div className="post-head" aria-hidden="true">
              <Face item={{ kind: 'image', image: glyphUri('me'), name: 'me' } as Item} size={36} />
              <span><b>me, honestly</b><em>@you · now</em></span>
            </div>
            <p className="post-text" aria-hidden="true">settled it.</p>
            <div className={'post-chart' + (f.dense ? ' dense' : '')} onPointerMove={measure} onPointerLeave={() => meas.current?.classList.remove('on')}>
              <div className="measure" ref={meas} aria-hidden="true"><i className="mh" /><i className="mv" /><p><span /><b /></p></div>
              <ChartView chart={chart} selected={f.sel ? ['me'] : undefined} idPrefix="story-" role="img" aria-label="A chart that builds itself as you scroll" />
              {f.sel && <span className="story-cursor" style={cursor}><svg width="20" height="20" viewBox="0 0 24 24"><path d="M5 3l14.5 7.6-6.3 1.9-2.3 6.3z" fill="#0A0A0A" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg></span>}
            </div>
            <div className="post-foot" aria-hidden="true">
              <span><Icon name="chat" size={14} /><b ref={replies}>0</b></span>
              <span><Icon name="repeat" size={14} /><b ref={reposts}>0</b></span>
              <span className="heart"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.200 2.800 4.500 6.400 4.500c2 0 3.600 1 4.600 2.600h2c1-1.600 2.600-2.600 4.600-2.600 3.600 0 5.500 3.700 4 7.200C19.500 16.400 12 21 12 21z" /></svg><b ref={likes}>0</b></span>
              <span className="mono">chart.png</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// =====================================================================================
// FINALE — the ask, as one last board. The star sits on the tile that glows.
// =====================================================================================
const FIN: Token[] = [
  { id: 'f1', kind: 'ghost', glyph: 'bars', label: 'Enterprise chart suite', x: 16, y: 82, delay: 0 },
  { id: 'f2', kind: 'ghost', glyph: 'pen', label: 'Figma, again', x: 36, y: 66, delay: 80 },
  { id: 'f3', kind: 'ghost', glyph: 'nft', label: 'An NFT of a chart', x: 20, y: 24, delay: 160 },
  { id: 'f4', kind: 'ghost', glyph: 'grid', label: 'A spreadsheet screenshot', x: 68, y: 18, delay: 240 },
]
export function Finale() {
  const [stars, setStars] = useState<number | null>(null)
  const [thanks, setThanks] = useState(false)
  useEffect(() => {
    const m = REPO.match(/github\.com\/([^/]+\/[^/#?]+)/)
    if (!m) return
    let live = true
    fetch(`/api/stars?repo=${encodeURIComponent(m[1].replace(/\.git$/, ''))}`).then(r => (r.ok ? (r.json() as Promise<{ stars?: number | null }>) : null)).then(j => { if (live && j && typeof j.stars === 'number') setStars(j.stars) }).catch(() => {})
    return () => { live = false }
  }, [])
  return (
    <section className="sec sec-final" id="star">
      <div className="final-head reveal">
        <p className="ey center">One last chart</p>
        <h2 className="display" key={thanks ? 'y' : 'n'}>{thanks ? <><em>Thank you.</em> Truly.</> : <>Should you <em>star</em> this?</>}</h2>
      </div>
      <div className="final-board reveal">
        <IsoBoard tokens={FIN} quads={['Paid, useful', 'Free and useful', 'Paid, useless', 'Free, useless']} axes={['Costs money', 'Free', 'Useless', 'Useful']} glow={1} fit={1.04} cy={0.5} ghosts={1}
          keycap={{ x: 82, y: 84, href: REPO, label: 'Star twobytwo on GitHub', testid: 'star-big', count: stars, onPress: () => { setThanks(true); setStars(n => (n == null ? n : n + 1)) } }} />
      </div>
      <p className="final-note reveal"><Icon name="star" size={12} />{stars != null ? <><b>{stars.toLocaleString()}</b> stars so far. Press the key.</> : <>Free, MIT, useful. Press the key.</>}</p>
      <div className="final-act reveal">
        <Magnet><Link to="/new?template=x-poster-types" className="kb kb-ink lg">Make a chart<Icon name="arrow" size={12} className="nudge" /></Link></Magnet>
        <Link to="/agents" className="kb kb-line lg">Give it to your agent</Link>
      </div>
    </section>
  )
}

// =====================================================================================
// The social card (1200×630). scripts/og.mjs screenshots /__og into public/og.png.
// =====================================================================================
export function OgCard() {
  return (
    <div className="lp og">
      <div className="og-sheet">
        <div className="og-copy">
          <span className="og-logo"><svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true"><rect x="3" y="3" width="58" height="58" rx="15" fill="#0A0A0A" /><path d="M32 15v34M15 32h34" stroke="#fff" strokeWidth="5" strokeLinecap="round" /><circle cx="44.5" cy="19.5" r="6" fill="#fff" /></svg>twobytwo</span>
          <p className="ey">The 2×2 chart maker</p>
          <h1 className="display">Put everyone<br />in their <em>place.</em></h1>
          <p className="og-sub">Free · open source · MIT · works with your agents</p>
        </div>
        <IsoBoard className="og-board" tokens={SEED.filter(t => t.id !== 'rauchg' && t.id !== 'course')} quads={PRESETS[0].quads} axes={PRESETS[0].axes} interactive={false} fit={1.04} cy={0.52} />
      </div>
      <Stripes className="og-band" />
      <div className="og-foot">
        {BRANDS.map(b => <span key={b.id}><BrandMark id={b.id} size={16} /></span>)}
        <em>Drop in anyone from X, GitHub, Bluesky, YouTube and more</em>
      </div>
    </div>
  )
}
