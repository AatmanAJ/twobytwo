// Renders the social card. Run with the dev server up: `npx vite --port 4318` then `node scripts/og.mjs`.
import { chromium } from '@playwright/test'
const base = process.argv[2] || 'http://localhost:4318'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
await p.goto(base + '/__og')
await p.waitForTimeout(3500)
await p.waitForFunction(() => [...document.querySelectorAll('image')].length > 0)
await p.waitForTimeout(1500)
await p.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname })
await b.close()
console.log('wrote public/og.png')
