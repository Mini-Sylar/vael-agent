// The demo app's own data API. In a real app this is your server; the model only ever sees `describeSources()`.
import type { Query } from '../../src/ids'
import { describeData, queryRows } from '../../src/data'

type Row = Record<string, string | number | boolean | null>
type FieldType = 'text' | 'number' | 'date' | 'money' | 'boolean'
interface Source {
  doc: string
  fields: Record<string, FieldType>
  rows: Row[]
}

// Seeded so every run shows the same demo data.
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]!
const iso = (d: Date) => d.toISOString().slice(0, 10)
// The demo data ends today, so "next" and "last week" find something.
const TODAY = Date.parse(iso(new Date()))
const daysAgo = (n: number) => new Date(TODAY - n * 86_400_000)

const PEOPLE = [
  'Alex Morgan',
  'Sam Taylor',
  'Jordan Lee',
  'Riley Chen',
  'Casey Brooks',
  'Taylor Kim',
]
const SPACES = ['Studio A', 'Studio B', 'Loft', 'Garden room']
const EVENTS = [
  'Team workshop',
  'Client meeting',
  'Product shoot',
  'Birthday party',
  'Book launch',
  'Yoga class',
  'Podcast recording',
  'Board meeting',
  'Cooking class',
  'Photo shoot',
]

const bookings: Row[] = Array.from({ length: 140 }, (_, i) => {
  const booked = daysAgo(Math.floor(rand() * 120))
  const start = new Date(booked.getTime() + (3 + Math.floor(rand() * 40)) * 86_400_000)
  return {
    id: `B-${101 + i}`,
    title: pick(EVENTS),
    space: pick(SPACES),
    host: pick(PEOPLE),
    // What is still ahead isn't done yet.
    status:
      start.getTime() < TODAY ? 'done' : pick(['requested', 'requested', 'confirmed', 'paid']),
    package: pick(['basic', 'standard', 'standard', 'premium']),
    booked: iso(booked),
    start: iso(start),
    end: iso(new Date(start.getTime() + Math.floor(rand() ** 3 * 5) * 86_400_000)),
    guests: 4 + Math.floor(rand() * 57),
  }
})

const PRODUCTS = [
  ['Desk lamp', 'Home', 45],
  ['Office chair', 'Furniture', 240],
  ['Standing desk', 'Furniture', 520],
  ['Notebook pack', 'Stationery', 12],
  ['Monitor arm', 'Home', 85],
  ['Pen set', 'Stationery', 18],
  ['Bookshelf', 'Furniture', 180],
] as const
const orders: Row[] = Array.from({ length: 900 }, (_, i) => {
  const [product, category, price] = pick(PRODUCTS)
  const quantity = 1 + Math.floor(rand() * 4)
  const age = Math.floor(rand() ** 1.3 * 365)
  return {
    id: `O-${5001 + i}`,
    date: iso(daysAgo(age)),
    region: pick(['North', 'South', 'East', 'West']),
    channel: pick(['Online', 'Online', 'Store', 'Partner']),
    product,
    category,
    quantity,
    amount: Math.round(price * quantity * (0.85 + rand() * 0.3) * 100) / 100,
    customer: `${pick(['Northwind', 'Contoso', 'Fabrikam', 'Tailspin', 'Adatum', 'Litware'])} ${pick(['Ltd', 'Group', 'Co'])}`,
  }
})

const tickets: Row[] = Array.from({ length: 320 }, (_, i) => {
  const opened = daysAgo(Math.floor(rand() * 90))
  const status = pick(['open', 'pending', 'solved', 'solved', 'closed'])
  return {
    id: `#${2400 + i}`,
    subject: `${pick(['Cannot', 'Unable to', 'Error when trying to'])} ${pick(['sign in', 'export a report', 'update billing', 'invite a teammate', 'reset a password', 'connect the calendar'])}`,
    opened: iso(opened),
    status,
    category: pick(['Account', 'Billing', 'Bug', 'Feature request', 'Integrations']),
    severity: pick(['low', 'normal', 'normal', 'high', 'critical']),
    assignee: pick(PEOPLE),
    firstResponseMins: 5 + Math.floor(rand() ** 2 * 600),
    satisfaction: status === 'solved' || status === 'closed' ? 1 + Math.floor(rand() * 5) : null,
  }
})

const SENDERS = [...PEOPLE, 'Billing team', 'Design review', 'Calendar']
const SUBJECTS = [
  ['Invoice for November', 'Your invoice is ready. The total is due by the end of the month.'],
  [
    'Design review notes',
    'Thanks for the walkthrough. A few notes on spacing and the empty states.',
  ],
  ['Team offsite plan', 'Here is the draft agenda for the offsite. Let me know what to change.'],
  ['Release checklist', 'The checklist for Thursday is in the doc. Two items still need an owner.'],
  [
    'Quick question about the API',
    'Is the export endpoint paginated, or does it return everything?',
  ],
  ['Welcome aboard', 'Glad to have you on the team. Here is what your first week looks like.'],
  ['Customer feedback', 'Three customers asked for a dark theme this week. Worth a look?'],
  ['Weekly metrics', 'Sign-ups are up, churn is flat. Full numbers in the dashboard.'],
]
const messages: Row[] = Array.from({ length: 60 }, (_, i) => {
  const [subject, preview] = pick(SUBJECTS)
  const mailbox = pick(['inbox', 'inbox', 'inbox', 'inbox', 'sent', 'archive', 'drafts'])
  const received = new Date(TODAY + 17 * 36e5 - Math.floor(rand() ** 1.6 * 30 * 864e5))
  return {
    id: `M-${3001 + i}`,
    from: pick(SENDERS),
    subject,
    preview,
    body: `${preview}\n\nBest,\n${pick(PEOPLE)}`,
    mailbox,
    received: received.toISOString().slice(0, 16),
    read: mailbox !== 'inbox' || rand() > 0.35 ? 'yes' : 'no',
    starred: rand() > 0.8 ? 'yes' : 'no',
  }
}).sort((a, b) => String(b.received).localeCompare(String(a.received)))

const notifications: Row = { digest: true, mentions: true, weekly: false }

const SOURCES: Record<string, Source> = {
  bookings: {
    doc: "A venue's bookings, one row per booking. end is its last day, included.",
    fields: {
      id: 'text',
      title: 'text',
      space: 'text',
      host: 'text',
      status: 'text',
      package: 'text',
      booked: 'date',
      start: 'date',
      end: 'date',
      guests: 'number',
    },
    rows: bookings,
  },
  orders: {
    doc: 'Shop orders over the last year, one row per order. amount is the order total in USD.',
    fields: {
      id: 'text',
      date: 'date',
      region: 'text',
      channel: 'text',
      product: 'text',
      category: 'text',
      quantity: 'number',
      amount: 'money',
      customer: 'text',
    },
    rows: orders,
  },
  messages: {
    doc: 'Email messages, newest first. received is a local date-time.',
    fields: {
      id: 'text',
      from: 'text',
      subject: 'text',
      preview: 'text',
      body: 'text',
      mailbox: 'text',
      received: 'date',
      read: 'text',
      starred: 'text',
    },
    rows: messages,
  },
  tickets: {
    doc: 'Support tickets over the last 90 days. satisfaction is 1-5, null until solved.',
    fields: {
      id: 'text',
      subject: 'text',
      opened: 'date',
      status: 'text',
      category: 'text',
      severity: 'text',
      assignee: 'text',
      firstResponseMins: 'number',
      satisfaction: 'number',
    },
    rows: tickets,
  },
  notifications: {
    doc: "One row: the signed-in person's notification settings.",
    fields: { digest: 'boolean', mentions: 'boolean', weekly: 'boolean' },
    rows: [notifications],
  },
}

export const SOURCE_NAMES = Object.keys(SOURCES)

/** What the model may know: names, fields, counts, and the values of short lists (for filters). Never rows. */
export const describeSources = () => describeData(SOURCES)

/** Runs one query against the demo's rows. */
export function runQuery(q: Query): unknown {
  const source = SOURCES[q.source]
  if (!source) throw new Error(`Unknown source "${q.source}"`)
  return queryRows(source.rows, q)
}

/** The app's own action handlers. The model is told they exist; anything else goes back to it as a message. */
/** The action names in ACTIONS, for the render check. */
export const ACTION_NAMES = [
  'openBooking',
  'moveBooking',
  'saveBooking',
  'rescheduleBooking',
  'markRead',
  'archiveMessage',
  'deleteMessage',
  'setNotifications',
]

export const ACTIONS = `Actions this app handles (the screen saves them itself; you hear nothing back):
- openBooking {id}: opens the booking's panel.
- moveBooking {id, status}: moves a booking to another status column.
- saveBooking {form: {title, host, space, status, package, start, end, guests}}: adds a booking.
- rescheduleBooking {id, start, end}: moves a booking's dates (ISO dates).
- markRead {id}, archiveMessage {id}, deleteMessage {id}: change a message.
- setNotifications {digest?, mentions?, weekly?}: changes notification settings; send only what changed.`

/** What the page shows after an action the app ran: a line for things that leave the view, and how to undo it. */
export interface ActionResult {
  handled: boolean
  done?: string
  undo?: { name: string; context: Record<string, unknown> }
}

const removed = new Map<string, { row: Row; index: number }>()

export function runAction(name: string, context: Record<string, any>): ActionResult {
  const handled = runOne(name, context)
  const id = context.id
  if (!handled) return { handled }
  if (name === 'archiveMessage')
    return { handled, done: 'Archived', undo: { name: 'restoreMessage', context: { id } } }
  if (name === 'deleteMessage')
    return { handled, done: 'Deleted', undo: { name: 'restoreMessage', context: { id } } }
  if (name === 'setNotifications')
    return { handled, done: 'Notifications updated', undo: { name, context: lastSettings } }
  return { handled }
}

let lastSettings: Record<string, unknown> = {}

function runOne(name: string, context: Record<string, any>): boolean {
  if (name === 'setNotifications') {
    const changes = Object.entries(context).filter(
      ([k, v]) => k in notifications && typeof v === 'boolean',
    )
    lastSettings = Object.fromEntries(changes.map(([k]) => [k, notifications[k]]))
    Object.assign(notifications, Object.fromEntries(changes))
    return changes.length > 0
  }
  if (name === 'moveBooking') {
    const booking = bookings.find((b) => b.id === context.id)
    if (booking && typeof context.status === 'string') booking.status = context.status
    return !!booking
  }
  if (name === 'rescheduleBooking') {
    const booking = bookings.find((b) => b.id === context.id)
    if (booking)
      Object.assign(booking, {
        start: context.start ?? booking.start,
        end: context.end ?? booking.end,
      })
    return !!booking
  }
  if (name === 'restoreMessage') {
    const gone = removed.get(context.id)
    if (!gone) return false
    removed.delete(context.id)
    const at = messages.findIndex((m) => m.id === context.id)
    if (at >= 0) messages[at] = gone.row as never
    else messages.splice(gone.index, 0, gone.row as never)
    return true
  }
  const message = messages.find((m) => m.id === context.id)
  if (name === 'markRead' && message) return ((message.read = 'yes'), true)
  if ((name === 'archiveMessage' || name === 'deleteMessage') && message) {
    const index = messages.indexOf(message)
    removed.set(String(message.id), { row: { ...message }, index })
    if (name === 'archiveMessage') message.mailbox = 'archive'
    else messages.splice(index, 1)
    return true
  }
  if (name === 'saveBooking' && context.form && typeof context.form === 'object') {
    const f = context.form as Row
    bookings.unshift({
      status: 'requested',
      package: 'standard',
      ...f,
      id: `B-${101 + bookings.length}`,
      booked: iso(daysAgo(0)),
    })
    return true
  }
  return false
}
