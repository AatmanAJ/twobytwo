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
