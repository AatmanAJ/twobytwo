// Cloudflare Worker entry: static app (ASSETS) + API + MCP + PNG rendering with resvg-wasm.
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '../node_modules/@resvg/resvg-wasm/index_bg.wasm'
import serif from '../assets/fonts/InstrumentSerif-Regular.ttf'
import sansRegular from '../assets/fonts/InterTight-Regular.ttf'
import sansSemi from '../assets/fonts/InterTight-SemiBold.ttf'
import sansBold from '../assets/fonts/InterTight-Bold.ttf'
import monoSemi from '../assets/fonts/JetBrainsMono-SemiBold.ttf'
import { createApp, type Env } from './app'

let ready: Promise<void> | null = null
const fonts = [serif, sansRegular, sansSemi, sansBold, monoSemi].map(b => new Uint8Array(b as unknown as ArrayBuffer)) // vite types say string; wrangler gives ArrayBuffer

const app = createApp({
  async renderPng(svg, opts) {
    ready ??= initWasm(resvgWasm)
    await ready
    const r = new Resvg(svg, {
      font: { fontBuffers: fonts, defaultFontFamily: 'Inter Tight', sansSerifFamily: 'Inter Tight', serifFamily: 'Instrument Serif', monospaceFamily: 'JetBrains Mono' },
      fitTo: { mode: 'width', value: opts?.width ?? 1600 },
    })
    const png = r.render().asPng()
    r.free()
    return png
  },
})

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) { return app.fetch(req, env, ctx) },
}
