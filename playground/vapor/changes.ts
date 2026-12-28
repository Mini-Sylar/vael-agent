import { createVaporApp } from 'vue'
import '../style.css'
import Changes from './Changes.vue'

createVaporApp(Changes as Parameters<typeof createVaporApp>[0]).mount('#app')
