import { createElement, forwardRef, memo, type ReactNode, type SVGProps } from 'react'
import { buildScene, avatarUrl, type Chart, type SceneNode, type SceneOptions, type Item } from '../core'

const camel = (k: string) => k === 'class' ? 'className' : k.startsWith('data-') || k.startsWith('aria-') ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())

function toReact(n: SceneNode | string, key?: string | number): ReactNode {
  if (typeof n === 'string') return n
  const props: Record<string, unknown> = { key: n.k ?? key }
  for (const [k, v] of Object.entries(n.a ?? {})) if (v !== undefined) props[camel(k)] = v
  if (n.t === 'style') return createElement('style', props, (n.c ?? []).join(''))
  return createElement(n.t, props, ...(n.c ?? []).map((c, i) => toReact(c, i)))
}

export const resolveAvatar = (it: Item) => avatarUrl(it, { proxy: '/api/avatar' })

type Props = { chart: Chart; selected?: string[]; hint?: string; idPrefix?: string; resolve?: SceneOptions['resolve']; ghost?: SceneOptions['ghost'] } & Omit<SVGProps<SVGSVGElement>, 'ref'>

export const ChartView = memo(forwardRef<SVGSVGElement, Props>(function ChartView({ chart, selected, hint, idPrefix, resolve, ghost, ...rest }, ref) {
  const scene = buildScene(chart, { selected, hint, idPrefix, resolve: resolve ?? resolveAvatar, ghost, emoji: 'text' })
  const props: Record<string, unknown> = { ref, ...rest }
  for (const [k, v] of Object.entries(scene.a ?? {})) if (!(k === 'width' || k === 'height')) props[camel(k)] = v
  return createElement('svg', props, ...(scene.c ?? []).map((c, i) => toReact(c, i)))
}))
