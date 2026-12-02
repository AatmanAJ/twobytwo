import { useEffect, useMemo, useRef, useState } from 'react'
import { decodeTemplate, encodeTemplate, templateFromChart, getTemplate, normalizeChart, describeChart, type Chart, type SharedTemplate } from '../core'
import { ChartView } from './ChartView'
import { saveTemplate, localId, navigate, type MyTemplate } from './store'
import { Icon } from './icons'
import { Logo, ModeToggle, Link, Eyebrow, toast } from './ui'

export const templateLink = (t: SharedTemplate) => `${location.origin}/t#t=${encodeTemplate(t)}`
export const startLink = (t: SharedTemplate) => `/new?tpl=${encodeTemplate(t)}`

/** /template/new?from=<built-in id|blank>&chart=<saved chart id> → a fresh template in your library */
export function createMyTemplate(q: URLSearchParams, chartLookup: (id: string) => Chart | undefined): MyTemplate {
  const from = q.get('from')
  const builtin = from ? getTemplate(from) : undefined
  const chart = q.get('chart') ? chartLookup(q.get('chart')!) : undefined
  const base: Chart = chart ? templateFromChart(chart, { keepItems: q.get('items') === '1' }) : builtin ? normalizeChart(JSON.parse(JSON.stringify(builtin.chart))) : templateFromChart(getTemplate('blank')!.chart)
  const name = chart ? chart.title : builtin && builtin.id !== 'blank' ? `${builtin.name} (remix)` : 'My template'
  if (!chart && !builtin) base.title = 'My template'
  return saveTemplate({ id: localId(), name, blurb: builtin?.id !== 'blank' ? builtin?.blurb ?? '' : '', chart: base, ...(builtin && builtin.id !== 'blank' ? { remixOf: builtin.id } : {}) })
}

/** Copy a share link for a template, with a toast. */
export async function copyTemplateLink(t: SharedTemplate) {
  try { await navigator.clipboard.writeText(templateLink(t)); toast('Template link copied') } catch { toast('Copy failed', 'err') }
}

/** Save the current chart as a template: name it, keep or drop the people on it, share it. */
export function SaveTemplateDialog({ chart, onClose }: { chart: Chart; onClose: () => void }) {
  const [name, setName] = useState(chart.title === 'Untitled chart' ? '' : chart.title)
  const [blurb, setBlurb] = useState(chart.subtitle)
  const [author, setAuthor] = useState(chart.credit ?? '')
  const [keepItems, setKeepItems] = useState(false)
  const [saved, setSaved] = useState<MyTemplate | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  useEffect(() => { nameRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const tplChart = useMemo(() => templateFromChart(chart, { keepItems }), [chart, keepItems])
  const save = () => {
    const t = saveTemplate({ id: saved?.id ?? localId(), name: name.trim() || chart.title || 'My template', blurb: blurb.trim(), ...(author.trim() ? { author: author.trim() } : {}), chart: tplChart })
    setSaved(t)
    toast('Saved to your templates')
  }
  return (
    <div className="modal-bg" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-label="Save as template" data-testid="template-dialog">
        <div className="modal-thumb"><ChartView chart={tplChart} idPrefix="tpl-dlg-" /></div>
        <div className="modal-body">
          <Eyebrow>{saved ? 'Template saved' : 'Save as template'}</Eyebrow>
          {!saved ? <>
            <h3>Let people make their own.</h3>
            <p className="muted small">Axes, grid, cell labels and style become a template anyone can fill in. It's saved in this browser and shares as a link.</p>
            <label className="field"><span>Name</span><input ref={nameRef} data-testid="template-name" value={name} placeholder={chart.title} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} /></label>
            <label className="field"><span>Description</span><input value={blurb} placeholder="One line on what it sorts" onChange={e => setBlurb(e.target.value)} /></label>
            <label className="field"><span>Made by</span><input value={author} placeholder="@yourhandle" onChange={e => setAuthor(e.target.value)} /></label>
            <label className="toggle"><input type="checkbox" data-testid="template-keep-items" checked={keepItems} onChange={e => setKeepItems(e.target.checked)} /><i /><span>Keep the {chart.items.length} items as starters</span></label>
            <div className="row gap end">
              <button className="btn ghost" onClick={onClose}>Cancel</button>
              <button className="btn primary" data-testid="template-save" onClick={save}><Icon name="layers" />Save template</button>
            </div>
          </> : <>
            <h3>“{saved.name}” is ready.</h3>
            <p className="muted small">Share the link. Anyone who opens it can start a chart from it or remix the template.</p>
            <div className="share-row">
              <input data-testid="template-url" readOnly value={templateLink(saved)} onFocus={e => e.currentTarget.select()} />
              <button className="btn primary" onClick={() => copyTemplateLink(saved)}><Icon name="link" />Copy</button>
            </div>
            <div className="row gap end">
              <button className="btn ghost" onClick={() => navigate('/template/' + saved.id)}><Icon name="edit" />Edit template</button>
              <button className="btn primary" onClick={onClose}>Done</button>
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}

/** /t#t=<code>: someone shared a template. Preview it, start a chart, or remix it. */