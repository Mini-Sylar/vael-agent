// AgentScreen as the package exports it: the renderer (A2UI, vael-ui, its styles) downloads the
// first time a screen renders, so importing vael-agent costs nothing up front, even on a server.
import { defineAsyncComponent } from 'vue'
import type Impl from './AgentScreen.vue'

export const AgentScreen = /* @__PURE__ */ defineAsyncComponent(() =>
  import('./index').then((m) => m.AgentScreen),
) as unknown as typeof Impl
