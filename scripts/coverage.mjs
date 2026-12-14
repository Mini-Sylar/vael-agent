// Runs every prompt in scripts/prompts.json in one chat and lists the catalog components the agent never used.
// Calls the model once per prompt, so it costs tokens. Needs the dev server: `pnpm coverage`.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const prompts = JSON.parse(readFileSync(new URL('./prompts.json', import.meta.url), 'utf8'))
const catalog = JSON.parse(
  readFileSync(new URL('../src/generated/vael-catalog.json', import.meta.url), 'utf8'),
)
const all = Object.keys(catalog.components)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } })
await page.goto(process.env.URL ?? 'http://localhost:5290/')
for (const [i, prompt] of prompts.entries()) {
  const before = await page.evaluate(() => document.querySelectorAll('.msg.assistant').length)
  await page.locator('textarea').fill(prompt)
  await page.keyboard.press('Enter')
  // Done when a new reply exists and the composer offers Send again.
  await page
    .waitForFunction(
      (n) =>
        document.querySelectorAll('.msg.assistant').length > n &&
        !!document.querySelector('.composer [type=submit]'),
      before,
      { timeout: 180000 },
    )
    .catch(() => console.log(`  prompt ${i + 1} timed out`))
  const used = await page.evaluate(() => window.__used ?? [])
  console.log(`${i + 1}/${prompts.length}  ${used.length} types used so far`)
}
const used = new Set(await page.evaluate(() => window.__used ?? []))
const missing = all.filter((n) => !used.has(n))
console.log(`\n${all.length - missing.length}/${all.length} catalog components used`)
if (missing.length) console.log(`never used: ${missing.join(', ')}`)
await browser.close()
