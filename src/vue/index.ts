// The renderer: web_core's processor and binder, drawn with vael-ui. A Vapor app gets ../vapor,
// the same templates compiled for Vapor (package.json's "vapor" condition).
import '../render/style.css'
import { defineAsyncComponent } from 'vue'
import { useSortableGroup } from 'vael-ui'
import { useLibrary } from '../render/catalog'
import { LOCAL } from './components'
import { VAEL_UI } from './vael-ui'

// Each vael-ui component downloads the first time a screen uses it.
useLibrary(VAEL_UI, (loader) => defineAsyncComponent(loader as never), { useSortableGroup }, LOCAL)

export { default as AgentScreen } from './AgentScreen.vue'
