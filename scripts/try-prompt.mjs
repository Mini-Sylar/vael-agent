// Sends one prompt through the playground and saves a screenshot. Calls the model, so it costs tokens.
// Needs the dev server: `pnpm try "a booking board for this week" shot.png`. WAIT=ms waits longer after the call ends.
import { chromium } from 'playwright'

const [prompt, out = 'try.png'] = process.argv.slice(2)
if (!prompt) throw new Error('Usage: pnpm try "<prompt>" [screenshot.png]')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } })
const logs = []
page.on(
  'console',
  (m) =>
    ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text().slice(0, 300)}`),
)
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message.slice(0, 300)}`))
await page.goto(process.env.URL ?? 'http://localhost:5290/')
await page.locator('textarea').fill(prompt)
await page.keyboard.press('Enter')
const t0 = Date.now()
await page
  .waitForFunction(
    () =>
      document.querySelector('.meta')?.textContent?.includes('whole screen') &&
      !!document.querySelector('.composer [type=submit]'),
    null,
    { timeout: 120000 },
  )
  .catch(() => logs.push('timed out'))
await page.waitForTimeout(Number(process.env.WAIT ?? 2500))
console.log(`${await page.locator('.meta').textContent()} | wall ${Date.now() - t0} ms`)
console.log((await page.locator('.log').innerText()).slice(0, 400))
await page.screenshot({ path: out, fullPage: true })
// The call itself, next to the screenshot.
await import('node:fs').then((fs) =>
  page
    .evaluate(() => window.__lastCall)
    .then((c) => fs.writeFileSync(out.replace(/\.png$/, '.json'), JSON.stringify(c, null, 2))),
)
if (logs.length) console.log(logs.slice(0, 15).join('\n'))
await browser.close()
