import { useMemo } from 'react'
import { chartFromQuery, getTemplate, type Chart } from '../core'
import { useLocation, getSaved, saveChart, localId, getMyTemplate, type MyTemplate } from './store'
import { Landing } from './Landing'
import { OgCard } from './lp'
import './lp.css'
import { Editor } from './Editor'
import { Viewer, Agents } from './pages'
import { TemplatePage, createMyTemplate } from './templates'
import { Toaster, Link } from './ui'

type Route = { id: string; chart: Chart; template?: MyTemplate }

/** /new?… → create + store a chart, then show it at /edit/:id. /template/new?… → same for templates. */
function resolveEditor(path: string, search: string): Route | null {
  if (path === '/new' || path === '/new/') {
    const q = new URLSearchParams(search)
    if (![...q.keys()].length) q.set('template', 'blank')
    let chart: Chart
    try { chart = chartFromQuery(q, getTemplate) } catch { chart = chartFromQuery(new URLSearchParams('template=blank'), getTemplate) }
    const id = localId()
    saveChart(id, chart)
    history.replaceState(null, '', '/edit/' + id)
    return { id, chart }
  }
  if (path === '/template/new' || path === '/template/new/') {
    const t = createMyTemplate(new URLSearchParams(search), id => getSaved(id)?.chart)
    history.replaceState(null, '', '/template/' + t.id)
    return { id: t.id, chart: t.chart, template: t }
  }
  const m = path.match(/^\/edit\/([A-Za-z0-9]+)/)
  if (m) { const s = getSaved(m[1]); return s ? { id: s.id, chart: s.chart } : null }
  const tm = path.match(/^\/template\/([A-Za-z0-9]+)/)
  if (tm) { const t = getMyTemplate(tm[1]); return t ? { id: t.id, chart: t.chart, template: t } : null }
  return null
}

export function App() {
  const { path, search, hash } = useLocation()
  const editor = useMemo(() => (path.startsWith('/new') || path.startsWith('/edit/') || path.startsWith('/template/') ? resolveEditor(path, search) : null), [path, search])
  let page
  if (editor) page = <Editor key={editor.id} id={editor.id} initial={editor.chart} template={editor.template} />
  else if (path.startsWith('/edit/')) page = <NotFound text="That chart isn't in this browser's library." />
  else if (path.startsWith('/template/')) page = <NotFound text="That template isn't in this browser." />
  else if (path === '/t' || path === '/t/') page = <TemplatePage hash={hash} />
  else if (path === '/c' || path.startsWith('/c/')) page = <Viewer path={path} hash={hash} />
  else if (path === '/agents' || path === '/docs') page = <Agents />
  else if (path === '/' || path === '') page = <Landing />
  else if (path === '/__og') page = <OgCard />
  else page = <NotFound text="Nothing here." />
  return <>{page}<Toaster /></>
}

function NotFound({ text }: { text: string }) {
  return (
    <div className="viewer-err full">
      <h2>{text}</h2>
      <div className="row gap"><Link to="/" className="btn ghost">Home</Link><Link to="/new?template=blank" className="btn primary">New chart</Link></div>
    </div>
  )
}
