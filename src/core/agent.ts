// Tools shared by the MCP server (HTTP in the worker, stdio in the CLI).
import type { Chart, ChartInput } from './types'
import { LIMITS, normalizeChart as normalizeChartRaw, parseItems, encodeChart, describeChart, declutter, normalizeItem, encodeTemplate, templateFromChart, type SharedTemplate } from './model'
import { templates, getTemplate, categories } from './templates'
import { themes } from './themes'
import { toSVG } from './scene'
import { chartJsonSchema, itemJsonSchema } from './schema'

export interface ToolContent { type: 'text'; text: string }
export interface ImageContent { type: 'image'; data: string; mimeType: string }
export type Content = ToolContent | ImageContent
export interface ToolResult { content: Content[]; isError?: boolean }

export interface AgentRuntime {
  baseUrl: string
  /** chart → svg string, with images inlined */
  renderSvg: (chart: Chart, args: Record<string, unknown>) => Promise<string>
  renderPng: (chart: Chart, args: Record<string, unknown>) => Promise<Uint8Array>
  /** optional: persist the file (CLI) */
  save?: (path: string, data: Uint8Array | string) => Promise<void>
  /** optional: short link (worker) */
  shorten?: (chart: Chart) => Promise<string>
}

const chartArg = { ...chartJsonSchema, description: 'a full chart object (as returned by create_chart)' }
const itemsArg = {
  description: 'Items to place. Either shorthand text like "@karpathy:90,85; @sama:30,70; openai.com:60,40; 🔥 Fire:20,20; github:torvalds" (x,y in 0–100, omit to auto-place) or an array of item objects.',
  anyOf: [{ type: 'string' }, { type: 'array', items: itemJsonSchema }],
}

export const tools = [
  {
    name: 'list_templates',
    description: 'List chart templates (X poster types, aura charts, alignment charts, AI tools, careers, etc.) with their axes.',
    inputSchema: { type: 'object', properties: { category: { type: 'string', enum: categories.map(c => c.id) } } },
  },
  {
    name: 'create_chart',
    description: 'Create a 2x2 / alignment / aura chart. Start from a template or set axes yourself. Returns the chart JSON, a shareable editor link and a description. x/y are 0–100 where 100 is the axis "max" label (right / top).',
    inputSchema: {
      type: 'object',
      properties: {
        template: { type: 'string', description: 'template id from list_templates, e.g. x-poster-types, x-aura, alignment, ai-tools' },
        title: { type: 'string' }, subtitle: { type: 'string' }, credit: { type: 'string' },
        x_axis: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, description: '[left label, right label]' },
        y_axis: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, description: '[bottom label, top label]' },
        grid: { type: 'string', enum: ['2x2', '3x3', '1x1', '4x4'] },
        cells: { type: 'array', items: { type: 'string' } },
        items: itemsArg,
        theme: { type: 'string', enum: Object.keys(themes) },
        aspect: { type: 'string', enum: ['1:1', '4:5', '5:4', '16:9', '9:16'] },
        tidy: { type: 'boolean', description: 'push overlapping items apart' },
      },
    },
  },
  {
    name: 'add_items',
    description: 'Add items to an existing chart and return the updated chart.',
    inputSchema: { type: 'object', properties: { chart: chartArg, items: itemsArg, tidy: { type: 'boolean' } }, required: ['chart', 'items'] },
  },
  {
    name: 'move_item',
    description: 'Move, rename or remove an item (matched by id, handle or name).',
    inputSchema: { type: 'object', properties: { chart: chartArg, match: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, name: { type: 'string' }, remove: { type: 'boolean' } }, required: ['chart', 'match'] },
  },
  {
    name: 'render_chart',
    description: 'Render a chart to PNG (default) or SVG. Returns the image.',
    inputSchema: { type: 'object', properties: { chart: chartArg, format: { type: 'string', enum: ['png', 'svg'] }, scale: { type: 'number', minimum: 0.5, maximum: 3 }, save_to: { type: 'string', description: 'CLI only: write the file to this path' }, offline: { type: 'boolean', description: 'CLI only: skip fetching avatars' } }, required: ['chart'] },
  },
  {
    name: 'describe_chart',
    description: 'Describe a chart in plain text: axes, and where every item sits.',
    inputSchema: { type: 'object', properties: { chart: chartArg }, required: ['chart'] },
  },
  {
    name: 'share_chart',
    description: 'Get a share link that opens the chart in the twobytwo editor.',
    inputSchema: { type: 'object', properties: { chart: chartArg }, required: ['chart'] },
  },
  {
    name: 'make_template',
    description: 'Make a reusable, shareable template (axes, grid, cell labels, theme, optional starter items) that people can open, remix and fill in. Start from a built-in template, a chart, or set axes yourself. Returns a template link and a "start a chart from it" link.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'template name shown in the gallery' },
        blurb: { type: 'string', description: 'one-line description' },
        author: { type: 'string', description: 'e.g. your @handle' },
        chart: { ...chartJsonSchema, description: 'optional: base the template on this chart' },
        template: { type: 'string', description: 'optional: built-in template id to start from' },
        title: { type: 'string' }, subtitle: { type: 'string' },
        x_axis: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, description: '[left label, right label]' },
        y_axis: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, description: '[bottom label, top label]' },
        grid: { type: 'string', enum: ['2x2', '3x3', '1x1', '4x4', '3x2', '2x3'] },
        cells: { type: 'array', items: { type: 'string' } },
        items: { ...itemsArg, description: 'optional starter items (kept in the template)' },
        theme: { type: 'string', enum: Object.keys(themes) },
        aspect: { type: 'string', enum: ['1:1', '4:5', '5:4', '16:9', '9:16'] },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_schema',
    description: 'JSON schema of a chart.',
    inputSchema: { type: 'object', properties: {} },
  },
] as const

const text = (t: string): ToolContent => ({ type: 'text', text: t })
/** normalise + enforce the same limits as the REST API */
function normalizeChart(input: unknown): Chart {
  const c = normalizeChartRaw(input)
  if (c.items.length > LIMITS.items) throw new Error(`too many items (max ${LIMITS.items})`)
  return c
}
export const clampScale = (v: unknown) => Math.min(3, Math.max(0.5, Number(v) || 1))
const toItems = (v: unknown, start: number) => typeof v === 'string' ? parseItems(v, start) : Array.isArray(v) ? v.map((x, i) => normalizeItem(x, start + i)) : []

export function shareUrl(base: string, chart: Chart) {
  return `${base.replace(/\/$/, '')}/c#c=${encodeChart(chart)}`
}


/** create_chart / make_template: a chart from a template, a chart, or axes */
function buildChart(args: Record<string, unknown>): Chart {
  const base: ChartInput = args.chart ? normalizeChart(args.chart) : args.template ? JSON.parse(JSON.stringify(getTemplate(String(args.template))?.chart ?? (() => { throw new Error(`unknown template "${args.template}". Call list_templates.`) })())) : { title: 'Untitled chart', axes: { x: { min: 'Low', max: 'High' }, y: { min: 'Low', max: 'High' } } }
  const xa = args.x_axis as string[] | undefined, ya = args.y_axis as string[] | undefined
  const g = typeof args.grid === 'string' ? args.grid.match(/^(\d)x(\d)$/) : null
  let chart = normalizeChart({
    ...base,
    title: (args.title as string) ?? base.title,
    subtitle: (args.subtitle as string) ?? base.subtitle,
    credit: (args.credit as string) ?? base.credit,
    axes: { x: xa ? { min: xa[0], max: xa[1] } : base.axes?.x, y: ya ? { min: ya[0], max: ya[1] } : base.axes?.y },
    grid: g ? { cols: +g[1], rows: +g[2] } : base.grid,
    cells: (args.cells as string[]) ?? base.cells,
    style: { ...base.style, ...(args.theme ? { theme: args.theme as string } : {}), ...(args.aspect ? { aspect: args.aspect as never } : {}) },
    items: [...(base.items ?? [])],
  })
  chart.items.push(...toItems(args.items, chart.items.length))
  if (args.tidy) chart.items = declutter(chart.items)
  return normalizeChart(chart)
}

async function chartOut(rt: AgentRuntime, chart: Chart): Promise<ToolResult> {
  const link = rt.shorten ? await rt.shorten(chart).catch(() => shareUrl(rt.baseUrl, chart)) : shareUrl(rt.baseUrl, chart)
  return { content: [text(`${describeChart(chart)}\n\nOpen / edit: ${link}`), text(JSON.stringify(chart))] }
}

export async function callTool(rt: AgentRuntime, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  try {
    switch (name) {
      case 'list_templates': {
        const list = templates.filter(t => !args.category || t.category === args.category)
        return { content: [text(list.map(t => `${t.id} [${t.category}] "${t.name}": x ${t.chart.axes.x.min} → ${t.chart.axes.x.max}; y ${t.chart.axes.y.min} → ${t.chart.axes.y.max}${t.chart.cells ? `; cells: ${t.chart.cells.join(' / ')}` : ''}`).join('\n'))] }
      }
      case 'create_chart': return chartOut(rt, buildChart(args))
      case 'make_template': {
        const chart = buildChart({ ...args, title: args.title ?? (args.template || args.chart ? undefined : args.name) })
        const t: SharedTemplate = { name: String(args.name ?? ''), blurb: String(args.blurb ?? ''), author: args.author ? String(args.author) : undefined, chart: templateFromChart(chart, { keepItems: true }) }
        const code = encodeTemplate(t)
        const b = rt.baseUrl.replace(/\/$/, '')
        return { content: [text(`Template "${t.name}": ${describeChart(t.chart)}\n\nTemplate page (preview, save, remix): ${b}/t#t=${code}\nStart a chart from it: ${b}/new?tpl=${code}\nRender it: ${b}/api/render.png?tpl=${code}`)] }
      }
      case 'add_items': {
        const chart = normalizeChart(args.chart)
        chart.items.push(...toItems(args.items, chart.items.length))
        if (args.tidy) chart.items = declutter(chart.items)
        return chartOut(rt, normalizeChart(chart))
      }
      case 'move_item': {
        const chart = normalizeChart(args.chart)
        const m = String(args.match).replace(/^@/, '').toLowerCase()
        const idx = chart.items.findIndex(i => i.id === args.match || i.handle?.toLowerCase() === m || i.name.toLowerCase() === m)
        if (idx < 0) throw new Error(`no item matches "${args.match}"`)
        if (args.remove) chart.items.splice(idx, 1)
        else chart.items[idx] = normalizeItem({ ...chart.items[idx], ...(args.x != null ? { x: args.x as number } : {}), ...(args.y != null ? { y: args.y as number } : {}), ...(args.name ? { name: args.name as string } : {}) })
        return chartOut(rt, chart)
      }
      case 'render_chart': {
        const chart = normalizeChart(args.chart)
        if (args.format === 'svg') {
          const svg = await rt.renderSvg(chart, args)
          if (args.save_to && rt.save) await rt.save(String(args.save_to), svg)
          return { content: [text(svg)] }
        }
        const png = await rt.renderPng(chart, args)
        if (args.save_to && rt.save) await rt.save(String(args.save_to), png)
        let s = ''
        for (let i = 0; i < png.length; i += 0x8000) s += String.fromCharCode(...png.subarray(i, i + 0x8000))
        return { content: [{ type: 'image', data: btoa(s), mimeType: 'image/png' }, text(`Rendered "${chart.title}" (${png.length} bytes)${args.save_to ? ` → ${args.save_to}` : ''}. Edit: ${shareUrl(rt.baseUrl, chart)}`)] }
      }
      case 'describe_chart': return { content: [text(describeChart(normalizeChart(args.chart)))] }
      case 'share_chart': {
        const chart = normalizeChart(args.chart)
        return { content: [text(rt.shorten ? await rt.shorten(chart) : shareUrl(rt.baseUrl, chart))] }
      }
      case 'get_schema': return { content: [text(JSON.stringify(chartJsonSchema))] }
      default: return { content: [text(`unknown tool ${name}`)], isError: true }
    }
  } catch (e) {
    return { content: [text(`Error: ${(e as Error).message}`)], isError: true }
  }
}

export { toSVG }
