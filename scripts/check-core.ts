// The page's own A2UI core, without a browser: data paths, functions, bindings, and what the server refuses.
import assert from 'node:assert/strict'
import { computed } from 'vue'
import { DataModel } from '../src/render/data-model'
import { Surface } from '../src/render/surface'
import { queryRows } from '../src/data'
import { validateRender } from '../src/validate'
import { away, dayOf, isoDay, read, today } from '../src/render/value'
import { activityOf, agendaDays, compareRows, fieldsOf, pick, spanOf } from '../src/render/views'

let count = 0
const is = (got: unknown, want: unknown, what: string) => {
  count++
  assert.deepEqual(got, want, what)
}
const at = (path: string) => ({ '@path': path })
const call = (name: string, args: object) => ({ '@call': name, args })

// Data: what was written, what is around it and what is inside it update; the rest doesn't.
const data = new DataModel()
const rows = [
  { id: 1, a: { b: 1 } },
  { id: 2, a: { b: 2 } },
]
data.set('/rows', rows)
let runs = 0
const other = computed(() => (runs++, data.read('/rows/1/id')))
const inside = computed(() => data.read('/rows/0/a/b'))
const list = computed(() => data.read('/rows') as object[])
const before = [other.value, inside.value, list.value]
data.set('/rows/0/a', { b: 5 })
is(before.slice(0, 2), [2, 1], 'reads')
is([other.value, inside.value, runs], [2, 5, 1], 'only what changed updates')
is(list.value === before[2], false, 'the list is a new one')
is(list.value[1], data.get('/rows/1'), 'and its rows are the same objects')
is(rows[0]!.a.b, 1, "the app's own rows are never written to")
data.set('/new/0/x~1y', 1)
is(data.get('/new'), [{ 'x/y': 1 }], 'makes what is missing')
data.set('/new/0', null)
data.set('/gone', null)
is([data.get('/new'), data.get('/gone')], [[undefined], undefined], 'null removes')
for (const bad of ['/__proto__/x', '/a/constructor', '/rows/x', '/rows/99999', '/rows/0/id/x'])
  assert.throws(() => data.set(bad, 1), bad)

// Functions and bindings.
const surface = new Surface('s', () => {})
surface.data.set('/', {
  n: 1234.5,
  d: '2026-12-05',
  dt: '2026-12-05T23:30:00+02:00',
  'a/b': 'slash',
  rows: [{ t: 'one' }],
})
const text = (value: string, base = '/') => surface.resolve(call('formatString', { value }), base)
is(text('Hi ${/a~1b}, ${n} ${/none}é'), 'Hi slash, 1234.5 é', 'paths in a text')
is(text('\\${n} ${{'), undefined, 'a broken text draws nothing')
is(text("${formatDate(value: ${/d}, format: 'yyyy/M/d HH:mm')}"), '2026/12/5 00:00', 'calls')
is(
  text('${formatDate(value: /dt, format: "d \'at\' h:mm a")}'),
  '5 at 11:30 PM',
  'hours as written',
)
is(text('${t} ${@index(offset: 1)}', '/rows/0'), 'one 1', "an item's own path")
is(surface.resolve(call('regex', { value: 'a', pattern: 'a' })), undefined, 'no regex on the page')
is(surface.resolve({ a: [at('/n')], b: 1 }), { a: [1234.5], b: 1 }, 'bindings at any depth')

// A component the page doesn't fully know still draws.
is(surface.put({ id: 'x', component: 'Nope' }), false, 'an unknown component')
is(surface.put({ id: 'x', component: 'Column', children: ['x'] }), false, 'inside itself')
is(
  surface.put({ id: 'x', component: 'Input', modelValue: at('/n'), nope: 1 }),
  true,
  'unknown prop',
)
const bound = surface.bind(surface.component('x').value!, '/')
is(
  Object.keys({ ...bound.fixed, ...bound.read() }).sort(),
  ['modelValue', 'setModelValue'],
  'props',
)

// The server says no to what would draw nothing.
const errors = (...components: Record<string, unknown>[]) => {
  const root = { id: 'root', component: 'Page', title: 'T', children: ['a'] }
  const result = validateRender({ surfaceId: 's', components: [root, ...components] })
  return result.ok ? [] : result.errors
}
const column = (id: string, children: unknown) => ({ id, component: 'Column', children })
is(errors(column('a', ['a'])), ['"a" contains itself, so it is never shown.'], 'inside itself')
is(
  errors({ id: 'a', component: 'Text', text: call('regex', { value: 'a', pattern: 'a' }) }),
  ['"a".text: there is no function "regex".'],
  'no regex',
)
is(
  errors({ id: 'a', component: 'Text', text: call('formatString', { value: '${x' }) }).length,
  1,
  'text',
)
is(
  errors(
    column('a', { componentId: 'b', path: '/thread' }),
    column('b', ['t', 'r']),
    { id: 't', component: 'Text', text: at('text') },
    column('r', { componentId: 'b', path: 'replies' }),
  ),
  [],
  'a thread of replies may repeat itself',
)
// The ready-made views, from plain rows and field names.
const on = (n: number) => isoDay(today() + n)
is([dayOf('2026-03-29') - dayOf('2026-03-28'), away(0), away(1)], [1, 'today', 'tomorrow'], 'days')
is(
  [read('in_progress').kind, read(null).text, read('2026-02-31').kind],
  ['tag', '—', 'date'],
  'read',
)
is(
  [pick({ a: 1 }, 'a'), pick({ a: 1 }, 'host'), pick({ a: 1 }, 'Two words')],
  [1, undefined, 'Two words'],
  'pick',
)
is(
  fieldsOf(undefined, [{ id: 1, spaceId: 2, title: 'x', dueDate: '' }], ['title']).map(
    (f) => f.label,
  ),
  ['Due date'],
  'no ids, nothing twice',
)
const agenda = agendaDays(
  [
    { id: 1, on: on(12), t: 'c' },
    { id: 2, on: on(1), until: on(5), t: 'a' },
    { id: 3, on: on(2), t: 'b' },
    { id: 4, on: null, t: 'd' },
  ],
  { date: 'on', end: 'until', title: 't' },
)
is(
  agenda.map((d) => [
    d.day == null ? null : d.day - today(),
    d.free,
    d.rows.map((r) => r.title).join(''),
  ]),
  [
    [0, 0, ''],
    [1, 0, 'a'],
    [2, 0, 'b'],
    [12, 6, 'c'],
    [null, 0, 'd'],
  ],
  'agenda: today is there, a day something runs through is not free, undated last',
)
is(spanOf(on(-1), on(2))!.done, 0.375, 'a day and a half of four')
is(spanOf('soon', null), null, 'no dates, no line')
const log = activityOf(
  [
    { id: 1, t: 'a', by: 'x', made: on(-2), done: on(0) },
    { id: 2, t: 'b', by: 'x', made: on(-2), done: on(3) },
  ],
  { title: 't', person: 'by' },
  [
    { date: 'made', label: 'Made' },
    { date: 'done', label: 'Done' },
  ],
)
is(
  log.days.map((d) => d.runs.map((r) => `${r.label} ${r.tone} ${r.list.length}`)),
  [['Done success 1'], ['Made muted 2']],
  'activity: newest first, runs folded, nothing from the future',
)
const compared = compareRows(
  [
    { a: 1, b: 'x', c: 10 },
    { a: 1, b: 'y', c: 5 },
  ],
  [{ field: 'a' }, { field: 'b' }, { field: 'c', better: 'lower' }],
)
is(
  compared.map((r) => [r.field.field, r.same, r.values.map((v) => v.best)]),
  [
    ['b', false, [false, false]],
    ['c', false, [false, true]],
    ['a', true, [false, false]],
  ],
  'compare: differences first',
)
is(
  queryRows([{ s: 'A' }, { s: 'B' }], {
    path: '/q',
    source: 's',
    where: { s: ['B', 'A'] },
    groupBy: 's',
    measures: [{ op: 'count', as: 'n' }],
  }),
  [
    { s: 'B', n: 1 },
    { s: 'A', n: 1 },
  ],
  'groups keep the order they were asked for in',
)
is(
  compareRows([{ n: 32.84 }, { n: 28 }], [{ field: 'n' }])[0]!.values.map((v) => v.text),
  ['32.8', '28.0'],
  'compared numbers share their decimals',
)
const view = (props: object) => errors({ id: 'a', ...props }).length
is(view({ component: 'Agenda', items: at('/x'), date: 'on', title: 't' }), 0, 'an agenda')
is(view({ component: 'Activity', items: at('/x'), title: 't' }), 1, 'activity with no dates')
is(
  view({ component: 'Record', item: at('/x/0'), title: at('/x/0/t') }) > 0,
  true,
  'a binding for a name',
)
console.log(`core: ${count} checks pass`)
