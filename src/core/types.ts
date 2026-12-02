export type ItemKind =
  | 'x' | 'github' | 'bluesky' | 'youtube' | 'instagram' | 'tiktok' | 'reddit' | 'twitch' | 'threads'
  | 'domain' | 'image' | 'emoji' | 'text'

export const PLATFORMS = ['x', 'github', 'bluesky', 'youtube', 'instagram', 'tiktok', 'reddit', 'twitch', 'threads'] as const
export type Platform = typeof PLATFORMS[number]

export interface Item {
  id: string
  kind: ItemKind
  name: string
  handle?: string
  domain?: string
  image?: string
  emoji?: string
  /** 0 = left (x.min), 100 = right (x.max) */
  x: number
  /** 0 = bottom (y.min), 100 = top (y.max) */
  y: number
  /** size multiplier, 0.5 – 3 */
  size?: number
  /** ring colour override */
  color?: string
  note?: string
}

export interface Axis { min: string; max: string }

export type Aspect = '1:1' | '4:5' | '5:4' | '16:9' | '9:16'
export type Shape = 'circle' | 'rounded' | 'square'
export type FontPreset = 'serif' | 'sans' | 'mono'
export type AxisLabels = 'outside' | 'inside'
export type Density = 'cozy' | 'dense'
export type AxisStyle = 'tag' | 'text'

export interface Style {
  theme: string
  aspect: Aspect
  avatarSize: number
  shape: Shape
  showNames: boolean
  arrows: boolean
  quadrantTint: boolean
  font: FontPreset
  watermark: boolean
  /** where the 2×2 axis tags sit: past the arrow tips outside the plot, or inside it */
  axisLabels: AxisLabels
  /** dense: small avatars, names beside them with leader lines, a numbered key when a name can't fit */
  density: Density
  /** tag: black pills; text: plain coloured words (green top, red bottom) */
  axisStyle: AxisStyle
  /** faint quarter guides and dashed centre lines */
  guides: boolean
}

export interface Chart {
  version: 1
  title: string
  subtitle: string
  axes: { x: Axis; y: Axis }
  grid: { cols: number; rows: number }
  /** row-major cell labels, top-left first */
  cells?: string[]
  items: Item[]
  style: Style
  credit?: string
}

export type ChartInput = Partial<Omit<Chart, 'items' | 'style' | 'axes' | 'grid'>> & {
  items?: Partial<Item>[]
  style?: Partial<Style> & Record<string, unknown>
  axes?: { x?: Partial<Axis>; y?: Partial<Axis> }
  grid?: Partial<{ cols: number; rows: number }>
}

export interface Theme {
  id: string
  name: string
  dark: boolean
  bg: string
  text: string
  muted: string
  grid: string
  axis: string
  accent: string
  labelBg: string
  labelText: string
  ring: string
  tints: [string, string, string, string]
  stripes?: string[]
  pattern?: 'dots' | 'lines' | 'grid' | 'none'
  /** colours for text-style axis words: top / bottom */
  good?: string
  bad?: string
  /** soft vertical gradient on the plot: top, bottom */
  plotGradient?: [string, string]
}
