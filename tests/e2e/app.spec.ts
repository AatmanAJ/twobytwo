import { test, expect, type Page } from '@playwright/test'

const errors = (page: Page) => {
  const list: string[] = []
  page.on('pageerror', e => list.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) list.push(m.text()) })
  return list
}
const items = (page: Page) => page.locator('[data-testid="canvas"] [data-item-id]')
const openEditor = async (page: Page, template = 'x-poster-types') => {
  await page.goto('/new?template=' + template)
  await expect(page.getByTestId('canvas')).toBeVisible()
}
const addInput = (page: Page) => page.getByTestId('add-input')

test('landing page sells the product and shows the template gallery', async ({ page }) => {
  const errs = errors(page)
  await page.goto('/')
  await expect(page).toHaveTitle(/twobytwo/i)
  await expect(page.locator('h1')).toBeVisible()
  const cards = page.getByTestId('template-card')
  expect(await cards.count()).toBeGreaterThanOrEqual(12)
  await expect(page.getByText(/MCP/).first()).toBeVisible()
  await expect(page.getByText(/MIT/).first()).toBeVisible()
  expect(errs).toEqual([])
})

test('gallery filters by category and search', async ({ page }) => {
  await page.goto('/')
  const cards = page.getByTestId('template-card')
  const all = await cards.count()
  await page.getByRole('tab', { name: /^X/ }).first().click()
  const x = await cards.count()
  expect(x).toBeGreaterThan(0)
  expect(x).toBeLessThan(all)
  await page.getByTestId('template-search').fill('alignment')
  await expect(cards.first()).toContainText(/alignment/i)
})

test('opening a template shows its cells and axes', async ({ page }) => {
  const errs = errors(page)
  await page.goto('/')
  await page.getByTestId('template-card').filter({ hasText: /poster/i }).first().click()
  await expect(page).toHaveURL(/\/(new|edit)/)
  const canvas = page.getByTestId('canvas')
  await expect(canvas).toContainText(/Shitposter/i)
  await expect(canvas).toContainText(/Ships/i)
  expect(errs).toEqual([])
})

test('add an X profile by handle and it shows its avatar', async ({ page }) => {
  await openEditor(page)
  const before = await items(page).count()
  await addInput(page).fill('@karpathy')
  await addInput(page).press('Enter')
  await expect(items(page)).toHaveCount(before + 1)
  const img = items(page).last().locator('image').first()
  await expect(img).toHaveAttribute('href', /karpathy/)
})

test('bulk paste many handles adds them all and declutters', async ({ page }) => {
  await openEditor(page, 'blank')
  await addInput(page).fill('@a1 @b2, @c3\n@d4 @e5')
  await addInput(page).press('Enter')
  await expect(items(page)).toHaveCount(5)
})

test('drag an item moves it, undo restores, redo reapplies', async ({ page }) => {
  await openEditor(page, 'blank')
  await addInput(page).fill('@dragme')
  await addInput(page).press('Enter')
  const it = items(page).first()
  const box0 = (await it.boundingBox())!
  await page.mouse.move(box0.x + box0.width / 2, box0.y + box0.height / 2)
  await page.mouse.down()
  await page.mouse.move(box0.x + 160, box0.y - 120, { steps: 8 })
  await page.mouse.up()
  const box1 = (await it.boundingBox())!
  expect(box1.x - box0.x).toBeGreaterThan(80)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => Math.round((await it.boundingBox())!.x)).toBe(Math.round(box0.x))
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(async () => (await it.boundingBox())!.x - box0.x).toBeGreaterThan(80)
})

test('keyboard: select, nudge with arrows, delete', async ({ page }) => {
  await openEditor(page, 'blank')
  await addInput(page).fill('@keys')
  await addInput(page).press('Enter')
  const it = items(page).first()
  await it.click()
  const b0 = (await it.boundingBox())!
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(async () => (await it.boundingBox())!.x - b0.x).toBeGreaterThan(20)
  await page.keyboard.press('Delete')
  await expect(items(page)).toHaveCount(0)
})

test('edit title and axis labels inline', async ({ page }) => {
  await openEditor(page, 'blank')
  await page.getByTestId('title-input').fill('Who actually ships?')
  await page.getByTestId('axis-x-max').fill('Ships daily')
  await expect(page.getByTestId('canvas')).toContainText('Who actually ships?')
  await expect(page.getByTestId('canvas')).toContainText('Ships daily')
})

test('theme switch restyles the chart', async ({ page }) => {
  await openEditor(page)
  const svg = page.locator('[data-testid="canvas"] svg[data-theme]').first()
  const t0 = await svg.getAttribute('data-theme')
  await page.getByTestId('theme-ink').click()
  await expect(svg).toHaveAttribute('data-theme', 'ink')
  expect(t0).not.toBe('ink')
})

test('export a PNG download', async ({ page }) => {
  await openEditor(page)
  await addInput(page).fill('🔥 Fire')
  await addInput(page).press('Enter')
  const dl = page.waitForEvent('download')
  await page.getByTestId('export-png').click()
  const d = await dl
  expect(d.suggestedFilename()).toMatch(/\.png$/)
  const p = await d.path()
  const fs = await import('node:fs')
  const b = fs.readFileSync(p!)
  expect([...b.subarray(0, 4)]).toEqual([137, 80, 78, 71])
  expect(b.length).toBeGreaterThan(20_000)
})

test('share link restores the exact chart in a fresh page', async ({ page, context }) => {
  await openEditor(page, 'blank')
  await page.getByTestId('title-input').fill('Shared chart 123')
  await addInput(page).fill('@one @two @three')
  await addInput(page).press('Enter')
  await page.getByTestId('share').click()
  const link = await page.getByTestId('share-url').inputValue()
  expect(link).toMatch(/\/c(#c=|\/)[A-Za-z0-9_-]+/)
  const p2 = await context.newPage()
  await p2.goto(link)
  await expect(p2.getByTestId('canvas')).toContainText('Shared chart 123')
  await expect(p2.locator('[data-testid="canvas"] [data-item-id]')).toHaveCount(3)
})

test('charts autosave to a local library', async ({ page }) => {
  await openEditor(page, 'blank')
  await page.getByTestId('title-input').fill('My saved chart')
  await addInput(page).fill('@saved')
  await addInput(page).press('Enter')
  await page.waitForTimeout(800)
  await page.goto('/')
  const mine = page.getByTestId('library-card').filter({ hasText: 'My saved chart' })
  await expect(mine).toBeVisible()
  await mine.click()
  await expect(page.getByTestId('canvas')).toContainText('My saved chart')
  await expect(items(page)).toHaveCount(1)
})

test('drop an image file onto the canvas adds it', async ({ page }) => {
  await openEditor(page, 'blank')
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQIW2P8z8DwnwEIGBkZGRgYAAAhBAP/0a6XZQAAAABJRU5ErkJggg=='
  await page.getByTestId('file-input').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(items(page)).toHaveCount(1)
})

test('switching to a 3x3 alignment grid renders 9 cells', async ({ page }) => {
  await openEditor(page, 'alignment')
  await expect(page.locator('[data-testid="canvas"] [data-cell]')).toHaveCount(9)
})

test('command palette opens with mod+k and runs actions', async ({ page }) => {
  await openEditor(page)
  await page.keyboard.press('ControlOrMeta+k')
  const pal = page.getByTestId('command-palette')
  await expect(pal).toBeVisible()
  await pal.locator('input').fill('ink')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-testid="canvas"] svg[data-theme]').first()).toHaveAttribute('data-theme', 'ink')
})

test('agents page documents MCP, CLI and URL API', async ({ page }) => {
  await page.goto('/agents')
  await expect(page.getByText(/mcp/i).first()).toBeVisible()
  await expect(page.getByText(/npx twobytwo/).first()).toBeVisible()
  await expect(page.getByText(/llms\.txt/).first()).toBeVisible()
})

test('URL API: /new with query params builds the chart', async ({ page }) => {
  await page.goto('/new?title=Query+chart&x=Talks,Ships&y=Bait,Teaches&items=@a:10,90;@b:90,10')
  await expect(page.getByTestId('canvas')).toContainText('Query chart')
  await expect(items(page)).toHaveCount(2)
})

test('mobile: editor fits without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openEditor(page)
  const sw = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(sw).toBeLessThanOrEqual(392)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(392)
})

test('dark mode toggle', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('color-mode').click()
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await page.getByTestId('color-mode').click()
  const bg2 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(bg).not.toBe(bg2)
})

test('save a chart as a template, share it, and start a chart from the link', async ({ page, context }) => {
  const errs = errors(page)
  await openEditor(page, 'x-aura')
  await addInput(page).fill('@a:80,80')
  await addInput(page).press('Enter')
  await page.getByTestId('open-save-template').click()
  await page.getByTestId('template-name').fill('My aura sorter')
  await page.getByTestId('template-save').click()
  const url = await page.getByTestId('template-url').inputValue()
  expect(url).toContain('/t#t=')
  await page.goto('/')
  await page.getByTestId('cat-mine').click()
  await expect(page.getByTestId('my-template-card')).toHaveCount(1)
  await expect(page.getByTestId('my-template-card')).toContainText('My aura sorter')
  const p2 = await context.newPage()
  await p2.goto(url)
  await expect(p2.locator('h1')).toHaveText('My aura sorter')
  await p2.getByTestId('use-template').click()
  await expect(p2).toHaveURL(/\/edit\//)
  await expect(p2.getByTestId('canvas')).toContainText('Infinite aura')
  await expect(p2.locator('[data-testid="canvas"] [data-item-id]')).toHaveCount(0)
  expect(errs).toEqual([])
})

test('remix a built-in template into your own and edit it', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-card').first().hover()
  await page.getByTestId('remix-builtin').first().click()
  await expect(page).toHaveURL(/\/template\/[A-Za-z0-9]+$/)
  await expect(page.locator('.ed-top')).toContainText('Template')
  await page.getByTestId('tpl-name').fill('Poster types, my rules')
  await page.getByTestId('axis-x-max').fill('Ships daily')
  await expect(page.getByTestId('canvas')).toContainText('Ships daily')
  await page.waitForTimeout(400)
  await page.goto('/')
  await page.getByTestId('cat-mine').click()
  await expect(page.getByTestId('my-template-card')).toContainText('Poster types, my rules')
})

test('make a template from scratch', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('create-template').click()
  await expect(page).toHaveURL(/\/template\//)
  await page.getByTestId('use-this-template').click()
  await expect(page).toHaveURL(/\/edit\//)
})

test('dense layout: a hundred creators with names beside them', async ({ page }) => {
  const list = Array.from({ length: 100 }, (_, i) => `@creator${i}:${(i * 37) % 97 + 1},${(i * 61) % 97 + 1}`).join(';')
  await page.goto('/new?template=ai-creators&items=' + encodeURIComponent(list))
  await expect(items(page)).toHaveCount(100)
  const named = await page.locator('[data-testid="canvas"] .tbt-name').count()
  const keyed = await page.locator('[data-testid="canvas"] [data-key]').count()
  expect(named + keyed).toBe(100)
  expect(named).toBeGreaterThan(75)
})

test('zoom in and out of the canvas', async ({ page }) => {
  await openEditor(page)
  await expect(page.getByTestId('zoom-value')).toHaveText('100%')
  const w0 = (await page.getByTestId('canvas').boundingBox())!.width
  await page.keyboard.press('=')
  await expect(page.getByTestId('zoom-value')).toHaveText('125%')
  expect((await page.getByTestId('canvas').boundingBox())!.width).toBeGreaterThan(w0 * 1.2)
  await page.getByTestId('zoom-value').click()
  await expect(page.getByTestId('zoom-value')).toHaveText('100%')
})

test('mobile: bottom sheet editor with tabs, chart stays big', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openEditor(page)
  await expect(page.getByTestId('sheet')).toBeVisible()
  const box = (await page.getByTestId('canvas').boundingBox())!
  expect(box.width).toBeGreaterThan(340)
  await page.getByTestId('sheet-tab-add').click()
  await addInput(page).fill('@karpathy:80,80')
  await addInput(page).press('Enter')
  await expect(items(page)).toHaveCount(1)
  await page.getByTestId('sheet-tab-style').click()
  await page.getByTestId('theme-ink').click()
  await expect(page.locator('[data-testid="canvas"] svg')).toHaveAttribute('data-theme', 'ink')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(392)
})

test('landing: the hero is a live 2x2: drag someone, add yourself, carry it into the editor', async ({ page }) => {
  const errs = errors(page)
  await page.goto('/')
  const me = page.locator('[data-body="me"]')
  await expect(me).toHaveClass(/in/)
  await page.waitForTimeout(1600) // tokens drop and settle
  const box = (await me.locator('.face').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 260, box.y - 60, { steps: 10 })
  await expect(page.getByTestId('hero-board')).toHaveAttribute('data-mode', 'drag')
  await expect(page.getByTestId('hero-board').locator('.iso-read')).toContainText(/x \d+ · y \d+/)
  await page.mouse.up()
  const cta = page.getByTestId('hero-cta')
  await expect(cta).toHaveAttribute('href', /items=/)
  await page.getByTestId('hero-handle').fill('levelsio')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-body="you"]')).toHaveClass(/in/)
  await expect(cta).toContainText(/editor/i)
  await expect(cta).toHaveAttribute('href', /levelsio/)
  await cta.click()
  await expect(page).toHaveURL(/\/edit\//)
  await expect(page.getByTestId('canvas').locator('[data-item-id]')).toHaveCount(11)
  expect(errs).toEqual([])
})

test('landing: scrolling the story builds the chart, fills it with a crowd and posts it', async ({ page }) => {
  await page.goto('/')
  const story = page.locator('.lp-story')
  const to = (p: number) => page.evaluate(v => { const s = document.querySelector<HTMLElement>('.lp-story')!; window.scrollTo(0, s.offsetTop + v * (s.offsetHeight - window.innerHeight)) }, p)
  const people = story.locator('.post-chart [data-item-id]')
  await to(0.02)
  await expect(people).toHaveCount(0)
  await to(0.3)
  await expect(story).toHaveAttribute('data-step', '1')
  await expect(people).toHaveCount(8)
  await to(0.74)
  await expect(story).toHaveAttribute('data-step', '3')
  await expect.poll(() => people.count()).toBeGreaterThan(60)
  await to(0.99)
  await expect(story.locator('.post-foot .heart b')).toHaveText('24K')
  await expect(page.locator('.sec-final .axtag-g')).toHaveCount(4)
  await expect(page.getByTestId('star-big')).toBeVisible()
})

test('landing: clicking an axis switches the hero board to another template, and the star is a key that links to the repo', async ({ page }) => {
  const errs = errors(page)
  await page.goto('/')
  const board = page.getByTestId('hero-board')
  await expect(board.locator('.qlabel').first()).toHaveText(/THREAD PROFESSOR/)
  await board.locator('.ax-r').click()
  await expect(board.locator('.qlabel').first()).toHaveText(/MYSTERIOUS/)
  await expect(page.getByTestId('hero-cta')).toHaveAttribute('href', /template=x-aura/)
  await expect(page.locator('.hero-fig')).toContainText('Aura chart')
  const key = page.getByTestId('star-big')
  await key.scrollIntoViewIfNeeded()
  await expect(key).toHaveAttribute('href', /github\.com/)
  expect(errs).toEqual([])
})
