import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'

export interface Command { id: string; label: string; group: string; hint?: string; run: () => void }

function score(label: string, q: string) {
  const l = label.toLowerCase()
  if (!q) return 1
  const words = l.split(/[^a-z0-9×]+/)
  let s = 0
  for (const part of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (words.includes(part)) s += 10
    else if (words.some(w => w.startsWith(part))) s += 6
    else if (l.includes(part)) s += 2
    else return 0
  }
  return s
}

export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useMemo(() => commands.map((c, n) => ({ c, s: score(c.label + ' ' + c.group, q), n })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.n - b.n).slice(0, 40).map(x => x.c), [commands, q])
  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { setI(0) }, [q])
  const run = (c?: Command) => { if (!c) return; onClose(); setTimeout(c.run, 0) }
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" data-testid="command-palette" role="dialog" aria-label="Command palette" onMouseDown={e => e.stopPropagation()}>
        <div className="palette-in">
          <Icon name="search" />
          <input ref={input} value={q} placeholder="Type a command, theme or template…" onChange={e => setQ(e.target.value)} onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI(n => Math.min(list.length - 1, n + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI(n => Math.max(0, n - 1)) }
            else if (e.key === 'Enter') { e.preventDefault(); run(list[i]) }
            else if (e.key === 'Escape') { e.preventDefault(); onClose() }
          }} />
          <kbd className="kbd">esc</kbd>
        </div>
        <ul>
          {list.map((c, n) => (
            <li key={c.id} className={n === i ? 'on' : ''} onMouseEnter={() => setI(n)} onClick={() => run(c)}>
              <span className="grp mono">{c.group}</span><span className="lbl">{c.label}</span>{c.hint && <kbd className="kbd">{c.hint}</kbd>}
            </li>
          ))}
          {!list.length && <li className="none">No matches</li>}
        </ul>
      </div>
    </div>
  )
}
