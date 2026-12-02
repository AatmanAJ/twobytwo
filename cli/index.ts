import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  normalizeChart, toSVG, templates, getTemplate, parseItems, inlineImages, describeChart, declutter,
  agentTools, callTool, shareUrl, themes, chartFromQuery, clampScale, safeImageUrl, type Chart,
} from '../src/core'

const VERSION = '0.1.0'
const BASE = process.env.TWOBYTWO_URL || 'https://twobytwo.app'
const here = dirname(fileURLToPath(import.meta.url))

function fontFiles(): string[] {
  for (const d of [join(here, '../assets/fonts'), join(here, '../../assets/fonts'), join(process.cwd(), 'assets/fonts')]) {
    if (existsSync(d)) return readdirSync(d).filter(f => f.endsWith('.ttf')).map(f => join(d, f))
  }
  return []
}

async function renderPng(svg: string, width?: number): Promise<Uint8Array> {
  const { Resvg } = await import('@resvg/resvg-js')
  const r = new Resvg(svg, {
    font: { fontFiles: fontFiles(), loadSystemFonts: true, defaultFontFamily: 'Inter Tight', sansSerifFamily: 'Inter Tight', serifFamily: 'Instrument Serif', monospaceFamily: 'JetBrains Mono' },
    fitTo: width ? { mode: 'width', value: width } : { mode: 'zoom', value: 2 },
  })
  return r.render().asPng()
}

async function svgFor(chart: Chart, offline: boolean) {
  const imgs = offline ? new Map<string, string>() : await inlineImages(chart, { allow: safeImageUrl })
  return toSVG(chart, { resolve: it => imgs.get(it.id) ?? null, emoji: offline ? 'text' : 'image' })
}

const HELP = `twobytwo ${VERSION} — make 2x2 / alignment / aura charts from the terminal (MIT)

Usage
  twobytwo new [--template id] [--title t] [--x "Left,Right"] [--y "Bottom,Top"] [--items "@a:10,90;@b"] [--theme t] [--tidy]
                                      print chart JSON
  twobytwo render <chart.json|-> [-o out.png|out.svg] [--offline] [--width 2400]
                                      render to PNG or SVG (avatars fetched from unavatar.io)
  twobytwo add <chart.json> <items>   add items (shorthand) and print the chart
  twobytwo url <chart.json> [--base https://…]    editor share link
  twobytwo describe <chart.json>      plain-text summary
  twobytwo templates                  list templates
  twobytwo themes                     list themes
  twobytwo schema                     chart JSON schema
  twobytwo mcp                        run an MCP server over stdio (for Claude, Cursor, …)

Item shorthand: "@handle:x,y; github:user; openai.com:70,20; 🔥 Fire:20,20; \\"Text\\":50,50" — x,y in 0–100.

Add to Claude Code:  claude mcp add twobytwo -- npx -y twobytwo mcp
Remote MCP:          ${BASE}/mcp
`

function args(argv: string[]) {
  const pos: string[] = []
  const flags: Record<string, string | boolean> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '-o') flags.o = argv[++i]
    else if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=')
      if (v !== undefined) flags[k] = v
      else if (argv[i + 1] && !argv[i + 1].startsWith('-') && !['offline', 'tidy', 'help', 'version'].includes(k)) flags[k] = argv[++i]
      else flags[k] = true
    } else if (a === '-h') flags.help = true
    else pos.push(a)
  }
  return { pos, flags }
}

const readChart = (file: string): Chart => normalizeChart(JSON.parse(file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8')))
const out = (s: string) => process.stdout.write(s.endsWith('\n') ? s : s + '\n')

async function mcpServer() {
  const { Server } = await import('@modelcontextprotocol/sdk/server/index.js')
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js')
  const { ListToolsRequestSchema, CallToolRequestSchema } = await import('@modelcontextprotocol/sdk/types.js')
  const server = new Server({ name: 'twobytwo', version: VERSION }, {
    capabilities: { tools: {} },
    instructions: 'Make 2x2 / alignment / aura charts. Flow: list_templates → create_chart (items shorthand "@handle:x,y; ...") → render_chart. x/y 0–100, 100 = right/top. render_chart can save_to a file path.',
  })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: agentTools as never }))
  server.setRequestHandler(CallToolRequestSchema, async req => {
    const a = (req.params.arguments ?? {}) as Record<string, unknown>
    return callTool({
      baseUrl: BASE,
      renderSvg: c => svgFor(c, Boolean(a.offline)),
      renderPng: async c => renderPng(await svgFor(c, Boolean(a.offline)), Math.round(1200 * clampScale(a.scale))),
      save: async (p, data) => {
        // agents can be prompt-injected: only write image files, never overwrite anything else
        const f = resolve(p)
        const ext = extname(f).toLowerCase()
        if (ext !== (typeof data === 'string' ? '.svg' : '.png')) throw new Error('save_to must end in .png (or .svg for svg)')
        if (existsSync(f) && !/\.(png|svg)$/i.test(f)) throw new Error('refusing to overwrite')
        mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data)
      },
    }, req.params.name, a) as never
  })
  await server.connect(new StdioServerTransport())
}
