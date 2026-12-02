import { toSVG, inlineImages, type Chart, canvasSize } from '../core'

let fontCss: Promise<string> | null = null
const FONTS: [string, string, number, string][] = [
  ['Instrument Serif', 'InstrumentSerif-Regular.ttf', 400, 'normal'],
  ['Instrument Serif', 'InstrumentSerif-Italic.ttf', 400, 'italic'],
  ['Inter Tight', 'InterTight-Regular.ttf', 400, 'normal'],
  ['Inter Tight', 'InterTight-SemiBold.ttf', 600, 'normal'],
  ['Inter Tight', 'InterTight-Bold.ttf', 700, 'normal'],
  ['JetBrains Mono', 'JetBrainsMono-Regular.ttf', 400, 'normal'],
  ['JetBrains Mono', 'JetBrainsMono-SemiBold.ttf', 600, 'normal'],
]
const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b) })

function embeddedFonts() {
  fontCss ??= Promise.all(FONTS.map(async ([family, file, weight, style]) => {
    try {
      const b = await (await fetch('/fonts/' + file)).blob()
      return `@font-face{font-family:'${family}';src:url(${await blobToDataUrl(b)}) format('truetype');font-weight:${weight};font-style:${style}}`
    } catch { return '' }
  })).then(x => x.join(''))
  return fontCss
}

export async function chartSvg(chart: Chart) {
  const [imgs, css] = await Promise.all([inlineImages(chart, { proxy: '/api/avatar', emoji: false }), embeddedFonts()])
  return toSVG(chart, { resolve: it => imgs.get(it.id) ?? null, emoji: 'text', fontCss: css })
}

export async function chartPng(chart: Chart, scale = 2): Promise<Blob> {
  const svg = await chartSvg(chart)
  const { W, H } = canvasSize(chart.style.aspect)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('could not rasterise chart')); img.src = url })
    const canvas = document.createElement('canvas')
    canvas.width = W * scale; canvas.height = H * scale
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('toBlob failed')), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chart'

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000)
}

/** Downscale an uploaded image so it fits in a share link. */
export async function fileToAvatar(file: File, size = 160): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = url })
    const c = document.createElement('canvas')
    const s = Math.min(size, Math.max(img.naturalWidth, img.naturalHeight)) || size
    c.width = c.height = s
    const ctx = c.getContext('2d')!
    const k = Math.max(s / img.naturalWidth, s / img.naturalHeight)
    const w = img.naturalWidth * k, h = img.naturalHeight * k
    ctx.drawImage(img, (s - w) / 2, (s - h) / 2, w, h)
    const webp = c.toDataURL('image/webp', 0.82)
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}
