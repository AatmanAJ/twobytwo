import { useCallback, useRef, useState } from 'react'

/** Undo/redo with coalescing for typing and transient updates for drags. */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] })
  const last = useRef<{ key?: string; at: number }>({ at: 0 })
  const base = useRef<T | null>(null)

  const update = useCallback((fn: (t: T) => T, key?: string) => {
    setState(s => {
      const next = fn(s.present)
      if (next === s.present) return s
      const now = Date.now()
      const coalesce = key && last.current.key === key && now - last.current.at < 1200
      last.current = { key, at: now }
      if (coalesce) return { ...s, present: next, future: [] }
      return { past: [...s.past.slice(-199), s.present], present: next, future: [] }
    })
  }, [])

  /** start a gesture: later `transient` calls don't create history entries */
  const begin = useCallback(() => { setState(s => { base.current = s.present; return s }) }, [])
  const transient = useCallback((fn: (t: T) => T) => setState(s => ({ ...s, present: fn(s.present) })), [])
  const end = useCallback(() => {
    setState(s => {
      const b = base.current
      base.current = null
      last.current = { at: 0 }
      if (b === null || b === s.present) return s
      return { past: [...s.past.slice(-199), b], present: s.present, future: [] }
    })
  }, [])

  const undo = useCallback(() => setState(s => s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s), [])
  const redo = useCallback(() => setState(s => s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s), [])
  const reset = useCallback((t: T) => setState({ past: [], present: t, future: [] }), [])

  return { value: state.present, canUndo: state.past.length > 0, canRedo: state.future.length > 0, update, begin, transient, end, undo, redo, reset }
}
