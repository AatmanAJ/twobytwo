import { PLATFORMS } from './types'
import { themes } from './themes'

const axis = { type: 'object', properties: { min: { type: 'string', description: 'label at the low end (left / bottom)' }, max: { type: 'string', description: 'label at the high end (right / top)' } }, required: ['min', 'max'] }

export const itemJsonSchema = {
  type: 'object',
  description: 'Something placed on the chart: an X profile, a GitHub user, a website logo, an image, an emoji or a text sticker.',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: [...PLATFORMS, 'domain', 'image', 'emoji', 'text'], description: 'x = X/Twitter handle (default when handle is set)' },
    name: { type: 'string', description: 'display name / label' },
    handle: { type: 'string', description: 'username on the platform in `kind`, without @' },
    domain: { type: 'string', description: 'website for logo lookup, e.g. openai.com' },
    image: { type: 'string', description: 'image URL or data: URI' },
    emoji: { type: 'string' },
    x: { type: 'number', minimum: 0, maximum: 100, description: '0 = axes.x.min (left), 100 = axes.x.max (right)' },
    y: { type: 'number', minimum: 0, maximum: 100, description: '0 = axes.y.min (bottom), 100 = axes.y.max (top)' },
    size: { type: 'number', minimum: 0.4, maximum: 3, description: 'size multiplier, default 1' },
    color: { type: 'string', description: 'ring colour, hex' },
    note: { type: 'string' },
  },
  required: ['x', 'y'],
} as const

export const chartJsonSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'twobytwo chart',
  type: 'object',
  properties: {
    version: { const: 1 },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    axes: { type: 'object', properties: { x: axis, y: axis }, required: ['x', 'y'] },
    grid: { type: 'object', properties: { cols: { type: 'integer', minimum: 1, maximum: 5 }, rows: { type: 'integer', minimum: 1, maximum: 5 } }, description: '2x2 quadrant (default) or e.g. 3x3 alignment chart' },
    cells: { type: 'array', items: { type: 'string' }, description: 'cell labels, row-major from top-left' },
    items: { type: 'array', items: itemJsonSchema, maxItems: 300 },
    style: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: Object.keys(themes) },
        aspect: { type: 'string', enum: ['1:1', '4:5', '5:4', '16:9', '9:16'] },
        avatarSize: { type: 'number', minimum: 24, maximum: 200 },
        shape: { type: 'string', enum: ['circle', 'rounded', 'square'] },
        showNames: { type: 'boolean' },
        arrows: { type: 'boolean' },
        quadrantTint: { type: 'boolean' },
        font: { type: 'string', enum: ['serif', 'sans', 'mono'] },
        watermark: { type: 'boolean' },
        density: { type: 'string', enum: ['cozy', 'dense'], description: 'dense: small avatars with names beside them and leader lines, for 50–150 people (pair with avatarSize ~48)' },
        axisStyle: { type: 'string', enum: ['tag', 'text'], description: 'tag: black pills; text: plain coloured words' },
        guides: { type: 'boolean', description: 'faint quarter guides and dashed centre lines' },
        axisLabels: { type: 'string', enum: ['outside', 'inside'], description: 'Where 2x2 axis tags sit: outside the plot past the arrow tips (default) or inside it' },
      },
    },
    credit: { type: 'string', description: 'footer credit, e.g. your @handle' },
  },
  required: ['title', 'axes', 'items'],
} as const
