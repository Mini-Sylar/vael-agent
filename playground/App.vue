<script setup lang="ts">
// The demo page: TanStack AI's useChat, the render tool run on the page, and the screen drawn as it streams.
import { computed, ref, watch, watchEffect } from 'vue'
import { useChat, fetchServerSentEvents, parsePartialJSON } from '@tanstack/ai-vue'
import { Button, Card, Chip, Textarea, Toaster, toast } from 'vael-ui'
import type { RenderInput } from '../src/ids'
import { readCall } from '../src/changes'
import '../src/vue'
import A2uiNode from '../src/vue/A2uiNode.vue'
import { createScreen, type ScreenAction } from '../src/render/session'
import { SCREEN_COMPONENTS } from './screen-components'
import SpaceSummary from './components/SpaceSummary.vue'

// Actions go to the app first; only the ones it doesn't handle reach the model.
// The app confirms what left the view, with Undo; the agent never writes toasts, only the app knows the save worked.
const runAction = async (a: ScreenAction) => {
  const res = await fetch('/api/action', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(a),
  })
  const result = await res.json()
  if (!result.handled) return false
  void screen.refresh()
  if (result.done)
    toast(result.done, {
      id: 'action',
      action: result.undo && { label: 'Undo', onClick: () => void runAction(result.undo) },
    })
  return true
}
const screen = createScreen(
  async (a) => {
    if (await runAction(a)) return
    void sendMessage(`(The person used the screen: ${a.name} ${JSON.stringify(a.context)})`)
  },
  { own: SCREEN_COMPONENTS, components: { SpaceSummary } },
)

const { messages, sendMessage, isLoading, stop, error } = useChat({
  connection: fetchServerSentEvents('/api/chat'),
  threadId: `screens-${Date.now()}`,
})

// Draw the newest render call while its arguments stream in.
const calls = computed(
  () =>
    messages.value.flatMap((m) =>
      m.parts.filter((p: any) => p.type === 'tool-call' && p.name === 'render_a2ui'),
    ) as any[],
)
const t0 = ref(0)
const timing = ref<{ first?: number; done?: number }>({})
watch(
  () => {
    const c = calls.value.at(-1)
    return c ? `${c.id}:${c.arguments?.length ?? 0}:${c.state}` : ''
  },
  () => {
    const c = calls.value.at(-1)
    if (!c?.arguments) return
    const partial = parsePartialJSON(c.arguments) as Partial<RenderInput> | undefined
    const before = calls.value.slice(0, -1).map((p) => readCall(p.arguments))
    if (partial) screen.apply(partial, c.state !== 'input-streaming', before)
    ;(window as any).__lastCall = partial
    if (screen.surface.value && !timing.value.first)
      timing.value.first = Math.round(performance.now() - t0.value)
    if (c.state !== 'input-streaming' && !timing.value.done)
      timing.value.done = Math.round(performance.now() - t0.value)
  },
)

// Every component type the finished calls used; `pnpm coverage` reads it.
const used = computed(
  () =>
    new Set(
      calls.value
        .filter((c) => c.state !== 'input-streaming' && c.arguments)
        .flatMap((c) =>
          ((parsePartialJSON(c.arguments) as Partial<RenderInput>)?.components ?? []).map(
            (n) => n.component as string,
          ),
        ),
    ),
)
watchEffect(() => ((window as any).__used = [...used.value]))
// Scripts apply hand-written calls through this, without the model.
;(window as any).__screen = screen

const draft = ref('')
const EXAMPLES = [
  'Upcoming bookings as a table with a filter by host and status',
  'Sales overview: revenue, orders and average order, then revenue by region',
  'Critical support tickets that are still open, newest first',
  'A form to add a booking',
]
function send(text = draft.value) {
  if (!text.trim() || isLoading.value) return
  t0.value = performance.now()
  timing.value = {}
  void sendMessage(text.trim())
  draft.value = ''
}
const texts = computed(() =>
  messages.value
    .map((m) => ({
      id: m.id,
      role: m.role,
      text: m.parts
        .filter((p: any) => p.type === 'text')
        .map((p: any) => p.content)
        .join(''),
      calls: m.parts.filter((p: any) => p.type === 'tool-call').length,
    }))
    .filter((m) => m.text || m.calls),
)
</script>

<template>
  <div class="page">
    <aside class="chat">
      <h1>vael-agent <span>A2UI prototype</span></h1>
      <div class="log">
        <p v-if="!texts.length" class="muted">
          Ask for a screen. The agent sees the components and the shape of the data, never the rows.
        </p>
        <div v-for="m in texts" :key="m.id" :class="['msg', m.role]">
          <template v-if="m.text">{{ m.text }}</template>
          <span v-else class="muted">Built a screen</span>
        </div>
        <p v-if="error" class="err">{{ error.message }}</p>
      </div>
      <div class="examples">
        <Chip v-for="e in EXAMPLES" :key="e" size="sm" @click="send(e)">{{ e }}</Chip>
      </div>
      <form class="composer" @submit.prevent="send()">
        <Textarea
          v-model="draft"
          placeholder="Show me…"
          :rows="2"
          @keydown.enter.exact.prevent="send()"
        />
        <Button v-if="isLoading" variant="outline" @click="stop()">Stop</Button>
        <Button v-else type="submit" variant="primary" :disabled="!draft.trim()">Send</Button>
      </form>
    </aside>
    <main class="canvas">
      <div class="meta">
        <span v-if="timing.first">first paint {{ timing.first }} ms</span>
        <span v-if="timing.done">· whole screen {{ timing.done }} ms</span>
        <span v-if="screen.loading.value">· loading data…</span>
      </div>
      <Card v-if="screen.surface.value" class="surface">
        <A2uiNode :key="screen.surface.value.id" :surface="screen.surface.value" id="root" />
      </Card>
      <p v-else class="muted empty">The screen shows here.</p>
    </main>
    <Toaster />
  </div>
</template>
