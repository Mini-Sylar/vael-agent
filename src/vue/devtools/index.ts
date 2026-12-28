// vael-agent/devtools: what each screen on the page is made of. A production build keeps only an
// empty component: bundlers drop the other branch, panel and all.
import { defineAsyncComponent } from 'vue'
import { listen } from '../../render/devtools-store'
import Off from './Off.vue'

const production = process.env.NODE_ENV === 'production'
// Before any screen opens; the panel itself downloads after.
if (!production) listen()

export const AgentDevtools = /* @__PURE__ */ production
  ? Off
  : defineAsyncComponent(() => import('./AgentDevtools.vue'))
