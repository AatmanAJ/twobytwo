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
