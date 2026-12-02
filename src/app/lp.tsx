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