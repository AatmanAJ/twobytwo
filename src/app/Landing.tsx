import { useEffect, useMemo, useRef, useState } from 'react'
import { templates, categories, normalizeChart, encodeTemplate, agentTools, type Chart, type Item } from '../core'
import { ChartView } from './ChartView'
import { useLibrary, deleteSaved, navigate, useTemplates, deleteTemplate } from './store'
import { copyTemplateLink } from './templates'
import { Icon } from './icons'
import { Logo, ModeToggle, Link, REPO, useReveal } from './ui'
import { AgentDemo, CopyButton } from './demos'
import { Hero, Format, Why, Story, Finale, StarButton, Em, tilt } from './lp'
import { Stripes, glyphUri, GLYPH_NAMES } from './iso'
import './lp.css'
import Lenis from 'lenis'

const SPOTS = [[78, 80], [18, 22], [84, 30], [24, 74], [56, 56], [40, 34]]
const CROWD = ['shipper', 'yapper', 'prof', 'lurker', 'goat', 'npc', 'founder', 'intern', 'ratio', 'vibes', 'cracked', 'mid', 'legend', 'anon', 'reply guy', 'poster']
/** Empty templates preview with placeholder people, so the layout reads without inventing who goes where. */
function preview(chart: Chart, seed: number): Chart {
  if (chart.style.density === 'dense' && !chart.items.length) {
    return normalizeChart({ ...chart, style: { ...chart.style, avatarSize: 64 }, items: CROWD.map((name, i) => ({ id: 'ghost' + i, kind: 'image', image: glyphUri(GLYPH_NAMES[(i + seed) % GLYPH_NAMES.length]), name, x: 6 + ((i * 37 + seed * 11) % 88), y: 6 + ((i * 53 + seed * 7) % 88) })) })
  }
  if (chart.style.density === 'dense') return chart
  if (chart.items.length) return { ...chart, style: { ...chart.style, avatarSize: 130, showNames: false } }
  const k = chart.grid.cols * chart.grid.rows > 4 ? 6 : 5
  return normalizeChart({
    ...chart,
    style: { ...chart.style, avatarSize: 130, showNames: false },
    items: SPOTS.slice(0, k).map(([x, y], i) => ({ id: `ghost${seed}-${i}`, kind: 'image', image: glyphUri(GLYPH_NAMES[(seed * 3 + i) % GLYPH_NAMES.length]), name: 'someone', x: x + ((seed * 7 + i * 3) % 9) - 4, y: y + ((seed * 5 + i * 11) % 9) - 4 })),
  })
}

const SNIPPETS = (o: string) => [
  { id: 'claude', label: 'Claude Code', code: `claude mcp add --transport http twobytwo ${o}/mcp` },
  { id: 'json', label: 'Cursor, Desktop', code: JSON.stringify({ mcpServers: { twobytwo: { command: 'npx', args: ['-y', 'twobytwo', 'mcp'] } } }, null, 2) },
  { id: 'cli', label: 'CLI', code: `npx twobytwo new --template x-poster-types \\\n  --items "@karpathy:88,90; @simonw:60,66" > chart.json\nnpx twobytwo render chart.json -o chart.png` },
  { id: 'url', label: 'Image URL', code: `${o}/api/render.png?template=x-aura\n  &title=Aura+check&items=@you:90,90;@them:10,10` },
]

function Install() {
  const snippets = useMemo(() => SNIPPETS(location.origin), [])
  const [id, setId] = useState('claude')
  const s = snippets.find(x => x.id === id)!
  return (
    <div className="install">
      <div className="install-tabs" role="tablist" aria-label="Ways to connect">
        {snippets.map(x => <button key={x.id} role="tab" aria-selected={x.id === id} className={x.id === id ? 'on' : ''} onClick={() => setId(x.id)}>{x.label}</button>)}
        <CopyButton text={s.code.replace(/\n\s+&/g, '&')} />
      </div>
      <pre className="install-code" key={id}>{s.code}</pre>
    </div>
  )
}

export function Landing() {
  const library = useLibrary()
  const mine = useTemplates()
  const [cat, setCat] = useState<string>('all')
  const [q, setQ] = useState('')
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => { const f = () => setScrolled(window.scrollY > 30); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f) }, [])
  useEffect(() => {
    let raf = 0
    const nav = document.querySelector<HTMLElement>('.lp-nav')
    const f = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const m = document.documentElement.scrollHeight - innerHeight; nav?.style.setProperty('--sp', String(m > 0 ? Math.min(1, scrollY / m) : 0)) }) }
    f(); window.addEventListener('scroll', f, { passive: true })
    return () => { window.removeEventListener('scroll', f); cancelAnimationFrame(raf) }
  }, [])
  // weighted, inertial scrolling on desktop; native everywhere else
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !matchMedia('(pointer: fine)').matches) return
    const html = document.documentElement, prev = html.style.scrollBehavior
    html.style.scrollBehavior = 'auto'
    const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, anchors: { offset: -64 } })
    let raf = requestAnimationFrame(function loop(t) { lenis.raf(t); raf = requestAnimationFrame(loop) })
    return () => { cancelAnimationFrame(raf); lenis.destroy(); html.style.scrollBehavior = prev }
  }, [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !/INPUT|TEXTAREA/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); const i = document.querySelector<HTMLInputElement>('[data-testid="template-search"]'); i?.focus(); i?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
  const match = (txt: string) => !q || txt.toLowerCase().includes(q.toLowerCase())
  const mineShown = useMemo(() => (cat === 'all' || cat === 'mine') ? mine.filter(t => match(`${t.name} ${t.blurb} ${t.chart.axes.x.min} ${t.chart.axes.x.max} ${t.chart.axes.y.min} ${t.chart.axes.y.max} ${(t.chart.cells ?? []).join(' ')}`)) : [], [mine, cat, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => cat === 'mine' ? [] : templates.filter(t => (cat === 'all' || t.category === cat) && (!q || `${t.name} ${t.blurb} ${t.id} ${t.category} ${t.chart.axes.x.min} ${t.chart.axes.x.max} ${t.chart.axes.y.min} ${t.chart.axes.y.max} ${(t.chart.cells ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [cat, q])

  return (
    <div className="landing lp" ref={root}>
      <nav className={'lp-nav' + (scrolled ? ' docked' : '')}>
        <Logo />
        <div className="lp-nav-mid">
          <a href="#how">How it works</a>
          <a href="#templates">Templates</a>
          <a href="#agents">Agents</a>
          <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <div className="lp-nav-end">
          <ModeToggle />
          <StarButton />
          <Link to="/new?template=blank" className="kb kb-ink">New chart</Link>
        </div>
      </nav>

      <Hero />
      <Format />
      <Stripes className="mid-band" notches={[50]} />
      <Story />
      <Why />

      <section className="sec sec-agents" id="agents">
        <div className="lsheet lsheet-k agents">
          <div className="agents-head">
            <div className="reveal">
              <p className="ey">Agents and API</p>
              <h2 className="display">Your agent can make them <em>too.</em></h2>
            </div>
            <div className="reveal">
              <p className="lede">A remote MCP server, a local one over stdio, a CLI and plain image URLs. Everything the editor does, without the editor.</p>
              <Install />
            </div>
          </div>
          <div className="agents-window frame dashed reveal"><AgentDemo /></div>
          <ul className="agents-tools reveal">
            {agentTools.map(t => <li key={t.name}><code>{t.name}</code></li>)}
            <li className="more"><Link to="/agents">Read the agent docs <Icon name="arrow" size={12} className="nudge" /></Link></li>
          </ul>
        </div>
      </section>

      {library.length > 0 && (
        <section className="sec lp-sec">
          <div className="sec-head reveal">
            <p className="ey">Saved in this browser</p>
            <h2 className="display">Pick up where you <em>left off.</em></h2>
          </div>
          <div className="lib-grid" onPointerMove={tilt}>
            {library.slice(0, 8).map(s => (
              <div key={s.id} className="lib-card" data-tilt data-testid="library-card" role="link" tabIndex={0} onClick={() => navigate('/edit/' + s.id)} onKeyDown={e => { if (e.key === 'Enter') navigate('/edit/' + s.id) }}>
                <div className="thumb"><ChartView chart={s.chart} idPrefix={'lib' + s.id} /></div>
                <div className="lib-meta">
                  <div className="nm">{s.chart.title || 'Untitled'}</div>
                  <div className="muted sub">{s.chart.items.length} on the chart · {timeAgo(s.updatedAt)}</div>
                </div>
                <button className="icon-btn xs lib-del" aria-label="Delete chart" onClick={e => { e.stopPropagation(); if (confirm('Delete this chart?')) deleteSaved(s.id) }}><Icon name="trash" size={13} /></button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="sec lp-sec" id="templates">
        <div className="sec-head split reveal">
          <div>
            <p className="ey">{templates.length} templates · remix any of them</p>
            <h2 className="display">Every chart the timeline is <em>fighting about.</em></h2>
          </div>
        </div>
        <div className="tpl-bar reveal">
        <div className="cat-tabs" role="tablist">
          <button role="tab" aria-selected={cat === 'all'} className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>All <em>{templates.length + mine.length}</em></button>
          {(mine.length > 0 || cat === 'mine') && <button role="tab" data-testid="cat-mine" aria-selected={cat === 'mine'} className={cat === 'mine' ? 'on' : ''} onClick={() => setCat('mine')}>Yours <em>{mine.length}</em></button>}
          {categories.map(c => {
            const n = templates.filter(t => t.category === c.id).length
            return <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{c.label} <em>{n}</em></button>
          })}
        </div>
        <label className="search">
            <Icon name="search" size={15} />
            <input data-testid="template-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search templates" aria-label="Search templates" />
            {q ? <button className="search-x" onClick={() => setQ('')} aria-label="Clear search"><Icon name="x" size={12} /></button> : <kbd className="kbd">/</kbd>}
        </label>
        </div>
        <div className="tpl-grid" key={cat} onPointerMove={tilt}>
          {mineShown.map((t, ti) => (
            <Link key={t.id} to={`/new?tpl=${encodeTemplate(t)}`} className="tpl-card mine" data-tilt data-testid="my-template-card" style={{ ['--i' as string]: ti }}>
              <div className="thumb"><ChartView chart={preview(t.chart, ti + 3)} idPrefix={'my-' + t.id + '-'} /></div>
              <div className="tpl-meta">
                <span className="tag"><i className="sq-dot blue" />Yours{t.author ? ` · ${t.author}` : ''}</span>
                <div className="nm">{t.name}</div>
                {t.blurb && <div className="bl">{t.blurb}</div>}
              </div>
              <div className="tpl-actions">
                <button className="btn ghost" onClick={e => { e.preventDefault(); e.stopPropagation(); navigate('/template/' + t.id) }}><Icon name="edit" size={13} />Edit</button>
                <button className="btn ghost" onClick={e => { e.preventDefault(); e.stopPropagation(); copyTemplateLink(t) }} aria-label="Copy template link"><Icon name="link" size={13} /></button>
                <button className="btn ghost" onClick={e => { e.preventDefault(); e.stopPropagation(); if (confirm(`Delete the template “${t.name}”?`)) deleteTemplate(t.id) }} aria-label="Delete template"><Icon name="trash" size={13} /></button>
              </div>
            </Link>
          ))}
          {shown.map((t, ti) => (
            <Link key={t.id} to={`/new?template=${t.id}`} className="tpl-card" data-tilt data-testid="template-card" style={{ ['--i' as string]: Math.min(ti + mineShown.length + 1, 12) }}>
              <div className="thumb"><ChartView chart={preview(t.chart, ti)} idPrefix={'tpl-' + t.id + '-'} /></div>
              <div className="tpl-meta">
                <span className="tag"><i className={'sq-dot ' + catTone(t.category)} />{categories.find(c => c.id === t.category)?.label}</span>
                <div className="nm">{t.name}<Icon name="arrow" size={13} className="go" /></div>
                <div className="bl">{t.blurb}</div>
              </div>
              <div className="tpl-actions">
                <button className="btn ghost" data-testid="remix-builtin" onClick={e => { e.preventDefault(); e.stopPropagation(); navigate('/template/new?from=' + t.id) }} title="Make your own version of this template"><Icon name="layers" size={13} />Remix</button>
              </div>
            </Link>
          ))}
          {!q && (cat === 'all' || cat === 'mine') && (
            <Link to="/template/new" className="tpl-card tpl-new" data-tilt data-testid="create-template">
              <span className="plus"><Icon name="plus" size={18} /></span>
              <div className="nm">Make a template</div>
              <div className="bl">Your axes, cells and style. Share it as a link and let everyone fill it in.</div>
            </Link>
          )}
          {cat === 'mine' && !mineShown.length && q && <div className="empty">None of your templates match “{q}”.</div>}
          {!shown.length && !mineShown.length && cat !== 'mine' && <div className="empty">No template matches “{q}”. <Link to={`/new?template=blank&title=${encodeURIComponent(q)}`}>Start a blank one called “{q}” →</Link></div>}
        </div>
      </section>

      <Finale />

      <footer className="lp-foot">
        <Stripes className="foot-band" />
        <div className="foot-in">
          <div className="foot-col wide"><Logo small /><p>The 2×2 chart maker. Free, MIT licensed, no account, no tracking.</p></div>
          <div className="foot-col"><b>Product</b><Link to="/new?template=blank">New chart</Link><a href="#templates">Templates</a><Link to="/template/new">Make a template</Link></div>
          <div className="foot-col"><b>Developers</b><Link to="/agents">Agents and API</Link><a href="/llms.txt">llms.txt</a><a href="/schema.json">schema.json</a><a href="/openapi.json">openapi.json</a></div>
          <div className="foot-col"><b>Source</b><a href={REPO} target="_blank" rel="noreferrer">GitHub</a><a href={REPO + '/blob/main/LICENSE'} target="_blank" rel="noreferrer">MIT license</a></div>
        </div>
        <p className="foot-fine">Profile photos and logos belong to their owners. Not affiliated with X. Made in the open, MIT licensed.</p>
        <div className="foot-word" aria-hidden="true">two<em>by</em>two</div>
      </footer>
    </div>
  )
}

const catTone = (c: string) => ({ x: 'violet', ai: 'green', tech: 'blue', career: 'orange', culture: 'pink', fun: 'yellow', basic: 'gray' } as Record<string, string>)[c] ?? 'gray'

function timeAgo(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
