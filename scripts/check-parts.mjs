// Hand-written screens built from vael-agent's parts (no model): a Gantt whose bars drag and save,
// a settings Switch that saves at once, and a three-pane inbox where clicking a row opens it. Needs `pnpm dev`. SHOTS=dir saves screenshots.
import { chromium } from 'playwright'

export const gantt = {
  surfaceId: 'check-gantt',
  queries: [
    {
      path: '/plan',
      source: 'bookings',
      where: { status: ['requested', 'confirmed', 'paid'], space: 'Studio A' },
      sort: [{ field: 'start', dir: 'asc' }],
      limit: 12,
    },
  ],
  components: [
    {
      id: 'root',
      component: 'Page',
      title: 'Studio A plan',
      description: 'Upcoming bookings by start date. Drag a bar to move it.',
      children: ['card'],
    },
    { id: 'card', component: 'Card', children: ['canvas'] },
    {
      id: 'canvas',
      component: 'Canvas',
      xType: 'time',
      xDomain: {
        '@call': 'span',
        args: { of: { '@path': '/plan' }, fields: ['start', 'end'], pad: 1 },
      },
      today: true,
      children: { componentId: 'bar', path: '/plan' },
    },
    {
      id: 'bar',
      component: 'Bar',
      x: { '@path': 'start' },
      x2: { '@path': 'end' },
      text: { '@path': 'title' },
      tone: 'primary',
      tooltip: {
        '@call': 'formatString',
        args: { value: '${title} · ${host}' },
      },
      editable: true,
      onChange: {
        event: {
          name: 'rescheduleBooking',
          context: {
            id: { '@path': 'id' },
            start: { '@path': '/event/x' },
            end: { '@path': '/event/x2' },
          },
        },
      },
    },
  ],
}

// A setting that saves the moment its Switch flips: onChange runs with the new value.
export const settings = {
  surfaceId: 'check-settings',
  queries: [{ path: '/prefs', source: 'notifications' }],
  components: [
    { id: 'root', component: 'Page', title: 'Notifications', children: ['card'] },
    { id: 'card', component: 'Card', title: 'Notifications', children: ['push'] },
    {
      id: 'push',
      component: 'Switch',
      label: 'Weekly summary',
      modelValue: { '@path': '/prefs/0/weekly' },
      onChange: { event: { name: 'setNotifications', context: { weekly: { '@path': '/event' } } } },
    },
  ],
}

export const inbox = {
  surfaceId: 'check-inbox',
  queries: [
    {
      path: '/mail',
      source: 'messages',
      where: { mailbox: { '@path': '/view/mailbox' } },
      limit: 30,
    },
  ],
  components: [
    { id: 'root', component: 'Page', title: 'Mail', actions: ['compose'], children: ['panes'] },
    { id: 'compose', component: 'Button', variant: 'primary', text: 'Compose' },
    { id: 'panes', component: 'Panes', children: ['boxes', 'list', 'reader'] },
    { id: 'boxes', component: 'Pane', weight: 1, children: ['nav'] },
    {
      id: 'nav',
      component: 'NavList',
      modelValue: { '@path': '/view/mailbox' },
      items: [
        { label: 'Inbox', value: 'inbox' },
        { label: 'Sent', value: 'sent' },
        { label: 'Drafts', value: 'drafts' },
        { label: 'Archive', value: 'archive' },
      ],
    },
    {
      id: 'list',
      component: 'Pane',
      weight: 2,
      title: 'Messages',
      children: { componentId: 'row', path: '/mail' },
    },
    {
      id: 'row',
      component: 'ListItem',
      title: { '@path': 'from' },
      description: { '@path': 'subject' },
      meta: {
        '@call': 'formatDate',
        args: { value: { '@path': 'received' }, format: 'MMM d' },
      },
      selected: {
        '@call': 'equals',
        args: { a: { '@path': 'id' }, b: { '@path': '/view/open/id' } },
      },
      leading: ['who'],
      onClick: {
        functionCall: { '@call': 'setValue', args: { to: '/view/open', value: { '@path': '.' } } },
      },
    },
    { id: 'who', component: 'Avatar', name: { '@path': 'from' }, size: 'sm' },
    { id: 'reader', component: 'Pane', weight: 3, children: ['show'] },
    {
      id: 'show',
      component: 'Show',
      when: { '@path': '/view/open' },
      children: ['message'],
      otherwise: ['none'],
    },
    {
      id: 'none',
      component: 'EmptyState',
      title: 'No message selected',
      description: 'Pick a message to read it here.',
    },
    { id: 'message', component: 'Column', children: ['archive', 'subject', 'from', 'body'] },
    {
      id: 'archive',
      component: 'Button',
      variant: 'ghost',
      text: 'Archive',
      onClick: { event: { name: 'archiveMessage', context: { id: { '@path': '/view/open/id' } } } },
    },
    {
      id: 'subject',
      component: 'Text',
      text: { '@call': 'formatString', args: { value: '### ${/view/open/subject}' } },
    },
    { id: 'from', component: 'Text', variant: 'caption', text: { '@path': '/view/open/from' } },
    { id: 'body', component: 'Text', text: { '@path': '/view/open/body' } },
  ],
}

if (import.meta.url !== `file://${process.argv[1]}`) {
  // Imported for its calls only.
} else {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1300, height: 860 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  const api = []
  page.on('request', (r) => r.url().includes('/api/') && api.push(r.url().split('/api/')[1]))
  const bodies = []
  page.on('request', (r) => r.url().endsWith('/api/action') && bodies.push(r.postData() ?? ''))
  // An action the app doesn't run goes to the model: never from a check, it costs and it answers.
  await page.route('**/api/chat', (r) => r.abort())
  await page.goto(process.env.URL ?? 'http://localhost:5290/')
  await page.waitForFunction(() => window.__screen)
  const shots = process.env.SHOTS
  const results = {}

  // Gantt: bars drawn, then one dragged two days later.
  await page.evaluate((c) => window.__screen.apply(c, true), gantt)
  await page.waitForSelector('.a2-bar', { timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(600)
  results.bars = await page.locator('.a2-bar').count()
  results.ticks = await page.locator('.a2-canvas-tick').count()
  if (shots) await page.screenshot({ path: `${shots}/gantt.png`, fullPage: true })
  const bar = page.locator('.a2-bar').first()
  const box = await bar.boundingBox()
  const before = api.length
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++)
      await page.mouse.move(box.x + box.width / 2 + i * 8, box.y + box.height / 2)
    await page.mouse.up()
    await page.waitForTimeout(1200)
  }
  results.saved = api.slice(before).includes('action')

  // Settings: flipping the Switch sends its action with the new value, after the model has it.
  await page.evaluate((c) => window.__screen.apply(c, true), settings)
  const weekly = page.getByRole('switch', { name: 'Weekly summary' })
  await weekly.waitFor({ timeout: 5000 })
  await page.waitForTimeout(300)
  const was = await page.evaluate(() => window.__screen.surface.value?.data.get('/prefs/0/weekly'))
  await weekly.click()
  await page.waitForTimeout(600)
  results.setting = bodies.some(
    (b) => b.includes('setNotifications') && b.includes(`"weekly":${!was}`),
  )
  results.settingModel =
    (await page.evaluate(() => window.__screen.surface.value?.data.get('/prefs/0/weekly'))) === !was
  // Put it back, so the next run starts the same.
  await weekly.click()
  await page.waitForTimeout(600)

  // Inbox: three panes, a row click opens it in the reader.
  await page.evaluate((c) => window.__screen.apply(c, true), {
    ...inbox,
    data: undefined,
  })
  await page.evaluate(() => window.__screen.surface.value?.data.set('/view/mailbox', 'inbox'))
  await page.waitForSelector('.a2-item', { timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(600)
  results.rows = await page.locator('.a2-item').count()
  results.emptyBefore = await page.locator('.a2-empty').count()
  await page
    .locator('.a2-item')
    .nth(1)
    .click()
    .catch(() => {})
  await page.waitForTimeout(400)
  results.opened = await page
    .locator('.a2-pane')
    .nth(2)
    .locator('h3')
    .innerText()
    .catch(() => '')
  results.selected = await page.locator('.a2-item.is-selected').count()
  results.emptyAfter = await page.locator('.a2-empty').count()
  if (shots) await page.screenshot({ path: `${shots}/inbox.png`, fullPage: true })

  // Archive: the app saves it, then confirms with a toast whose Undo puts the message back.
  await page.locator('.a2-pane').nth(2).getByRole('button', { name: 'Archive' }).click()
  await page.waitForTimeout(800)
  results.toast = await page.getByText('Archived').count()
  if (shots) await page.screenshot({ path: `${shots}/toast.png` })
  const calls = api.length
  await page
    .getByRole('button', { name: 'Undo' })
    .click()
    .catch(() => {})
  await page.waitForTimeout(800)
  results.undone = results.toast > 0 && api.slice(calls).includes('action')

  // A second call on a new surface replaces the screen (a replay, the next chat turn).
  // Streamed, so root arrives after the new surface opens.
  await page.evaluate(
    async (c) => {
      for (let k = 0; k <= c.components.length; k++) {
        window.__screen.apply(
          { ...c, components: c.components.slice(0, k) },
          k === c.components.length,
        )
        await new Promise((r) => setTimeout(r, 20))
      }
    },
    { ...gantt, surfaceId: 'again' },
  )
  await page.waitForTimeout(800)
  results.newSurfaceBars = await page.locator('.a2-bar').count()

  // A short weekday ("EEE") once printed "SatSatSat"; a tag bound to null drew an empty chip.
  await page.evaluate((c) => window.__screen.apply(c, true), {
    surfaceId: 'dates',
    data: {
      rows: [
        { end: '2026-12-05', pkg: 'premium' },
        { end: '2026-12-06', pkg: null },
      ],
    },
    components: [
      { id: 'root', component: 'Page', title: 'Dates', children: ['list'] },
      { id: 'list', component: 'Column', children: { componentId: 'row', path: '/rows' } },
      { id: 'row', component: 'Row', children: ['day', 'tag'] },
      {
        id: 'day',
        component: 'Text',
        text: { '@call': 'formatDate', args: { value: { '@path': 'end' }, format: 'EEE d MMM' } },
      },
      { id: 'tag', component: 'Tag', text: { '@path': 'pkg' } },
    ],
  })
  await page.waitForTimeout(800)
  const shown = await page.locator('.a2-page').last().innerText()
  results.weekday = shown.includes('Sat 5 Dec') && !shown.includes('SatSat')
  results.tags = await page.locator('.a2-page').last().locator('.ui-tag').count()

  // A booking with no start once ran its bar, and the axis, back to 1970.
  await page.evaluate((c) => window.__screen.apply(c, true), {
    surfaceId: 'nostart',
    data: {
      rows: [
        { id: 'a', title: 'Has dates', start: '2026-12-01', end: '2026-12-04' },
        { id: 'b', title: 'End only', start: null, end: '2026-12-08' },
      ],
    },
    components: [
      { id: 'root', component: 'Page', title: 'No start', children: ['canvas'] },
      {
        id: 'canvas',
        component: 'Canvas',
        xType: 'time',
        xDomain: {
          '@call': 'span',
          args: { of: { '@path': '/rows' }, fields: ['start', 'end'], pad: 1 },
        },
        children: { componentId: 'bar', path: '/rows' },
      },
      {
        id: 'bar',
        component: 'Bar',
        x: { '@path': 'start' },
        x2: { '@path': 'end' },
        text: { '@path': 'title' },
      },
    ],
  })
  await page.waitForTimeout(800)
  const axis = (
    await page.locator('.a2-page').last().locator('.a2-canvas-tick').allInnerTexts()
  ).join(' ')
  results.noStart =
    !/19\d\d/.test(axis) &&
    (await page.locator('.a2-page').last().locator('.a2-bar.is-milestone').count()) === 1

  // A date fills its day: a drag of two days saves the new first and last days.
  const posts = []
  page.on('request', (r) => r.url().includes('/api/action') && posts.push(r.postData()))
  await page.evaluate((c) => window.__screen.apply(c, true), {
    surfaceId: 'days',
    data: { plan: [{ id: 'p0', title: 'Four days', start: '2026-12-01', end: '2026-12-04' }] },
    components: [
      { id: 'root', component: 'Page', title: 'Days', children: ['canvas'] },
      {
        id: 'canvas',
        component: 'Canvas',
        xType: 'time',
        xDomain: ['2026-11-28', '2026-12-10'],
        children: { componentId: 'bar', path: '/plan' },
      },
      {
        id: 'bar',
        component: 'Bar',
        x: { '@path': 'start' },
        x2: { '@path': 'end' },
        onChange: {
          event: {
            name: 'saveDates',
            context: { start: { '@path': '/event/x' }, end: { '@path': '/event/x2' } },
          },
        },
      },
    ],
  })
  await page.waitForTimeout(800)
  const dayBar = page.locator('.a2-page').last().locator('.a2-bar').first()
  const db = await dayBar.boundingBox()
  if (db) {
    const cell = db.width / 4
    await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++)
      await page.mouse.move(db.x + db.width / 2 + (i * 2 * cell) / 10, db.y + db.height / 2)
    await page.mouse.up()
    await page.waitForTimeout(1000)
  }
  results.dragDays = posts.some((b) => b?.includes('"start":"2026-12-03","end":"2026-12-06"'))

  // Charts: columns fitted to their values, two Series with a legend, nothing thrown.
  const byWeek = ['2026-11-02', '2026-11-09', '2026-11-16'].map((week, i) => ({
    week,
    booked: [4, 9, 6][i],
    done: [3, 5, 8][i],
  }))
  await page.evaluate((c) => window.__screen.apply(c, true), {
    surfaceId: 'charts',
    data: { byWeek },
    components: [
      { id: 'root', component: 'Page', title: 'Charts', children: ['cols', 'lines'] },
      {
        id: 'cols',
        component: 'Canvas',
        xType: 'band',
        yType: 'linear',
        children: { componentId: 'col', path: '/byWeek' },
      },
      { id: 'col', component: 'Bar', x: { '@path': 'week' }, y: { '@path': 'booked' } },
      { id: 'lines', component: 'Canvas', xType: 'band', yType: 'linear', children: ['s1', 's2'] },
      {
        id: 's1',
        component: 'Series',
        data: { '@path': '/byWeek' },
        x: 'week',
        y: 'booked',
        text: 'Created',
      },
      {
        id: 's2',
        component: 'Series',
        data: { '@path': '/byWeek' },
        x: 'week',
        y: 'done',
        text: 'Done',
      },
    ],
  })
  await page.waitForFunction(() => document.querySelectorAll('.a2-series-line').length === 2)
  await page.waitForTimeout(300)
  const chart = page.locator('.a2-page').last()
  const heights = await chart
    .locator('.a2-bar.is-column')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  results.columns = heights.length === 3 && heights[1] > heights[2] && heights[2] > heights[0]
  results.series =
    (await chart.locator('.a2-series-line').count()) === 2 &&
    (await chart.locator('.a2-canvas-legend li').count()) === 2

  // The Chart part: vael-ui's Chart from the same rows, with named series and a target line.
  await page.evaluate((c) => window.__screen.apply(c, true), {
    surfaceId: 'chart-part',
    data: { byWeek },
    components: [
      { id: 'root', component: 'Page', title: 'Chart', children: ['bars', 'trend'] },
      {
        id: 'bars',
        component: 'Chart',
        type: 'bar',
        data: { '@path': '/byWeek' },
        x: 'week',
        y: 'booked',
        label: 'Bookings made per week',
      },
      {
        id: 'trend',
        component: 'Chart',
        type: 'line',
        data: { '@path': '/byWeek' },
        x: 'week',
        y: ['booked', 'done'],
        names: { booked: 'Booked', done: 'Done' },
        referenceLines: [{ y: 5, label: 'Target' }],
        label: 'Booked and done per week',
      },
    ],
  })
  await page.waitForFunction(() => document.querySelectorAll('.ui-chart-line').length === 2, null, {
    timeout: 8000,
  })
  const part = page
    .locator('.a2-page')
    .filter({ has: page.locator('.ui-chart-reference-label') })
    .last()
  results.chart =
    (await part.locator('.ui-chart-bar').count()) === 3 &&
    (await part.locator('.ui-chart-line[data-series="done"]').count()) === 1 &&
    (await part.locator('.ui-chart-legend').getByText('Booked').count()) === 1 &&
    (await part.locator('.ui-chart-reference-label').getByText('Target').count()) === 1
  // After the entrance: bars risen, lines drawn.
  if (process.env.SHOTS)
    (await page.waitForTimeout(1600),
      await part.screenshot({ path: `${process.env.SHOTS}/chart-part.png` }))

  // Ready-made views: a click runs the action with its item; a long run opens in place.
  const dayFrom = (n) => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const openItem = { event: { name: 'openBooking', context: { id: { '@path': '/event/id' } } } }
  const viewScreen = (surfaceId, rows, view) =>
    page.evaluate((c) => window.__screen.apply(c, true), {
      surfaceId,
      data: { rows },
      components: [
        { id: 'root', component: 'Page', title: surfaceId, children: ['view'] },
        { id: 'view', title: 'title', ...view },
      ],
    })
  const rowsAt = (n) =>
    [1, 2, 3, 4, 5].map((i) => ({ id: `v${i}`, title: `Item ${i}`, on: dayFrom(n * i) }))
  const last = page.locator('.a2-page').last()
  await viewScreen('agenda', rowsAt(2), {
    component: 'Agenda',
    items: { '@path': '/rows' },
    date: 'on',
    onSelect: openItem,
  })
  await last.getByRole('button', { name: 'Item 2' }).click()
  await page.waitForTimeout(400)
  results.agenda =
    posts.some((b) => b?.includes('"id":"v2"')) && (await last.locator('.is-today').count()) === 1
  await viewScreen('activity', rowsAt(0), {
    component: 'Activity',
    items: { '@path': '/rows' },
    events: [{ date: 'on', label: 'Booked' }],
    onSelect: openItem,
  })
  await last.getByRole('button', { name: '+2 Booked' }).click()
  await last.getByRole('button', { name: 'Item 5' }).click()
  await page.waitForTimeout(400)
  results.activity = posts.some((b) => b?.includes('"id":"v5"'))

  console.log(JSON.stringify(results))
  if (errors.length) console.log(errors.slice(0, 8).join('\n'))
  await browser.close()
  const ok =
    results.bars > 0 &&
    results.saved &&
    results.setting &&
    results.settingModel &&
    results.rows > 0 &&
    results.emptyBefore === 1 &&
    results.selected === 1 &&
    !results.emptyAfter &&
    results.undone &&
    results.newSurfaceBars > 0 &&
    results.weekday &&
    results.tags === 1 &&
    results.noStart &&
    results.dragDays &&
    results.columns &&
    results.series &&
    results.chart &&
    results.agenda &&
    results.activity
  process.exit(ok ? 0 : 1)
}
