import { useEffect, useState, useSyncExternalStore } from 'react'
import { normalizeChart, normalizeTemplate, type Chart, type SharedTemplate } from '../core'

export interface Saved { id: string; chart: Chart; updatedAt: number; createdAt: number }
/** A template the user made or remixed. Lives in this browser, shares as a /t#t=… link. */
export interface MyTemplate extends SharedTemplate { id: string; updatedAt: number; createdAt: number; remixOf?: string }

const safe = <T,>(fn: () => T, d: T): T => { try { return fn() } catch { return d } }

let saveFailed = false
let onSaveError: ((msg: string) => void) | null = null
export function setSaveErrorHandler(fn: (msg: string) => void) { onSaveError = fn }

/** A localStorage-backed list with change events, shared by the chart library and your templates. */
function collection<T extends { id: string; createdAt: number; updatedAt: number }>(key: string, parse: (raw: T) => T | null, max: number) {
  let cache: T[] | null = null
  const listeners = new Set<() => void>()
  let queued = false
  const emit = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; listeners.forEach(l => l()) }) }
  const read = (): T[] => {
    if (cache) return cache
    const raw = safe(() => JSON.parse(localStorage.getItem(key) || '[]') as unknown, [] as unknown)
    // drop bad entries one by one, so one corrupt entry can't wipe the whole list
    cache = (Array.isArray(raw) ? raw : []).flatMap((s: T) => { try { const v = s && s.id ? parse(s) : null; return v ? [v] : [] } catch { return [] } })
    return cache
  }
  const write = (list: T[]) => {
    cache = list
    try { localStorage.setItem(key, JSON.stringify(list)); saveFailed = false } catch {
      if (!saveFailed) onSaveError?.('Browser storage is full. Changes are not being saved. Export your work or delete old charts')
      saveFailed = true
    }
    emit()
  }
  const put = (entry: Omit<T, 'createdAt' | 'updatedAt'> & Partial<Pick<T, 'createdAt'>>) => {
    const list = read()
    const now = Date.now()
    const i = list.findIndex(s => s.id === entry.id)
    const full = { ...entry, updatedAt: now, createdAt: i >= 0 ? list[i].createdAt : entry.createdAt ?? now } as T
    write(i >= 0 ? [full, ...list.slice(0, i), ...list.slice(i + 1)] : [full, ...list].slice(0, max))
    return full
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === key) { cache = null; emit() } })
  return {
    read, put,
    get: (id: string) => read().find(s => s.id === id),
    remove: (id: string) => write(read().filter(s => s.id !== id)),
    use: () => useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, read, () => [] as T[]),
  }
}

const charts = collection<Saved>('tbt:library', s => s.chart ? { ...s, chart: normalizeChart(s.chart) } : null, 200)
export const readLibrary = charts.read
export const saveChart = (id: string, chart: Chart) => { charts.put({ id, chart }) }
export const getSaved = charts.get
export const deleteSaved = charts.remove
export const useLibrary = charts.use

const mine = collection<MyTemplate>('tbt:templates', t => ({ ...t, ...normalizeTemplate(t) }), 100)
export const readTemplates = mine.read
export const saveTemplate = (t: Omit<MyTemplate, 'createdAt' | 'updatedAt'>) => mine.put(t)
export const getMyTemplate = mine.get
export const deleteTemplate = mine.remove
export const useTemplates = mine.use

export function localId() {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3)
}

// ---------- routing ----------
const routeListeners = new Set<() => void>()
export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, '', to); else history.pushState(null, '', to)
  routeListeners.forEach(l => l())
  if (!replace) window.scrollTo(0, 0)
}
if (typeof window !== 'undefined') window.addEventListener('popstate', () => routeListeners.forEach(l => l()))
export function useLocation() {
  const [, set] = useState(0)
  useEffect(() => { const l = () => set(n => n + 1); routeListeners.add(l); window.addEventListener('hashchange', l); return () => { routeListeners.delete(l); window.removeEventListener('hashchange', l) } }, [])
  return { path: location.pathname, search: location.search, hash: location.hash }
}

// ---------- colour mode ----------
export function useColorMode() {
  const get = () => (document.documentElement.dataset.mode as 'light' | 'dark' | undefined) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const [mode, setMode] = useState<'light' | 'dark'>(get)
  const toggle = () => {
    const next = mode === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.mode = next
    safe(() => localStorage.setItem('tbt:mode', next), undefined)
    setMode(next)
  }
  return { mode, toggle }
}
