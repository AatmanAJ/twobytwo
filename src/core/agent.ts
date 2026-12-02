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
