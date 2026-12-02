import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = join(__dirname, '../..')
const tsx = join(root, 'node_modules/.bin/tsx')
const cli = (...args: string[]) => execFileSync(tsx, [join(root, 'cli/index.ts'), ...args], { cwd: root, encoding: 'utf8', timeout: 60_000 })
const dir = mkdtempSync(join(tmpdir(), 'twobytwo-'))
const spec = join(dir, 'chart.json')
writeFileSync(spec, JSON.stringify({ title: 'CLI chart', axes: { x: { min: 'Talks', max: 'Ships' }, y: { min: 'Bait', max: 'Teaches' } }, items: [{ kind: 'emoji', emoji: '🔥', name: 'fire', x: 80, y: 80 }, { kind: 'text', name: 'words', x: 20, y: 30 }] }))

describe('cli', () => {
  it('renders svg and png offline', () => {
    cli('render', spec, '-o', join(dir, 'out.svg'), '--offline')
    expect(readFileSync(join(dir, 'out.svg'), 'utf8')).toContain('CLI chart')
    cli('render', spec, '-o', join(dir, 'out.png'), '--offline')
    const b = readFileSync(join(dir, 'out.png'))
    expect([...b.subarray(0, 4)]).toEqual([137, 80, 78, 71])
    expect(b.length).toBeGreaterThan(5000)
  }, 60_000)
  it('lists templates, makes charts and share urls', () => {
    expect(cli('templates')).toMatch(/x-poster-types/)
    const json = JSON.parse(cli('new', '--template', 'x-poster-types', '--title', 'Made by CLI', '--items', '@karpathy:90,90;@clown:5,5'))
    expect(json.title).toBe('Made by CLI')
    expect(json.items.length).toBe(2)
    expect(cli('url', spec, '--base', 'https://example.com').trim()).toMatch(/^https:\/\/example\.com\/c#c=[A-Za-z0-9_-]+$/)
    expect(cli('describe', spec)).toMatch(/fire/)
    expect(cli('--help')).toMatch(/mcp/)
  }, 60_000)
  it('runs an MCP stdio server', async () => {
    const transport = new StdioClientTransport({ command: tsx, args: [join(root, 'cli/index.ts'), 'mcp'], cwd: root })
    const client = new Client({ name: 'test', version: '1.0.0' })
    await client.connect(transport)
    const { tools } = await client.listTools()
    expect(tools.map(t => t.name)).toEqual(expect.arrayContaining(['list_templates', 'create_chart', 'add_items', 'render_chart', 'describe_chart']))
    const out = await client.callTool({ name: 'render_chart', arguments: { chart: JSON.parse(readFileSync(spec, 'utf8')), format: 'png', offline: true, save_to: join(dir, 'mcp.png') } })
    const content = out.content as { type: string; mimeType?: string }[]
    expect(content.some(c => c.type === 'image' && c.mimeType === 'image/png')).toBe(true)
    expect(existsSync(join(dir, 'mcp.png'))).toBe(true)
    await client.close()
  }, 60_000)
})
