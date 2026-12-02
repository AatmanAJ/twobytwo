import { templates, themes } from '../src/core'

export const llmsTxt = (o: string) => `# twobytwo

> Make the viral 2x2 grid charts: X poster types (shitposter / ships / teaches / idiot), aura charts, alignment charts, "how cooked is your job", AI tool tier maps. Avatars, logos, emoji and text placed on two axes. MIT licensed.

Everything a human can do in the editor, an agent can do over HTTP, MCP or the CLI.

## MCP (recommended)
- Remote MCP (streamable HTTP, stateless): ${o}/mcp
- Local MCP over stdio: \`npx twobytwo mcp\`
- Tools: list_templates, create_chart, add_items, move_item, render_chart, describe_chart, share_chart, make_template, get_schema

Claude Code: \`claude mcp add --transport http twobytwo ${o}/mcp\`

## Coordinates
x and y run 0–100. x=0 is the left label (axes.x.min), x=100 the right (axes.x.max). y=0 is the bottom (axes.y.min), y=100 the top (axes.y.max).

## Item shorthand
Separate items with ";" or newlines. Add ":x,y" to place them, or omit to auto-place.
- \`@karpathy:90,85\` X/Twitter profile
- \`github:torvalds\`, \`bsky:jay.bsky.team\`, \`yt:mkbhd\`, \`ig:...\`, \`tiktok:...\`, \`reddit:...\`, \`twitch:...\`
- \`openai.com:70,20\` website logo
- \`🔥 Fire:20,20\` emoji with a name
- \`"Any text":50,50\` text sticker
- \`https://example.com/logo.png:40,60\` image URL

## HTTP API
- GET  ${o}/api/templates — template list
- GET  ${o}/api/render.png?template=x-poster-types&title=...&items=@a:10,90;@b:80,20 — PNG from query params
- GET  ${o}/api/render.svg?c=<code> — SVG from an encoded chart
- POST ${o}/api/render?format=png — body: chart JSON
- POST ${o}/api/charts — body: chart JSON → { id, url, image } short link with OG image
- GET  ${o}/api/charts/{id}(.png|.svg|.json)
- GET  ${o}/api/describe?c=<code> — plain-text description
- GET  ${o}/api/avatar/{x|github|bluesky|youtube|instagram|tiktok|reddit|twitch|threads|domain}/{handle} — cached avatar proxy
- Schema: ${o}/schema.json · OpenAPI: ${o}/openapi.json

Query params for /new, /api/render and /api/describe: title, subtitle, x=min,max, y=min,max, items, template, theme (${Object.keys(themes).join(', ')}), grid=2x2|3x3, cells=a|b|c|d, aspect=1:1|4:5|16:9|9:16, credit, axisLabels=outside|inside, c=<encoded chart>, tpl=<encoded template>.

## Editor links
- ${o}/new?template=x-poster-types&items=@karpathy:90,90
- ${o}/c#c=<code> opens an encoded chart

## Templates anyone can make and remix
A template is a chart people start from: axes, grid, cell labels, theme and optional starter items. Call make_template (MCP) to get links, or build one in the editor (Save as template).
- ${o}/t#t=<template code> template page: preview, save to your templates, remix
- ${o}/new?tpl=<template code> start a chart from it
- ${o}/api/render.png?tpl=<template code> render it

## CLI
- \`npx twobytwo new --template x-poster-types --items "@a:10,90;@b:80,20" > chart.json\`
- \`npx twobytwo render chart.json -o chart.png\`
- \`npx twobytwo url chart.json\`
- \`npx twobytwo describe chart.json\`

## Templates
${templates.map(t => `- ${t.id}: ${t.name} — ${t.chart.axes.x.min} ↔ ${t.chart.axes.x.max} / ${t.chart.axes.y.min} ↔ ${t.chart.axes.y.max}`).join('\n')}
`

export const openApi = (o: string) => ({
  openapi: '3.1.0',
  info: { title: 'twobytwo', version: '0.1.0', description: 'Render and share 2x2 / alignment / aura charts.', license: { name: 'MIT', identifier: 'MIT' } },
  servers: [{ url: o }],
  components: { schemas: { Chart: { $ref: `${o}/schema.json` } } },
  paths: {
    '/api/templates': { get: { summary: 'List templates', responses: { 200: { description: 'templates' } } } },
    '/api/render': {
      get: { summary: 'Render from query params', parameters: ['title', 'subtitle', 'x', 'y', 'items', 'template', 'theme', 'grid', 'cells', 'aspect', 'credit', 'c', 'format', 'width'].map(name => ({ name, in: 'query', schema: { type: 'string' } })), responses: { 200: { description: 'image/png or image/svg+xml' } } },
      post: { summary: 'Render a chart JSON', parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['png', 'svg'] } }], requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Chart' } } } }, responses: { 200: { description: 'image' } } },
    },
    '/api/charts': { post: { summary: 'Save a chart, get a short link', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Chart' } } } }, responses: { 201: { description: '{ id, url, image }' } } } },
    '/api/charts/{id}': { get: { summary: 'Get a saved chart (append .png or .svg for images)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'chart' }, 404: { description: 'not found' } } } },
    '/api/describe': { get: { summary: 'Plain-text description', responses: { 200: { description: 'text' } } } },
    '/api/avatar/{platform}/{handle}': { get: { summary: 'Cached avatar proxy', parameters: [{ name: 'platform', in: 'path', required: true, schema: { type: 'string' } }, { name: 'handle', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'image' } } } },
    '/mcp': { post: { summary: 'MCP JSON-RPC (streamable HTTP, stateless)', responses: { 200: { description: 'JSON-RPC response' } } } },
  },
})
