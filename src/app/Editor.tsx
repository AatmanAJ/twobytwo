import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import {
  parseItems, normalizeItem, declutter, encodeChart, itemArea, canvasSize, themeList, themes, templates, avatarUrl, initials,
  newId, type Chart, type Item, type Style,
} from '../core'
import { ChartView, resolveAvatar } from './ChartView'
import { useHistory } from './history'
import { saveChart, saveTemplate, navigate, type MyTemplate } from './store'
import { chartPng, chartSvg, download, slug, fileToAvatar } from './exporter'
import { Icon } from './icons'
import { Logo, ModeToggle, toast, Kbd, MOD, Link } from './ui'
import { CommandPalette, type Command } from './Palette'
import { SaveTemplateDialog, templateLink, startLink, copyTemplateLink } from './templates'

const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n))
const r2 = (n: number) => Math.round(n * 100) / 100
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const MOBILE = '(max-width: 899px)'
function useMedia(q: string) {
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q); const on = () => setM(mq.matches); on(); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on) }, [q])
  return m
}
const ZMIN = 1, ZMAX = 4
type SheetTab = 'add' | 'items' | 'chart' | 'style' | 'edit'
type SheetSize = 'peek' | 'half' | 'full'

const RING_COLORS = ['', '#EE5522', '#F7882F', '#FDB833', '#14A06F', '#2F6BFF', '#9B51E0', '#E0457B', '#0B0B0B', '#FFFFFF']

export function Editor({ id, initial, template }: { id: string; initial: Chart; template?: MyTemplate }) {
  const h = useHistory<Chart>(initial)
  const chart = h.value
  const [selected, setSelected] = useState<string[]>([])
  const [shareOpen, setShareOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [drag, setDrag] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
  const [tab, setTab] = useState<'chart' | 'style'>('chart')
  const svgRef = useRef<SVGSVGElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [fit, setFit] = useState({ w: 600, h: 600 })
  const [zoom, setZoom] = useState(1)
  const mobile = useMedia(MOBILE)
  const [sheet, setSheet] = useState<SheetSize>('peek')
  const [sheetTab, setSheetTab] = useState<SheetTab>('add')
  const [sheetDrag, setSheetDrag] = useState<number | null>(null)
  const [tplDialog, setTplDialog] = useState(false)
  const [meta, setMeta] = useState({ name: template?.name ?? '', blurb: template?.blurb ?? '', author: template?.author ?? '' })
  const isTpl = !!template

  // autosave: charts go to the library, templates to your templates
  const persist = useCallback(() => {
    if (template) saveTemplate({ ...template, id, name: meta.name.trim() || chart.title || 'My template', blurb: meta.blurb, author: meta.author.trim() || undefined, chart })
    else saveChart(id, chart)
  }, [template, id, chart, meta])
  useEffect(() => { const t = setTimeout(persist, 250); return () => clearTimeout(t) }, [persist])
  useEffect(() => { document.title = `${isTpl ? (meta.name || 'Template') + ' (template)' : chart.title || 'Untitled'} · twobytwo` }, [chart.title, meta.name, isTpl])
  const shared = () => ({ name: meta.name.trim() || chart.title || 'My template', blurb: meta.blurb, ...(meta.author.trim() ? { author: meta.author.trim() } : {}), chart })

  // fit canvas into the stage
  const { W, H } = canvasSize(chart.style.aspect)
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const small = window.innerWidth < 900
      const pad = small ? 20 : 40
      const k = Math.min((r.width - pad) / W, (Math.max(small ? 160 : 320, r.height) - pad - (small ? 0 : 36)) / H)
      setFit({ w: Math.max(200, W * k), h: Math.max(200, H * k) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [W, H])

  const set = useCallback((fn: (c: Chart) => Chart, key?: string) => h.update(fn, key), [h.update])
  const setStyle = (patch: Partial<Style>) => set(c => ({ ...c, style: { ...c.style, ...patch } }))
  const setItems = (fn: (items: Item[]) => Item[], key?: string) => set(c => ({ ...c, items: fn(c.items) }), key)
  const updateItem = (iid: string, patch: Partial<Item>, key?: string) => setItems(items => items.map(i => i.id === iid ? { ...i, ...patch } : i), key)

  const addItems = useCallback((list: Item[], select = true) => {
    if (!list.length) return
    set(c => {
      const existing = new Set(c.items.map(i => i.id))
      const fresh = list.map(i => existing.has(i.id) ? { ...i, id: newId() } : i)
      return { ...c, items: [...c.items, ...fresh] }
    })
    if (select) setSelected(list.length === 1 ? [list[0].id] : [])
    toast(list.length === 1 ? `Added ${list[0].name}` : `Added ${list.length} items`)
  }, [set])

  const submitAdd = () => {
    const el = addRef.current
    if (!el || !el.value.trim()) return
    const items = parseItems(el.value, chart.items.length)
    if (!items.length) { toast('Nothing recognised. Try @handle, domain.com or an emoji', 'err'); return }
    addItems(items, items.length === 1)
    el.value = ''
    el.style.height = ''
  }

  const addFiles = async (files: FileList | File[], at?: { x: number; y: number }) => {
    const imgs = [...files].filter(f => f.type.startsWith('image/'))
    if (!imgs.length) return
    const items: Item[] = []
    for (const [i, f] of imgs.entries()) {
      try {
        const image = await fileToAvatar(f)
        items.push(normalizeItem({ kind: 'image', image, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image', ...(at ? { x: at.x + i * 4, y: at.y } : {}) }, chart.items.length + i))
      } catch { toast(`Couldn't read ${f.name}`, 'err') }
    }
    addItems(items)
  }

  // ----- pointer: select + drag -----
  const toPct = (clientX: number, clientY: number) => {
    const svg = svgRef.current!
    const m = svg.getScreenCTM()
    if (!m) return { x: 50, y: 50 }
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    const A = itemArea(chart)
    return { x: ((p.x - A.x) / A.w) * 100, y: (1 - (p.y - A.y) / A.h) * 100 }
  }
  const gesture = useRef<{ ids: string[]; start: { x: number; y: number }; origin: Map<string, { x: number; y: number }>; sx: number; sy: number; moved: boolean; additive: boolean; hitId: string } | null>(null)

  // ----- zoom, pan and pinch -----
  const zoomAnchor = useRef<{ rx: number; ry: number; ax: number; ay: number } | null>(null)
  const zoomTo = useCallback((z: number, at?: { x: number; y: number }) => {
    const el = stageRef.current
    const next = Math.round(Math.min(ZMAX, Math.max(ZMIN, z)) * 100) / 100
    if (el) {
      const r = el.getBoundingClientRect()
      const ax = at ? at.x - r.left : el.clientWidth / 2, ay = at ? at.y - r.top : el.clientHeight / 2
      zoomAnchor.current = { rx: (el.scrollLeft + ax) / Math.max(1, el.scrollWidth), ry: (el.scrollTop + ay) / Math.max(1, el.scrollHeight), ax, ay }
    }
    setZoom(next)
  }, [])
  useLayoutEffect(() => {
    const el = stageRef.current, a = zoomAnchor.current
    if (!el || !a) return
    zoomAnchor.current = null
    el.scrollLeft = a.rx * el.scrollWidth - a.ax
    el.scrollTop = a.ry * el.scrollHeight - a.ay
  }, [zoom])
  // trackpad pinch and ctrl+wheel zoom around the cursor
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY }) }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomTo])
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; z: number } | null>(null)
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null)
  const dist = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const mid = () => { const [a, b] = [...pointers.current.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  const stageDown = (e: RPointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      // second finger: stop dragging, start pinching
      if (gesture.current) { gesture.current = null; setDrag(null); h.end() }
      pan.current = null
      pinch.current = { d: dist(), z: zoomRef.current }
    }
  }
  const stageMove = (e: RPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size >= 2) zoomTo(pinch.current.z * dist() / Math.max(1, pinch.current.d), mid())
    else if (pan.current && stageRef.current) {
      stageRef.current.scrollLeft = pan.current.sl - (e.clientX - pan.current.x)
      stageRef.current.scrollTop = pan.current.st - (e.clientY - pan.current.y)
    }
  }
  const stageUp = (e: RPointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (!pointers.current.size) pan.current = null
  }

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || pinch.current) return
    const g = (e.target as Element).closest('[data-item-id], [data-label-for]')
    if (!g) {
      setSelected([])
      const el = stageRef.current
      if (el && zoom > 1) pan.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop }
      return
    }
    const hitId = g.getAttribute('data-item-id') ?? g.getAttribute('data-label-for')!
    if (isTyping(document.activeElement)) (document.activeElement as HTMLElement).blur()
    const additive = e.shiftKey || e.metaKey || e.ctrlKey
    const ids = selected.includes(hitId) && !additive ? selected : additive ? [...new Set([...selected, hitId])] : [hitId]
    if (!selected.includes(hitId) || additive) setSelected(ids)
    const origin = new Map(chart.items.filter(i => ids.includes(i.id)).map(i => [i.id, { x: i.x, y: i.y }]))
    gesture.current = { ids, start: toPct(e.clientX, e.clientY), origin, sx: e.clientX, sy: e.clientY, moved: false, additive, hitId }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    h.begin()
    e.preventDefault()
  }
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    if (!g || pinch.current) return
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 3) return
    g.moved = true
    const p = toPct(e.clientX, e.clientY)
    let dx = p.x - g.start.x, dy = p.y - g.start.y
    if (e.altKey) { const o = g.origin.get(g.hitId)!; dx = Math.round((o.x + dx) / 5) * 5 - o.x; dy = Math.round((o.y + dy) / 5) * 5 - o.y }
    h.transient(c => ({ ...c, items: c.items.map(i => { const o = g.origin.get(i.id); return o ? { ...i, x: r2(clamp(o.x + dx)), y: r2(clamp(o.y + dy)) } : i }) }))
    const o = g.origin.get(g.hitId)!
    setDrag({ x: Math.round(clamp(o.x + dx)), y: Math.round(clamp(o.y + dy)), px: e.clientX, py: e.clientY })
  }
  const onPointerUp = () => {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    setDrag(null)
    h.end()
    if (!g.moved && !g.additive && selected.length > 1 && selected.includes(g.hitId)) setSelected([g.hitId])
  }

  // ----- actions -----
  const removeSelected = () => { if (!selected.length) return; setItems(items => items.filter(i => !selected.includes(i.id))); toast(selected.length > 1 ? `Removed ${selected.length} items` : 'Removed'); setSelected([]) }
  const duplicateSelected = () => {
    const copies = chart.items.filter(i => selected.includes(i.id)).map(i => ({ ...i, id: newId(), x: clamp(i.x + 4), y: clamp(i.y - 4) }))
    if (!copies.length) return
    setItems(items => [...items, ...copies]); setSelected(copies.map(c => c.id))
  }
  const nudge = (dx: number, dy: number) => setItems(items => items.map(i => selected.includes(i.id) ? { ...i, x: r2(clamp(i.x + dx)), y: r2(clamp(i.y + dy)) } : i), 'nudge')
  const tidy = () => { setItems(items => declutter(items, { minDistance: Math.max(5, chart.style.avatarSize / 9) })); toast('Tidied overlaps') }
  const shareUrl = () => isTpl ? templateLink(shared()) : `${location.origin}/c#c=${encodeChart(chart)}`

  const exportPng = async () => {
    setBusy('png')
    try { download(await chartPng(chart), `${slug(chart.title)}.png`); toast('PNG downloaded') } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(null) }
  }
  const exportSvg = async () => { download(new Blob([await chartSvg(chart)], { type: 'image/svg+xml' }), `${slug(chart.title)}.svg`); toast('SVG downloaded') }
  const exportJson = () => { download(new Blob([JSON.stringify(chart, null, 2)], { type: 'application/json' }), `${slug(chart.title)}.json`); toast('JSON downloaded') }
  const copyImage = async () => {
    setBusy('copy')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': chartPng(chart) })])
      toast('Image copied. Paste it into your post')
    } catch { toast('Clipboard blocked. Use Download instead', 'err') } finally { setBusy(null) }
  }
  const copyText = async (t: string, msg = 'Copied') => { try { await navigator.clipboard.writeText(t); toast(msg) } catch { toast('Copy failed', 'err') } }
  const swapAxes = () => set(c => ({ ...c, axes: { x: c.axes.y, y: c.axes.x }, items: c.items.map(i => ({ ...i, x: i.y, y: i.x })) }))
  const setGrid = (cols: number, rows: number) => set(c => ({ ...c, grid: { cols, rows }, cells: c.cells ? Array.from({ length: cols * rows }, (_, i) => c.cells?.[i] ?? '') : undefined }))

  // ----- keyboard -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'k') { e.preventDefault(); setPalette(p => !p); return }
      if (isTyping(e.target)) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? h.redo() : h.undo(); return }
      if (mod && k === 'y') { e.preventDefault(); h.redo(); return }
      if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); return }
      if (mod && k === 'a') { e.preventDefault(); setSelected(chart.items.map(i => i.id)); return }
      if (mod && k === 'e') { e.preventDefault(); exportPng(); return }
      if (mod && k === 's') { e.preventDefault(); saveChart(id, chart); toast('Saved to your library'); return }
      if (mod) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return }
      if (e.key === 'Escape') { setSelected([]); setShareOpen(false); return }
      if (e.key === '/' || e.key === 'n') { e.preventDefault(); addRef.current?.focus(); return }
      if (k === 't') { tidy(); return }
      if (e.key === '+' || e.key === '=') { zoomTo(zoom * 1.25); return }
      if (e.key === '-' || e.key === '_') { zoomTo(zoom / 1.25); return }
      if (e.key === '0') { zoomTo(1); return }
      const step = e.shiftKey ? 5 : 1
      const dirs: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
      if (dirs[e.key] && selected.length) { e.preventDefault(); nudge(...dirs[e.key]) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // paste images / handles anywhere
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) { e.preventDefault(); addFiles(files); return }
      const text = e.clipboardData?.getData('text')
      if (text) { const items = parseItems(text, chart.items.length); if (items.length) { e.preventDefault(); addItems(items) } }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false)
    const at = svgRef.current ? toPct(e.clientX, e.clientY) : undefined
    const pos = at && at.x >= 0 && at.x <= 100 && at.y >= 0 && at.y <= 100 ? at : undefined
    if (e.dataTransfer.files.length) return addFiles(e.dataTransfer.files, pos)
    const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
    if (text) {
      const items = parseItems(text.split('\n')[0], chart.items.length).map((it, i) => pos ? { ...it, x: r2(clamp(pos.x + i * 4)), y: r2(clamp(pos.y)) } : it)
      addItems(items)
    }
  }

  const sel = chart.items.find(i => i.id === selected[0])
  const commands: Command[] = useMemo(() => [
    ...themeList.map(t => ({ id: 'theme-' + t.id, label: `Theme: ${t.name}`, group: 'Theme', run: () => setStyle({ theme: t.id }) })),
    { id: 'png', label: 'Export PNG', group: 'Export', hint: `${MOD} E`, run: exportPng },
    { id: 'svg', label: 'Export SVG', group: 'Export', run: exportSvg },
    { id: 'json', label: 'Export JSON', group: 'Export', run: exportJson },
    { id: 'copyimg', label: 'Copy image to clipboard', group: 'Export', run: copyImage },
    { id: 'share', label: 'Share…', group: 'Share', run: () => setShareOpen(true) },
    { id: 'copylink', label: 'Copy share link', group: 'Share', run: () => copyText(shareUrl(), 'Link copied') },
    ...(isTpl
      ? [{ id: 'use-tpl', label: 'Make a chart from this template', group: 'Template', run: () => navigate(startLink(shared())) }, { id: 'copy-tpl', label: 'Copy template link', group: 'Template', run: () => copyTemplateLink(shared()) }]
      : [{ id: 'save-tpl', label: 'Save as template…', group: 'Template', run: () => setTplDialog(true) }]),
    { id: 'zoom-in', label: 'Zoom in', group: 'View', hint: '+', run: () => zoomTo(zoom * 1.25) },
    { id: 'zoom-out', label: 'Zoom out', group: 'View', hint: '−', run: () => zoomTo(zoom / 1.25) },
    { id: 'zoom-fit', label: 'Zoom to fit', group: 'View', hint: '0', run: () => zoomTo(1) },
    { id: 'dense', label: chart.style.density === 'dense' ? 'Cozy layout (names under avatars)' : 'Dense layout (for 50+ people)', group: 'Style', run: () => setStyle(chart.style.density === 'dense' ? { density: 'cozy', avatarSize: Math.max(chart.style.avatarSize, 96), axisStyle: 'tag', guides: false, arrows: true } : { density: 'dense', avatarSize: Math.min(chart.style.avatarSize, 44), axisStyle: 'text', guides: true, arrows: false }) },
    { id: 'axis-tags', label: chart.style.axisLabels === 'inside' ? 'Axis tags outside the plot' : 'Axis tags inside the plot', group: 'Style', run: () => setStyle({ axisLabels: chart.style.axisLabels === 'inside' ? 'outside' : 'inside' }) },
    { id: 'tidy', label: 'Tidy overlapping items', group: 'Edit', hint: 'T', run: tidy },
    { id: 'swap', label: 'Swap X and Y axes', group: 'Edit', run: swapAxes },
    { id: 'clear', label: 'Remove all items', group: 'Edit', run: () => { setItems(() => []); setSelected([]) } },
    { id: 'undo', label: 'Undo', group: 'Edit', hint: `${MOD} Z`, run: h.undo },
    { id: 'redo', label: 'Redo', group: 'Edit', hint: `${MOD} ⇧ Z`, run: h.redo },
    { id: 'add', label: 'Add people or things', group: 'Edit', hint: '/', run: () => addRef.current?.focus() },
    { id: 'upload', label: 'Upload images', group: 'Edit', run: () => fileRef.current?.click() },
    { id: 'names', label: chart.style.showNames ? 'Hide names' : 'Show names', group: 'Style', run: () => setStyle({ showNames: !chart.style.showNames }) },
    { id: 'grid2', label: 'Grid: 2×2 quadrants', group: 'Style', run: () => setGrid(2, 2) },
    { id: 'grid3', label: 'Grid: 3×3 alignment', group: 'Style', run: () => setGrid(3, 3) },
    ...(['1:1', '4:5', '5:4', '16:9', '9:16'] as const).map(a => ({ id: 'aspect' + a, label: `Aspect ${a}`, group: 'Style', run: () => setStyle({ aspect: a }) })),
    ...templates.map(t => ({ id: 'tpl-' + t.id, label: `New from template: ${t.name}`, group: 'Template', run: () => navigate('/new?template=' + t.id) })),
    { id: 'my-templates', label: 'Make a new template', group: 'Template', run: () => navigate('/template/new') },
    { id: 'home', label: 'Go to home', group: 'Navigate', run: () => navigate('/') },
    { id: 'agents', label: 'Agents & API docs', group: 'Navigate', run: () => navigate('/agents') },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [chart, zoom, meta])

  const hint = 'Add people with @handle, or drop images here'

  // ----- panel sections (desktop side panels and the mobile sheet share them) -----
  const addSection = (
        <section>
          <div className="panel-h"><span>Add to chart</span><span className="muted mono">{chart.items.length}</span></div>
          <div className="add-box">
            <textarea
              ref={addRef} data-testid="add-input" rows={1} spellCheck={false}
              placeholder="@handle, site.com, 🔥…"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitAdd() } }}
              onInput={e => { const t = e.currentTarget; t.style.height = ''; t.style.height = Math.min(160, t.scrollHeight) + 'px' }}
            />
            <button className="btn primary sq" onClick={submitAdd} aria-label="Add"><Icon name="plus" /></button>
          </div>
          <div className="add-hints">
            {['@karpathy', 'github:torvalds', 'openai.com', '🤡 Clown', '"Any text"'].map(s => (
              <button key={s} className="chip" onClick={() => { const el = addRef.current!; el.value = (el.value ? el.value + '\n' : '') + s; el.focus() }}>{s}</button>
            ))}
          </div>
          <div className="row gap">
            <button className="btn ghost grow" onClick={() => fileRef.current?.click()}><Icon name="image" />Upload images</button>
            <input ref={fileRef} data-testid="file-input" type="file" accept="image/*" multiple hidden onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
          </div>
          <p className="fine">Paste a list, one per line or space-separated. Add <code>:x,y</code> to place exactly (0–100). Drop images or profile links on the chart.</p>
        </section>
  )
  const listSection = (
        <section className="grow-section">
          <div className="panel-h"><span>On the chart</span>{chart.items.length > 1 && <button className="link-btn" onClick={tidy}><Icon name="wand" size={13} />Tidy</button>}</div>
          {chart.items.length === 0 ? <div className="empty">Nothing yet. Start with your mutuals.</div> : (
            <ul className="item-list">
              {chart.items.map(it => {
                const src = it.kind === 'emoji' ? null : resolveAvatar(it)
                return (
                  <li key={it.id} className={selected.includes(it.id) ? 'on' : ''} onClick={e => setSelected(e.shiftKey ? [...new Set([...selected, it.id])] : [it.id])}>
                    <span className="av">{it.kind === 'emoji' ? it.emoji : it.kind === 'text' ? 'Aa' : <>{initials(it.name)}{src && <img src={src} alt="" loading="lazy" onError={ev => { ev.currentTarget.style.display = 'none' }} />}</>}</span>
                    <span className="nm">{it.kind === 'x' && it.handle ? '@' + it.handle : it.name}</span>
                    <span className="xy mono">{Math.round(it.x)},{Math.round(it.y)}</span>
                    <button className="icon-btn xs" aria-label={`Remove ${it.name}`} onClick={e => { e.stopPropagation(); setItems(items => items.filter(i => i.id !== it.id)); setSelected(s => s.filter(x => x !== it.id)) }}><Icon name="x" size={13} /></button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
  )
  const inspector = sel ? (
          <section className="inspector">
            <div className="panel-h"><span>{selected.length > 1 ? `${selected.length} selected` : 'Selected'}</span><button className="icon-btn xs" onClick={() => setSelected([])} aria-label="Deselect"><Icon name="x" size={13} /></button></div>
            <label className="field"><span>Name</span><input id="insp-name" value={sel.name} onChange={e => updateItem(sel.id, { name: e.target.value }, 'name' + sel.id)} /></label>
            {sel.handle !== undefined && <label className="field"><span>{sel.kind === 'x' ? 'X handle' : sel.kind + ' handle'}</span><input value={sel.handle} onChange={e => updateItem(sel.id, { handle: e.target.value.replace(/^@/, '') }, 'handle' + sel.id)} /></label>}
            <div className="two">
              <label className="field"><span>{chart.axes.x.max || 'X'} →</span><input type="number" min={0} max={100} value={Math.round(sel.x)} onChange={e => updateItem(sel.id, { x: clamp(+e.target.value) }, 'x' + sel.id)} /></label>
              <label className="field"><span>{chart.axes.y.max || 'Y'} ↑</span><input type="number" min={0} max={100} value={Math.round(sel.y)} onChange={e => updateItem(sel.id, { y: clamp(+e.target.value) }, 'y' + sel.id)} /></label>
            </div>
            <label className="field"><span>Size <em className="mono">{(sel.size ?? 1).toFixed(1)}×</em></span><input type="range" min={0.5} max={2.5} step={0.1} value={sel.size ?? 1} onChange={e => updateItem(sel.id, { size: +e.target.value }, 'size' + sel.id)} /></label>
            <div className="field"><span>Ring</span>
              <div className="swatches">
                {RING_COLORS.map(c => <button key={c || 'auto'} className={'sw' + ((sel.color ?? '') === c ? ' on' : '')} style={{ background: c || 'conic-gradient(#0b0b0b 0 25%, #fff 0 50%, #0b0b0b 0 75%, #fff 0)' }} onClick={() => updateItem(sel.id, { color: c || undefined })} aria-label={c || 'Theme colour'} />)}
              </div>
            </div>
            <div className="row gap">
              <button className="btn ghost grow" onClick={duplicateSelected}><Icon name="copy" />Duplicate</button>
              <button className="btn ghost grow danger" onClick={removeSelected}><Icon name="trash" />Remove</button>
            </div>
            {sel.handle && avatarUrl(sel) && sel.kind === 'x' && <a className="fine link" href={`https://x.com/${sel.handle}`} target="_blank" rel="noreferrer">Open @{sel.handle} on X ↗</a>}
          </section>
  ) : null
  const templateSection = isTpl ? (
          <section className="tpl-meta-sec">
            <div className="panel-h"><span>Template</span><span className="tpl-badge mono">Yours</span></div>
            <label className="field"><span>Template name</span><input data-testid="tpl-name" value={meta.name} placeholder={chart.title} onChange={e => setMeta(m => ({ ...m, name: e.target.value }))} /></label>
            <label className="field"><span>Description</span><input value={meta.blurb} placeholder="One line on what it sorts" onChange={e => setMeta(m => ({ ...m, blurb: e.target.value }))} /></label>
            <label className="field"><span>Made by</span><input value={meta.author} placeholder="@yourhandle" onChange={e => setMeta(m => ({ ...m, author: e.target.value }))} /></label>
            <p className="fine">Items you add stay in the template as starters. Leave it empty for a blank one.</p>
          </section>
  ) : null
  const chartSection = (
          <section>
            <label className="field"><span>Title</span><input data-testid="title-input" value={chart.title} onChange={e => set(c => ({ ...c, title: e.target.value }), 'title')} /></label>
            <label className="field"><span>Subtitle</span><input data-testid="subtitle-input" value={chart.subtitle} placeholder="Optional" onChange={e => set(c => ({ ...c, subtitle: e.target.value }), 'subtitle')} /></label>
            <div className="axis-grid">
              <div className="axis-head"><span className="mono">X axis</span><button className="link-btn" onClick={swapAxes} title="Swap axes"><Icon name="swap" size={13} />Swap</button></div>
              <input data-testid="axis-x-min" aria-label="X axis left label" value={chart.axes.x.min} placeholder="← Left" onChange={e => set(c => ({ ...c, axes: { ...c.axes, x: { ...c.axes.x, min: e.target.value } } }), 'xmin')} />
              <input data-testid="axis-x-max" aria-label="X axis right label" value={chart.axes.x.max} placeholder="Right →" onChange={e => set(c => ({ ...c, axes: { ...c.axes, x: { ...c.axes.x, max: e.target.value } } }), 'xmax')} />
              <div className="axis-head"><span className="mono">Y axis</span></div>
              <input data-testid="axis-y-min" aria-label="Y axis bottom label" value={chart.axes.y.min} placeholder="↓ Bottom" onChange={e => set(c => ({ ...c, axes: { ...c.axes, y: { ...c.axes.y, min: e.target.value } } }), 'ymin')} />
              <input data-testid="axis-y-max" aria-label="Y axis top label" value={chart.axes.y.max} placeholder="Top ↑" onChange={e => set(c => ({ ...c, axes: { ...c.axes, y: { ...c.axes.y, max: e.target.value } } }), 'ymax')} />
            </div>
            <div className="field"><span>Grid</span>
              <div className="seg">
                {([[2, 2, '2×2'], [3, 2, '3×2'], [3, 3, '3×3'], [4, 4, '4×4']] as const).map(([c, r, l]) => <button key={l} className={chart.grid.cols === c && chart.grid.rows === r ? 'on' : ''} onClick={() => setGrid(c, r)}>{l}</button>)}
              </div>
            </div>
            <details className="cells" open={!!chart.cells}>
              <summary>Cell labels</summary>
              <div className="cell-grid" style={{ gridTemplateColumns: `repeat(${chart.grid.cols}, 1fr)` }}>
                {Array.from({ length: chart.grid.cols * chart.grid.rows }, (_, i) => (
                  <input key={i} title={chart.cells?.[i] ?? ''} value={chart.cells?.[i] ?? ''} placeholder={`Cell ${i + 1}`} onChange={e => set(c => { const cells = Array.from({ length: c.grid.cols * c.grid.rows }, (_, j) => c.cells?.[j] ?? ''); cells[i] = e.target.value; return { ...c, cells } }, 'cell' + i)} />
                ))}
              </div>
            </details>
            <label className="field"><span>Credit</span><input value={chart.credit ?? ''} placeholder="@yourhandle" onChange={e => set(c => ({ ...c, credit: e.target.value || undefined }), 'credit')} /></label>
            {!isTpl && <button className="btn ghost full" data-testid="save-template" onClick={() => setTplDialog(true)}><Icon name="layers" />Save as template</button>}
          </section>
  )
  const themesField = (
          <div className="field"><span>Theme</span>
            <div className="themes">
              {themeList.map(t => (
                <button key={t.id} data-testid={`theme-${t.id}`} className={'theme-sw' + (chart.style.theme === t.id ? ' on' : '')} onClick={() => setStyle({ theme: t.id })} title={t.name} aria-label={`Theme ${t.name}`}>
                  <span style={{ background: t.bg, borderColor: t.grid }}><i style={{ background: t.text }} /><i style={{ background: t.accent }} />{t.stripes && <b style={{ background: `linear-gradient(${t.stripes.join(',')})` }} />}</span>
                  <em>{t.name}</em>
                </button>
              ))}
            </div>
          </div>
  )
  const styleRest = (
          <>
            <div className="field"><span>Aspect</span>
              <div className="seg">{(['1:1', '4:5', '5:4', '16:9', '9:16'] as const).map(a => <button key={a} className={chart.style.aspect === a ? 'on' : ''} onClick={() => setStyle({ aspect: a })}>{a}</button>)}</div>
            </div>
            <div className="field"><span>Layout <em className="mono">{chart.style.density === 'dense' ? 'names beside, for big crowds' : 'names under avatars'}</em></span>
              <div className="seg" data-testid="density">{(['cozy', 'dense'] as const).map(d => <button key={d} className={chart.style.density === d ? 'on' : ''} onClick={() => setStyle(d === 'dense' ? { density: d, avatarSize: Math.min(chart.style.avatarSize, 44), axisStyle: 'text', guides: true, arrows: false, font: chart.style.font === 'serif' ? 'sans' : chart.style.font } : { density: d, avatarSize: Math.max(chart.style.avatarSize, 96), axisStyle: 'tag', guides: false, arrows: true })}>{d === 'cozy' ? 'Cozy' : 'Dense'}</button>)}</div>
            </div>
            <div className="field"><span>Axis labels</span>
              <div className="seg">{(['tag', 'text'] as const).map(a => <button key={a} className={chart.style.axisStyle === a ? 'on' : ''} onClick={() => setStyle({ axisStyle: a })}>{a === 'tag' ? 'Tags' : 'Coloured text'}</button>)}</div>
            </div>
            <label className="field"><span>Avatar size <em className="mono">{chart.style.avatarSize}px</em></span><input type="range" min={24} max={160} value={chart.style.avatarSize} onChange={e => set(c => ({ ...c, style: { ...c.style, avatarSize: +e.target.value } }), 'avatarSize')} /></label>
            <div className="field"><span>Shape</span>
              <div className="seg">{(['circle', 'rounded', 'square'] as const).map(s => <button key={s} className={chart.style.shape === s ? 'on' : ''} onClick={() => setStyle({ shape: s })}>{s}</button>)}</div>
            </div>
            <div className="field"><span>Title font</span>
              <div className="seg">{(['serif', 'sans', 'mono'] as const).map(s => <button key={s} className={chart.style.font === s ? 'on' : ''} onClick={() => setStyle({ font: s })} style={{ fontFamily: s === 'serif' ? 'var(--serif)' : s === 'mono' ? 'var(--mono)' : 'var(--sans)' }}>{s}</button>)}</div>
            </div>
            <div className="toggles">
              {([['showNames', 'Names'], ['guides', 'Guide lines'], ['arrows', 'Axis arrows'], ['quadrantTint', 'Quadrant tint'], ['watermark', 'Watermark']] as const).map(([k, l]) => (
                <label key={k} className="toggle"><input type="checkbox" checked={chart.style[k]} onChange={e => setStyle({ [k]: e.target.checked } as Partial<Style>)} /><i /><span>{l}</span></label>
              ))}
              {chart.grid.cols === 2 && chart.grid.rows === 2 && <label className="toggle"><input type="checkbox" data-testid="axis-outside" checked={chart.style.axisLabels !== 'inside'} onChange={e => setStyle({ axisLabels: e.target.checked ? 'outside' : 'inside' })} /><i /><span>Axis tags outside the plot</span></label>}
            </div>
          </>
  )
  const sheetTabs: [SheetTab, string][] = [['add', 'Add'], ['items', `Items ${chart.items.length}`], ['chart', isTpl ? 'Template' : 'Chart'], ['style', 'Style'], ...(sel ? [['edit', selected.length > 1 ? `${selected.length} selected` : 'Edit'] as [SheetTab, string]] : [])]
  const activeTab: SheetTab = sheetTab === 'edit' && !sel ? 'add' : sheetTab
  const openTab = (t: SheetTab) => { setSheetTab(t); if (sheet === 'peek') setSheet('half') }
  // tapping an item on a phone opens its editor tab, without covering the chart
  useEffect(() => { if (mobile && selected.length) setSheetTab('edit') }, [mobile, selected.length])
  const SHEET_PX: Record<SheetSize, () => number> = { peek: () => 86, half: () => Math.round(window.innerHeight * 0.44), full: () => Math.round(window.innerHeight * 0.74) }
  const sheetDragStart = useRef<{ y: number; h: number } | null>(null)
  const onSheetDown = (e: RPointerEvent<HTMLDivElement>) => {
    sheetDragStart.current = { y: e.clientY, h: SHEET_PX[sheet]() }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onSheetMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = sheetDragStart.current
    if (!d) return
    setSheetDrag(Math.min(SHEET_PX.full(), Math.max(SHEET_PX.peek(), d.h - (e.clientY - d.y))))
  }
  const onSheetUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = sheetDragStart.current
    sheetDragStart.current = null
    if (!d) return
    const moved = Math.abs(e.clientY - d.y)
    const hNow = sheetDrag ?? d.h
    setSheetDrag(null)
    if (moved < 6) { setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek'); return }
    const sizes: SheetSize[] = ['peek', 'half', 'full']
    setSheet(sizes.reduce((best, sz) => Math.abs(SHEET_PX[sz]() - hNow) < Math.abs(SHEET_PX[best]() - hNow) ? sz : best, 'peek' as SheetSize))
  }

  const zoomCtl = (
      <div className="zoom-ctl" role="group" aria-label="Zoom">
        <button className="icon-btn" onClick={() => zoomTo(zoom / 1.25)} disabled={zoom <= ZMIN} aria-label="Zoom out" title="Zoom out (−)"><Icon name="minus" size={15} /></button>
        <button className="zoom-val mono" onClick={() => zoomTo(1)} title="Fit (0)" data-testid="zoom-value">{Math.round(zoom * 100)}%</button>
        <button className="icon-btn" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= ZMAX} aria-label="Zoom in" title="Zoom in (+)"><Icon name="plus" size={15} /></button>
      </div>
  )

  return (
    <div className={'editor' + (mobile ? ' is-mobile' : '') + (isTpl ? ' is-template' : '')}>
      <header className="ed-top">
        <Logo small />
        <div className="ed-title-crumb" title={isTpl ? meta.name : chart.title}><span className="muted">/</span> {isTpl && <span className="tpl-badge mono">Template</span>} {isTpl ? meta.name || chart.title : chart.title || 'Untitled'}</div>
        <div className="ed-actions">
          <button className="icon-btn" onClick={h.undo} disabled={!h.canUndo} title={`Undo (${MOD} Z)`} aria-label="Undo"><Icon name="undo" /></button>
          <button className="icon-btn" onClick={h.redo} disabled={!h.canRedo} title={`Redo (${MOD} ⇧ Z)`} aria-label="Redo"><Icon name="redo" /></button>
          <button className="icon-btn hide-sm" onClick={() => setPalette(true)} title={`Commands (${MOD} K)`} aria-label="Command palette"><Icon name="command" /></button>
          <ModeToggle />
          <span className="sep hide-sm" />
          {!isTpl && <button className="btn ghost hide-sm" data-testid="open-save-template" onClick={() => setTplDialog(true)} title="Save as a template others can fill in"><Icon name="layers" />Template</button>}
          <button className="btn ghost" data-testid="share" onClick={() => setShareOpen(o => !o)} aria-label="Share"><Icon name="share" /><span className="hide-sm">Share</span></button>
          {isTpl
            ? <Link to={startLink(shared())} className="btn primary" data-testid="use-this-template"><Icon name="plus" />Use<span className="hide-sm">&nbsp;template</span></Link>
            : <button className="btn primary" data-testid="export-png" onClick={exportPng} disabled={busy === 'png'}><Icon name="download" />{busy === 'png' ? 'Rendering…' : <>PNG</>}</button>}
        </div>
        {shareOpen && <SharePanel chart={chart} url={shareUrl()} template={isTpl ? { name: shared().name, start: location.origin + startLink(shared()) } : undefined} onClose={() => setShareOpen(false)} copyText={copyText} copyImage={copyImage} exportSvg={exportSvg} exportJson={exportJson} exportPng={exportPng} />}
      </header>

      {!mobile && (
        <aside className="ed-left panel">
          {addSection}
          {listSection}
        </aside>
      )}

      <main
        className={'ed-stage' + (dragOver ? ' drag-over' : '') + (zoom > 1 ? ' zoomed' : '')} ref={stageRef}
        onDragOver={e => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
        onPointerDownCapture={stageDown} onPointerMoveCapture={stageMove} onPointerUpCapture={stageUp} onPointerCancelCapture={stageUp}
      >
        <div className="canvas-wrap" data-testid="canvas" style={{ width: fit.w * zoom, height: fit.h * zoom }}>
          <ChartView
            ref={svgRef} chart={chart} selected={selected} hint={hint}
            width={fit.w * zoom} height={fit.h * zoom}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            onDoubleClick={e => { if ((e.target as Element).closest('[data-item-id], [data-label-for]')) { if (mobile) { setSheetTab('edit'); setSheet(s => s === 'peek' ? 'half' : s) } else document.getElementById('insp-name')?.focus() } }}
            className={drag ? 'dragging' : ''}
            role="img" aria-label={chart.title}
          />
        </div>
        {drag && <div className="drag-tip mono" style={{ left: drag.px + 14, top: drag.py + 14 }}>x {drag.x} · y {drag.y}</div>}
      </main>
      {!mobile && zoomCtl}
      {!mobile && (
        <div className="stage-bar">
          <span className="mono muted"><Kbd>/</Kbd> add <Kbd>⇧↑</Kbd> nudge <Kbd>⌫</Kbd> delete <Kbd>+</Kbd> zoom <Kbd>{MOD} K</Kbd> commands</span>
        </div>
      )}

      {!mobile ? (
        <aside className="ed-right panel">
          {inspector}
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'chart'} className={tab === 'chart' ? 'on' : ''} onClick={() => setTab('chart')}>{isTpl ? 'Template' : 'Chart'}</button>
            <button role="tab" aria-selected={tab === 'style'} className={tab === 'style' ? 'on' : ''} onClick={() => setTab('style')}>Style</button>
          </div>
          {tab === 'chart' ? <>{templateSection}{chartSection}</> : null}
          <section className={tab === 'style' ? '' : 'style-compact'}>
            {themesField}
            {tab === 'style' && styleRest}
          </section>
          <div className="fine pad">{isTpl ? <>Saved to your templates in this browser. <Link to="/#templates">Your templates →</Link></> : <>Saved automatically to this browser. <Link to="/">Your charts →</Link></>}</div>
        </aside>
      ) : (
        <div className={'sheet ' + sheet + (sheetDrag != null ? ' dragging' : '')} style={{ height: sheetDrag ?? SHEET_PX[sheet]() }} data-testid="sheet">
          {sheet === 'peek' && sheetDrag == null && zoomCtl}
          <div className="sheet-grab" onPointerDown={onSheetDown} onPointerMove={onSheetMove} onPointerUp={onSheetUp} onPointerCancel={onSheetUp} role="button" aria-label={sheet === 'full' ? 'Collapse panel' : 'Expand panel'} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setSheet(sheet === 'full' ? 'peek' : sheet === 'peek' ? 'half' : 'full') }}><i /></div>
          <div className="sheet-tabs" role="tablist">
            {sheetTabs.map(([t, l]) => <button key={t} role="tab" aria-selected={activeTab === t} className={(activeTab === t ? 'on' : '') + (t === 'edit' ? ' edit' : '')} onClick={() => activeTab === t && sheet !== 'peek' ? setSheet('peek') : openTab(t)} data-testid={'sheet-tab-' + t}>{l}</button>)}
          </div>
          <div className="sheet-body panel">
            {activeTab === 'add' && addSection}
            {activeTab === 'items' && listSection}
            {activeTab === 'edit' && inspector}
            {activeTab === 'chart' && <>{templateSection}{chartSection}</>}
            {activeTab === 'style' && <section>{themesField}{styleRest}</section>}
          </div>
        </div>
      )}

      {palette && <CommandPalette commands={commands} onClose={() => setPalette(false)} />}
      {tplDialog && <SaveTemplateDialog chart={chart} onClose={() => setTplDialog(false)} />}
    </div>
  )
}

function SharePanel({ chart, url, template, onClose, copyText, copyImage, exportSvg, exportJson, exportPng }: { chart: Chart; url: string; template?: { name: string; start: string }; onClose: () => void; copyText: (t: string, m?: string) => void; copyImage: () => void; exportSvg: () => void; exportJson: () => void; exportPng: () => void }) {
  const [link, setLink] = useState(url)
  const [short, setShort] = useState<'idle' | 'busy' | 'done' | 'err'>('idle')
  useEffect(() => { setLink(url); setShort('idle') }, [url])
  const makeShort = async () => {
    setShort('busy')
    try {
      const r = await fetch('/api/charts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(chart) })
      if (!r.ok) throw new Error()
      const j = await r.json() as { url: string }
      setLink(j.url); setShort('done'); copyText(j.url, 'Short link copied')
    } catch { setShort('err'); toast('Short links need the hosted API', 'err') }
  }
  const tweet = `https://x.com/intent/tweet?text=${encodeURIComponent(template ? `Make your own: ${template.name}` : chart.title)}&url=${encodeURIComponent(link)}`
  if (template) return (
    <div className="share-pop" role="dialog" aria-label="Share template">
      <div className="panel-h"><span>Share this template</span><button className="icon-btn xs" onClick={onClose} aria-label="Close"><Icon name="x" size={13} /></button></div>
      <div className="share-row">
        <input data-testid="share-url" readOnly value={url} onFocus={e => e.currentTarget.select()} />
        <button className="btn primary" onClick={() => copyText(url, 'Template link copied')}><Icon name="link" />Copy</button>
      </div>
      <p className="fine">The template lives in the link. People can preview it, make their own chart, or remix it into a new template.</p>
      <div className="share-grid">
        <a className="btn ghost" href={tweet} target="_blank" rel="noreferrer"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.2 2.2h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.2h7l4.8 6.4zm-1.2 18h1.9L7.1 4.2H5.1z" /></svg>Post on X</a>
        <button className="btn ghost" onClick={() => copyText(template.start, 'Chart link copied')}><Icon name="plus" />Copy “start a chart” link</button>
        <button className="btn ghost" onClick={exportPng}><Icon name="download" />PNG</button>
        <button className="btn ghost" onClick={exportJson}><Icon name="download" />JSON</button>
      </div>
    </div>
  )
  return (
    <div className="share-pop" role="dialog" aria-label="Share">
      <div className="panel-h"><span>Share this chart</span><button className="icon-btn xs" onClick={onClose} aria-label="Close"><Icon name="x" size={13} /></button></div>
      <div className="share-row">
        <input data-testid="share-url" readOnly value={link} onFocus={e => e.currentTarget.select()} />
        <button className="btn primary" onClick={() => copyText(link, 'Link copied')}><Icon name="link" />Copy</button>
      </div>
      <p className="fine">Anyone with the link can view and remix. The whole chart lives in the link.{short !== 'done' && <> Want a tidy URL with a preview card? <button className="link-btn" onClick={makeShort} disabled={short === 'busy'}>{short === 'busy' ? 'Saving…' : 'Make short link'}</button></>}</p>
      <div className="share-grid">
        <a className="btn ghost" href={tweet} target="_blank" rel="noreferrer"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.2 2.2h3.4l-7.4 8.5 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.2h7l4.8 6.4zm-1.2 18h1.9L7.1 4.2H5.1z" /></svg>Post on X</a>
        <button className="btn ghost" onClick={copyImage}><Icon name="image" />Copy image</button>
        <button className="btn ghost" onClick={exportSvg}><Icon name="download" />SVG</button>
        <button className="btn ghost" onClick={exportJson}><Icon name="download" />JSON</button>
      </div>
    </div>
  )
}
