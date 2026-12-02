import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { normalizeChart, getTemplate, initials, type Item } from '../core'
import { ChartView, resolveAvatar } from './ChartView'
import { Icon } from './icons'
import { brand } from './brands'

// ---------- tiny animation runtime ----------
const STOP = Symbol('stop')
interface Ctl { wait(ms: number): Promise<void>; frames(ms: number, fn: (k: number) => void): Promise<void> }
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Loops an async script while `active`; unmounting or deactivating stops it at the next await. */
function useScript(run: (c: Ctl) => Promise<void>, active: boolean, deps: unknown[] = []) {
  const fn = useRef(run)
  fn.current = run
  useEffect(() => {
    if (!active || reducedMotion()) return
    let alive = true
    const ctl: Ctl = {
      wait: ms => new Promise((res, rej) => { setTimeout(() => (alive ? res() : rej(STOP)), ms) }),
      frames: (ms, f) => new Promise((res, rej) => {
        const t0 = performance.now()
        const tick = (t: number) => { if (!alive) return rej(STOP); const k = Math.min(1, Math.max(0, (t - t0) / ms)); f(k); if (k < 1) requestAnimationFrame(tick); else res() }
        requestAnimationFrame(tick)
      }),
    }
    ;(async () => { try { for (;;) await fn.current(ctl) } catch (e) { if (e !== STOP) throw e } })()
    return () => { alive = false }
  }, [active, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps
}

export function useInView(ref: RefObject<Element | null>, margin = '0px') {
  const [v, set] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { set(true); return }
    const io = new IntersectionObserver(([e]) => set(e.isIntersecting), { rootMargin: margin, threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, margin])
  return v
}

/** A person's photo with their initials underneath, so a slow or missing image never leaves a hole. */
export function Face({ item, size = 24 }: { item: Pick<Item, 'kind' | 'name' | 'handle' | 'domain' | 'emoji' | 'image'>; size?: number }) {
  const src = item.kind === 'emoji' || item.kind === 'text' ? null : resolveAvatar(item as Item)
  return (
    <span className={'face' + (item.kind === 'domain' ? ' logo' : '')} style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {item.kind === 'emoji' ? <i style={{ fontSize: size * 0.62 }}>{item.emoji}</i> : item.kind === 'text' ? <b>Aa</b> : <b>{initials(item.name)}</b>}
      {src && <img src={src} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }} />}
    </span>
  )
}

export function BrandMark({ id, size = 18 }: { id: string; size?: number }) {
  const b = brand(id)
  if (!b) return <Icon name="globe" size={size} />
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={b.path} /></svg>
}

// =====================================================================================
// 3. Agents: a tool-call run that builds the chart beside it.
// =====================================================================================
const PROMPT = 'Make a 2×2 of AI tools: worth it or hype?'
const CALLS = [
  ['create_chart', 'template: "ai-tools"', 'chart ready'],
  ['add_items', 'claude, chatgpt, cursor, midjourney', '4 logos placed'],
  ['render_chart', 'format: png, 2400px', 'chart.png'],
  ['share_chart', 'short link', 'link ready'],
] as const

export function AgentDemo() {
  const root = useRef<HTMLDivElement>(null)
  const inView = useInView(root)
  const tpl = useMemo(() => getTemplate('ai-tools')!.chart, [])
  const still = reducedMotion()
  const [typed, setTyped] = useState(still ? PROMPT : '')
  const [step, setStep] = useState(still ? 4 : -1) // index of the running call; calls before it are done
  const [count, setCount] = useState(still ? tpl.items.length : 0)
  const [shot, setShot] = useState(false)
  useScript(async ({ wait }) => {
    setTyped(''); setStep(-1); setCount(0); setShot(false)
    await wait(700)
    for (let i = 1; i <= PROMPT.length; i++) { setTyped(PROMPT.slice(0, i)); await wait(26 + ((i * 53) % 30)) }
    await wait(500)
    setStep(0); await wait(900)
    setStep(1)
    for (let i = 1; i <= tpl.items.length; i++) { await wait(380); setCount(i) }
    await wait(450)
    setStep(2); await wait(900); setShot(true); await wait(240); setShot(false)
    setStep(3); await wait(600)
    setStep(4)
    await wait(5200)
  }, inView)
  const chart = useMemo(() => normalizeChart({ ...tpl, items: tpl.items.slice(0, count), style: { ...tpl.style, font: 'sans', watermark: false } }), [tpl, count])
  return (
    <div className="agent" ref={root}>
      <div className="agent-log" aria-hidden="true">
        <div className="agent-bar"><Icon name="terminal" size={13} /><span>claude</span><em>twobytwo · mcp</em></div>
        <p className="agent-prompt"><b>›</b>{typed}{step < 0 && <i className="caret" />}</p>
        {CALLS.map(([name, args, done], i) => step >= i && (
          <div key={name} className={'agent-call' + (step > i ? ' done' : '')}>
            <span className="st">{step > i ? <Icon name="check" size={11} /> : <i className="spin" />}</span>
            <span className="nm">{name}</span>
            <span className="ar">{args}</span>
            <span className="rs">{step > i ? done : ''}</span>
          </div>
        ))}
        {step >= 4 && <p className="agent-out">Done. It’s at <u>twobytwo.app/c/Hq3TxP9a</u></p>}
      </div>
      <div className={'agent-chart' + (step >= 0 ? ' on' : '') + (shot ? ' shot' : '')}>
        <ChartView chart={chart} idPrefix="agent-" role="img" aria-label="The chart an agent just made" />
        {step >= 3 && <span className="agent-file"><Icon name="image" size={12} />chart.png<em>2400 × 2400</em></span>}
      </div>
    </div>
  )
}

/** Copy button whose icon turns into a tick for a moment. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1600); return () => clearTimeout(t) }, [done])
  return (
    <button className={'copy-btn' + (done ? ' done' : '')} onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => {})} aria-label={label}>
      <span className="ic"><Icon name="copy" size={13} /><Icon name="check" size={13} /></span>{done ? 'Copied' : label}
    </button>
  )
}
