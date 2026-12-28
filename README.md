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

**2. Give the model the tool and the prompt:**

```ts
// server/chat.ts (TanStack AI)
import { chat, toolDefinition } from '@tanstack/ai'
import { catalog } from '../shared/catalog'

const renderScreen = toolDefinition(catalog.tool).server(catalog.check)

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
  <AgentScreen :catalog="catalog" :args="call.arguments" :data="{ bookings }" @action="save" />
</template>

<script setup lang="ts">
import { AgentScreen } from 'vael-agent'
import { catalog } from '../shared/catalog'

defineProps<{ call: { arguments: string } }>()
const { data: bookings } = useBookings()

async function save(name: string, values: Record<string, any>) {
  if (name === 'confirmBooking') await api.confirmBooking(values.id)
}
</script>
```

`AgentScreen` parses the arguments while they stream, filters and groups your rows for each part of the screen, and reloads them after an action. A misspelled source or action name fails your typecheck.

Importing vael-agent costs almost nothing, and your server can import the same file: the renderer (about 33 KB gzipped) downloads the first time a screen appears, and each vael-ui component when a screen first uses it.

In a Vapor app, import from `vael-agent/vapor`. With the `vapor` resolve condition, as in vael-ui's Vapor setup, `vael-agent` picks the Vapor build on its own.

## API

|                                                                    |                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `defineCatalog({ sources, actions?, components?, instructions? })` | Describes your data, actions and own components. Returns `catalog`.                   |
| `catalog.tool`                                                     | The `render_a2ui` tool definition: name, description and JSON Schema.                 |
| `catalog.check(args)`                                              | Checks a tool call. Use it as the tool's handler; the model fixes any errors.         |
| `catalog.prompt({ locale?, today? })`                              | The system prompt: screen rules, components, your sources and actions.                |
| `<AgentScreen>`                                                    | Renders one screen. Props: `catalog`, `args`, `data`, `components?`; event: `action`. |

A field or prop kind is `'text'`, `'number'`, `'boolean'`, `'date'`, `'money'`, `'percent'`, or a list of values.

## The catalog

`pnpm gen` turns vael-ui’s `component-meta.json` into `src/generated/vael-catalog.json`, which the model reads, and a smaller copy for the page. Props become A2UI values, `v-model` props become two-way bindings, events become actions and slots become child lists. Set `VAEL_UI_META` to use another metadata file.

vael-agent adds page parts built from vael-ui: `Page`, `Panes`, `Pane`, `NavList`, `ListItem`, `EmptyState`, `Stat`, `Show`, four ready-made views (`Record` for one item in full, `Agenda` for what is coming up, `Activity` for what happened, `Compare` for two to four things side by side), and `Canvas` with `Bar`, `Label` and `Line` marks for timelines, Gantt charts and heatmaps.

## Development

```sh
pnpm dev                               # playground at http://localhost:5290; .env.local names the key file (OPENAI_KEY_FILE)
pnpm check                             # renders every component and opens every overlay; needs pnpm dev running
pnpm try "a booking calendar" out.png  # one prompt and a screenshot; uses API credits
pnpm build                             # tsdown: dist/ for VDOM, Vapor and Vapor SSR
```

The playground uses OpenAI through TanStack AI. Both are dev dependencies.

## License

MIT
