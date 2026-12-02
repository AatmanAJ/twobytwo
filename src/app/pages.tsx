import { useEffect, useState } from 'react'
import { decodeChart, normalizeChart, templates, describeChart, type Chart } from '../core'
import { ChartView } from './ChartView'
import { saveChart, localId, navigate } from './store'
import { chartPng, download, slug } from './exporter'
import { Icon } from './icons'
import { Logo, ModeToggle, Link, Eyebrow, Stripes, toast, REPO } from './ui'

export function Viewer({ path, hash }: { path: string; hash: string }) {
  const [chart, setChart] = useState<Chart | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setError(null)
    const injected = (window as { __TBT_CHART__?: unknown }).__TBT_CHART__
    const m = path.match(/^\/c\/([A-Za-z0-9]+)/)
    const code = new URLSearchParams(hash.slice(1)).get('c')
    try {
      if (code) { setChart(decodeChart(code)); return }
      if (injected) { setChart(normalizeChart(injected)); return }
    } catch { setError('This link is broken or incomplete.'); return }
    if (m) {
      fetch('/api/charts/' + m[1]).then(r => r.ok ? r.json() : Promise.reject()).then(j => setChart(normalizeChart(j))).catch(() => setError('Chart not found.'))
    } else setError('No chart in this link.')
  }, [path, hash])
  useEffect(() => { if (chart) document.title = `${chart.title} · twobytwo` }, [chart])

  const remix = () => {
    if (!chart) return
    const id = localId()
    saveChart(id, chart)
    navigate('/edit/' + id)
  }
  return (
    <div className="viewer">
      <nav className="nav light">
        <Logo />
        <div className="nav-links"><ModeToggle /><Link to="/new?template=blank" className="btn ghost">Make your own</Link></div>
      </nav>
      {error && <div className="viewer-err"><h2>{error}</h2><Link to="/" className="btn primary">Go home</Link></div>}
      {chart && (
        <div className="viewer-body">
          <div className="viewer-chart" data-testid="canvas"><ChartView chart={chart} role="img" aria-label={describeChart(chart)} /></div>
          <aside className="viewer-side">
            <Eyebrow>Shared chart</Eyebrow>
            <h1>{chart.title}</h1>
            {chart.subtitle && <p className="muted">{chart.subtitle}</p>}
            <p className="mono muted small">{chart.items.length} on the chart{chart.credit ? ` · by ${chart.credit}` : ''}</p>
            <div className="col gap">
              <button className="btn primary lg" onClick={remix}><Icon name="edit" />Remix this chart</button>
              <button className="btn ghost lg" onClick={async () => { try { download(await chartPng(chart), slug(chart.title) + '.png') } catch { toast('Export failed', 'err') } }}><Icon name="download" />Download PNG</button>
            </div>
            <p className="fine">Disagree with the placements? Remix it, move people around, and post your own take.</p>
          </aside>
        </div>
      )}
    </div>
  )
}

export function Agents() {
  const o = location.origin
  useEffect(() => { document.title = 'Agents & API · twobytwo' }, [])
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast('Copied'), () => toast('Copy failed', 'err'))
  const Block = ({ title, code, note }: { title: string; code: string; note?: string }) => (
    <div className="doc-block">
      <div className="doc-h"><h3>{title}</h3><button className="link-btn" onClick={() => copy(code)}><Icon name="copy" size={13} />Copy</button></div>
      <pre className="code">{code}</pre>
      {note && <p className="fine">{note}</p>}
    </div>
  )
  return (
    <div className="docs">
      <nav className="nav light"><Logo /><div className="nav-links"><ModeToggle /><Link to="/new?template=x-poster-types" className="btn primary">Open editor</Link></div></nav>
      <header className="docs-hero">
        <Eyebrow>For agents</Eyebrow>
        <h1>Give your agent a chart tool.</h1>
        <p className="lede">Everything the editor does, agents can do too: over MCP, a CLI, a REST API, or a plain URL. All of it is MIT licensed.</p>
      </header>
      <Stripes />
      <div className="docs-body">
        <section>
          <h2>MCP</h2>
          <Block title="Remote server (streamable HTTP)" code={`claude mcp add --transport http twobytwo ${o}/mcp`} note="Stateless, no auth. Works with Claude Code, Claude Desktop, Cursor and any MCP client." />
          <Block title="Local server (stdio)" code={`claude mcp add twobytwo -- npx -y twobytwo mcp`} note="Renders PNGs on your machine and can save them with save_to." />
          <Block title="JSON config (Claude Desktop, Cursor…)" code={JSON.stringify({ mcpServers: { twobytwo: { command: 'npx', args: ['-y', 'twobytwo', 'mcp'] } } }, null, 2)} />
          <div className="tool-list">
            {[['list_templates', 'Every template with its axes and cell labels'], ['create_chart', 'From a template or custom axes, with items shorthand'], ['add_items', 'Add people, logos, emoji to a chart'], ['move_item', 'Move, rename or remove by handle or name'], ['render_chart', 'PNG or SVG, returned as an image'], ['describe_chart', 'Plain-text summary of who sits where'], ['share_chart', 'A link that opens the chart in the editor'], ['get_schema', 'JSON schema for charts']].map(([n, d]) => (
              <div key={n} className="tool"><code>{n}</code><span>{d}</span></div>
            ))}
          </div>
        </section>
        <section>
          <h2>CLI</h2>
          <Block title="Make and render" code={`npx twobytwo new --template x-poster-types --items "@karpathy:88,90; @dril:12,20" > chart.json\nnpx twobytwo render chart.json -o chart.png\nnpx twobytwo url chart.json\nnpx twobytwo describe chart.json`} />
        </section>
        <section>
          <h2>URL API</h2>
          <Block title="Image straight from a URL" code={`${o}/api/render.png?template=x-aura&title=Aura+check&items=@you:90,90;@them:10,10`} note="Also /api/render.svg. Params: title, subtitle, x=min,max, y=min,max, items, template, theme, grid=3x3, cells=a|b|c|d, aspect, credit, c=<encoded>." />
          <Block title="Pre-filled editor" code={`${o}/new?title=Who+ships&x=Talks,Ships&y=Bait,Teaches&items=@a:20,80;@b:85,15`} />
          <Block title="REST" code={`curl -X POST ${o}/api/render?format=png -H 'content-type: application/json' -d @chart.json > chart.png\ncurl -X POST ${o}/api/charts -d @chart.json   # → { id, url, image }`} />
        </section>
        <section>
          <h2>Shorthand</h2>
          <div className="tool-list">
            {[['@handle:80,90', 'X profile at x=80, y=90'], ['github:torvalds', 'GitHub (also bsky:, yt:, ig:, tiktok:, reddit:, twitch:, threads:)'], ['openai.com', 'Website logo'], ['🔥 Fire:20,20', 'Emoji with a name'], ['"Any text":50,50', 'Text sticker'], ['https://…/logo.png', 'Image URL']].map(([n, d]) => (
              <div key={n} className="tool"><code>{n}</code><span>{d}</span></div>
            ))}
          </div>
          <p className="fine">x and y run 0–100. x=100 is the right label (axes.x.max), y=100 the top (axes.y.max). Leave them out to auto-place.</p>
        </section>
        <section>
          <h2>Machine-readable</h2>
          <div className="row gap wrap">
            <a className="btn ghost" href="/llms.txt">llms.txt</a>
            <a className="btn ghost" href="/schema.json">schema.json</a>
            <a className="btn ghost" href="/openapi.json">openapi.json</a>
            <a className="btn ghost" href="/api/templates">/api/templates</a>
            <a className="btn ghost" href={REPO} target="_blank" rel="noreferrer">Source (MIT)</a>
          </div>
          <p className="fine">{templates.length} templates. Short links and preview cards need the hosted Cloudflare worker; everything else also works offline.</p>
        </section>
      </div>
    </div>
  )
}
