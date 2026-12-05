import { createApp } from 'vue'
import App from './App.vue'
import { applyEmbeddedClass } from './amagi-pi/embedded'
import './amagi-pi/webui-tokens.css'
import './amagi-pi/webui.css'

const { hash, search } = window.location
const query = new URLSearchParams(search)
document.documentElement.classList.toggle('mobile-session', query.get('layout') === 'mobile')
// Missing credentials still render the error page in the host's chosen skin.
applyEmbeddedClass(hash || '#/t=', document.documentElement, search)
document.documentElement.classList.toggle('solid-backdrop', query.get('mock') === '1' || query.get('layout') === 'mobile')
createApp(App).mount('#app')
