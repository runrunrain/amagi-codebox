import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './styles/tokens.css'
import './style.css'
import './styles/appearance.css'
import App from './App.vue'
import router from './router'
import { attachAndroid, initBrowserAppearance, isAndroid, native } from './lib/android'

const app = createApp(App)
app.use(createPinia())
function start() {
  app.use(router)
  void router.isReady().then(() => {
    app.mount('#app')
    if (isAndroid) native('ready')
  })
}
if (isAndroid) attachAndroid(router, start)
else {
  initBrowserAppearance()
  start()
}
