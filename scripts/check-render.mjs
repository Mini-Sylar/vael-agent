// Renders every catalog component through the bridge (playground/all.html) and opens every overlay from its trigger.
// Needs the dev server: `pnpm dev`, then `pnpm check`. Pass a path to also save a screenshot.
import { chromium } from 'playwright'

const URL = process.env.URL ?? 'http://localhost:5290/all.html'
// An overlay appears, or the component itself shows it is open (a swipe row slides open in place).
const OVERLAY =
  '[role=dialog],[role=menu],[role=listbox],[role=tooltip],[role=grid],dialog[open],[data-open],[data-state=open],[data-state=opened],[aria-expanded=true],[data-open-side]'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const consoleLines = []
page.on(
  'console',
  (m) =>
    ['error', 'warning'].includes(m.type()) &&
    consoleLines.push(`${m.type()}: ${m.text().slice(0, 200)}`),
)
page.on('pageerror', (e) => consoleLines.push(`pageerror: ${e.message.slice(0, 200)}`))
await page.goto(URL)
await page.waitForFunction(() => window.__report, null, { timeout: 30000 })

const report = await page.evaluate(() => window.__report)
const bad = Object.entries(report).filter(([, r]) => r.errors.length || !r.drew)
// A part that must sit inside a parent fails alone and passes inside it; only its failing runs count.
const parts = new Set(
  Object.keys(report)
    .filter((k) => k.includes(' in ') && !report[k].errors.length)
    .map((k) => k.split(' in ')[0]),
)
const failing = bad.filter(
  ([n]) => !parts.has(n) && !(n.includes(' in ') && parts.has(n.split(' in ')[0])),
)
console.log(
  `${Object.keys(report).length} runs, ${failing.length} failing${parts.size ? ` (${[...parts].join(', ')} render inside their parent)` : ''}`,
)
for (const [n, r] of failing)
  console.log(`  ✗ ${n}: drew=${r.drew} ${r.errors.slice(0, 2).join(' | ')}`)
for (const [n, r] of Object.entries(report))
  if (r.warnings.length && !parts.has(n)) console.log(`  ! ${n}: ${r.warnings[0]}`)

let notOpened = 0
const triggers = await page
  .locator('.case:has(.a2-trigger)')
  .evaluateAll((els) => els.map((e) => e.dataset.name))
for (const name of triggers) {
  const count = () => page.evaluate((sel) => document.querySelectorAll(sel).length, OVERLAY)
  const before = await count()
  await page
    .locator(`.case[data-name="${name}"] .a2-trigger > *`)
    .first()
    .click({ timeout: 3000 })
    .catch(() => {})
  // Some open after a scroll or a spotlight move: poll instead of a fixed wait.
  const opened = await page
    .waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > n, [OVERLAY, before], {
      timeout: 2000,
    })
    .then(
      () => true,
      () => false,
    )
  if (!opened) (notOpened++, console.log(`  ✗ ${name}: did not open from its trigger`))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}
console.log(`${triggers.length} overlays, ${notOpened} did not open`)
if (consoleLines.length)
  console.log(`console:\n  ${[...new Set(consoleLines)].slice(0, 10).join('\n  ')}`)

if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true })
await browser.close()
process.exit(failing.length || notOpened ? 1 : 0)
