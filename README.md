# vael-agent

vael-agent lets an AI assistant in your Vue app reply with screens people can use: a table they can sort, a calendar they can drag, a settings form that saves. The model writes each screen as [A2UI](https://a2ui.org) JSON. vael-agent renders it with [vael-ui](https://vael-ui.dev) and your own components, fills it with rows from your own API calls and runs your code when someone clicks. The model never receives your rows.

It works with any agent library that can call a tool: TanStack AI, the OpenAI SDK, the Anthropic SDK or AG-UI.

Guide: [vael-ui.dev/agent](https://vael-ui.dev/agent)

## Set it up

```sh
pnpm add vael-agent
```

Peers: `vael-ui >=0.6.0` and `vue >=3.5`.

**1. Describe your app once**, in a file your server and your page both import:

```ts
// shared/catalog.ts
import { defineCatalog } from 'vael-agent'

export const catalog = defineCatalog({
  sources: {
    bookings: {
      description: 'One row per stay.',
      fields: {
        id: 'text',
        guest: 'text',
        room: ['Garden 1', 'Garden 2', 'Sea view', 'Loft'],
        status: ['pending', 'confirmed'],
        checkIn: 'date',
        checkOut: 'date',
      },
    },
  },
  actions: {
    confirmBooking: 'Confirms a pending booking. Values: id.',
  },
})
```

If rows belong to people, add a field that says so, such as `mine: 'boolean'`, and set it when you pass the rows in. The model doesn't know who is asking, so "my bookings" becomes `mine: true`.

**2. Give the model the tool and the prompt:**

```ts
// server/chat.ts (TanStack AI)
import { chat, toolDefinition } from '@tanstack/ai'
import { catalog } from '../shared/catalog'

// The screens this chat has so far: the model can change one by sending only what is different.
const calls = messages
  .flatMap((m) => m.toolCalls ?? [])
  .filter((c) => c.function.name === 'render_a2ui')
  .map((c) => c.function.arguments)

const renderScreen = toolDefinition(catalog.tool).server((args) => {
  const result = catalog.check(args, { previous: calls })
  calls.push(args)
  return result
})

chat({
  adapter,
  messages,
  systemPrompts: [await catalog.prompt({ locale: 'en' })],
  tools: [renderScreen],
})
```

**3. Render each screen** with the rows your page already loads:

```vue
<template>
  <AgentScreen :catalog="catalog" :args="calls" :data="{ bookings }" @action="save" />
</template>

<script setup lang="ts">
import { AgentScreen } from 'vael-agent'
import { catalog } from '../shared/catalog'

// The arguments of every render_a2ui call in the chat up to this one, oldest first.
defineProps<{ calls: string[] }>()
const { data: bookings } = useBookings()

async function save(name: string, values: Record<string, any>) {
  if (name === 'confirmBooking') await api.confirmBooking(values.id)
}
</script>
```

`AgentScreen` parses the arguments while they stream, filters and groups your rows for each part of the screen, and reloads them after an action. A misspelled source or action name fails your typecheck.

Pass `undefined` while your rows are still loading, and `[]` when there are none: the screen shows placeholders for the first and "No results" for the second. A source can also be a function that loads its rows; if that fails, the screen says so and offers to try again.

Write dates as ISO strings, `2026-12-28` or `2026-12-28T10:00:00Z`. A field that lists its values, like `status` above, sorts and groups in the order you list them.

Importing vael-agent costs almost nothing, and your server can import the same file: the renderer (about 38 KB gzipped) downloads the first time a screen appears, and each vael-ui component when a screen first uses it.

In a Vapor app, import from `vael-agent/vapor`. With the `vapor` resolve condition, as in vael-ui's Vapor setup, `vael-agent` picks the Vapor build on its own.

### Changing a screen

When someone says "make it a line chart", the model sends one component, not the whole screen again. The page puts the change on top of the screen it already shows: rows stay loaded, and what people typed stays. Pass the chat's earlier calls to `catalog.check` and `AgentScreen`, as above, refused ones included. Without them a change is refused, and the model has to send the whole screen again.

### Your own components

```ts
components: {
  RoomCalendar: {
    description: "One room's bookings on a calendar, with drag to move a stay.",
    props: {
      room: 'text',
      view: ['week', 'month'],
      weeks: { type: 'number', min: 1, max: 8, description: 'How many weeks to show.' },
    },
    required: ['room'],
  },
},
```

Give a prop its kind, a list of values, or an object when it has more to say. A `description` works with any kind; `min` and `max` with numbers and dates. The model reads them, and `catalog.check` sends back a value outside them.

### What a screen can't do

A model can be steered by text it reads, so the page treats every screen as untrusted, whatever `catalog.check` said about it:

- A screen only reads the sources you pass, with the rows that person already has. It never holds a key or calls your API.
- Only actions you listed reach `@action`, and only after a click or a change. Your own API still has to check that the person may do it.
- The model can't write HTML, scripts, styles or element attributes, or ask for passwords and files.
- A picture or link built from your data can't go to another site. An address that is a field in your rows works as usual.

`@action` values can hold row data. If you send them back to the model, as in "I used the screen", they leave your app.

`pnpm audit` reports [an advisory for zod 3](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), which A2UI's own library still needs. It is about memory use on very large input, on your server only. `catalog.check` refuses a screen over 300 KB before zod sees it.

### Devtools

```vue
<!-- App.vue -->
<AgentDevtools />

<script setup lang="ts">
import { AgentDevtools } from 'vael-agent/devtools'
</script>
```

While you develop, a round button appears at the bottom, beside Vue DevTools, once a screen is on the page. Drag it off anything it covers, and it stays there. It opens a panel with the screen's parts and props, its data, each query with its row count and time, the actions people ran, what the check finds and the model's calls. In a production build it is an empty component. In a Vapor app, import it from `vael-agent/vapor/devtools`.

## API

|                                                                    |                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `defineCatalog({ sources, actions?, components?, instructions? })` | Describes your data, actions and own components. Returns `catalog`.                   |
| `catalog.tool`                                                     | The `render_a2ui` tool definition: name, description and JSON Schema.                 |
| `catalog.check(args, { previous? })`                               | Checks a tool call. Use it as the tool's handler; the model fixes any errors.         |
| `catalog.prompt({ locale?, today? })`                              | The system prompt: screen rules, components, your sources and actions.                |
| `<AgentScreen>`                                                    | Renders one screen. Props: `catalog`, `args`, `data`, `components?`; event: `action`. |

A field or prop kind is `'text'`, `'number'`, `'boolean'`, `'date'`, `'money'`, `'percent'`, or a list of values.

## The catalog

`pnpm gen` turns vael-ui’s `component-meta.json` into `src/generated/vael-catalog.json`, which the model reads, and a smaller copy for the page. Props become A2UI values, `v-model` props become two-way bindings, events become actions and slots become child lists. Set `VAEL_UI_META` to use another metadata file.

vael-agent adds page parts built from vael-ui: `Page`, `Panes`, `Pane`, `NavList`, `ListItem`, `EmptyState`, `Stat`, `Show`, five ready-made views (`Record` for one item in full, `Agenda` for what is coming up, `Activity` for what happened, `Compare` for two to four things side by side, `Ranking` for who or what has the most), and `Canvas` with `Bar`, `Label` and `Line` marks for timelines, Gantt charts and heatmaps.

## Development

```sh
pnpm dev                               # playground at http://localhost:5290; .env.local names the key file (OPENAI_KEY_FILE)
pnpm check                             # renders every component and opens every overlay; needs pnpm dev running
pnpm check:vapor                       # a changing screen on the Vapor build; needs pnpm dev:vapor running
pnpm try "a booking calendar" out.png  # one prompt and a screenshot; uses API credits
pnpm build                             # tsdown: dist/ for VDOM, Vapor and Vapor SSR
```

The playground uses OpenAI through TanStack AI. Both are dev dependencies.

A change to the package needs a changeset: `pnpm changeset`. Merging to `main` opens a “Version Packages” PR, and merging that publishes to npm.

## License

MIT
