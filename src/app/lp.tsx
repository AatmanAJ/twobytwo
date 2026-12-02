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
