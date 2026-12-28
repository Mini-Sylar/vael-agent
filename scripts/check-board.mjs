// A hand-written board (the prompt's pattern, no model): drags a card into the next column and checks
// that both lists change, the app gets moveBooking, and the screen reloads its queries. Needs `pnpm dev`.
import { chromium } from 'playwright'

const template = (id) => ({
  id,
  component: 'Sortable',
  group: 'board',
  groupId: id,
  items: { '@path': `/board/${id}` },
  itemKey: 'id',
  labelKey: 'title',
  handle: 'item',
  variant: 'card',
  itemTemplate: 'booking',
  onTransfer: {
    event: {
      name: 'moveBooking',
      context: { id: { '@path': '/event/item/id' }, status: { '@path': '/event/to' } },
    },
  },
})
const call = {
  surfaceId: 'check-board',
  queries: ['requested', 'confirmed'].map((s) => ({
    path: `/board/${s}`,
    source: 'bookings',
    where: { status: s },
  })),
  components: [
    { id: 'root', component: 'Row', children: ['a', 'b'] },
    { id: 'a', component: 'Card', title: 'Requested', weight: 1, children: ['requested'] },
    { id: 'b', component: 'Card', title: 'Confirmed', weight: 1, children: ['confirmed'] },
    template('requested'),
    template('confirmed'),
    { id: 'booking', component: 'Text', text: { '@path': 'title' } },
  ],
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1300, height: 800 } })
const api = []
page.on('request', (r) => r.url().includes('/api/') && api.push(r.url().split('/api/')[1]))
// An action the app doesn't run goes to the model: never from a check, it costs and it answers.
await page.route('**/api/chat', (r) => r.abort())
await page.goto(process.env.URL ?? 'http://localhost:5290/')
await page.waitForFunction(() => window.__screen)
await page.evaluate((c) => window.__screen.apply(c, true), call)
const lists = page.locator('.ui-sortable')
await page
  .waitForFunction(
    () =>
      document.querySelectorAll('.ui-sortable [data-sortable-item], .ui-sortable li').length >= 2,
  )
  .catch(() => {})
await page.waitForTimeout(800)
const titles = (i) =>
  lists
    .nth(i)
    .evaluate((e) => e.innerText.split('\n').filter((t) => t && !/^Press|moved to/.test(t)))
const [todo, doing] = [await titles(0), await titles(1)]
const card = lists.nth(0).getByText(todo[0], { exact: true }).first()
const from = await card.boundingBox()
const to = await lists.nth(1).boundingBox()
await page.mouse.move(from.x + 20, from.y + 8)
await page.mouse.down()
for (let i = 1; i <= 20; i++)
  await page.mouse.move(
    from.x + 20 + ((to.x + 30 - from.x - 20) * i) / 20,
    from.y + 8 + ((to.y + 20 - from.y - 8) * i) / 20,
  )
await page.mouse.up()
await page.waitForTimeout(1500)
const [todoAfter, doingAfter] = [await titles(0), await titles(1)]
const moved = !todoAfter.includes(todo[0]) || todoAfter.length < todo.length
const arrived = doingAfter.includes(todo[0])
const saved = api.includes('action')
const reloaded = api.filter((a) => a === 'data').length >= 4
console.log(
  `board: moved ${moved}, arrived ${arrived}, moveBooking sent ${saved}, reloaded ${reloaded}`,
)
await browser.close()
process.exit(moved && arrived && saved && reloaded ? 0 : 1)
