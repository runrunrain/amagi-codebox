import { reactive } from 'vue'
import type { Router } from 'vue-router'

export interface RecentHost { origin: string; label: string; lastUsed: number }
export const isAndroid = import.meta.env.MODE === 'android'
export const isLauncher = isAndroid && location.origin === 'https://codebox.invalid'
type Theme = 'light' | 'dark' | 'system'
interface Startup {
  theme: Theme
  night: boolean
  awake: boolean
  hosts: RecentHost[]
  device: string
  label: string
  projection?: string
  code: string
}

export const client = reactive<Omit<Startup, 'code'>>({
  theme: 'system', night: false, awake: false, hosts: [], device: '', label: '',
})

let port: MessagePort | undefined
let pendingCode = ''
export function takeCode(): string {
  const value = pendingCode
  pendingCode = ''
  return value
}

export function native(type: string, args?: Record<string, unknown>) {
  port?.postMessage(JSON.stringify({ type, ...args }))
}

const systemDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
function applyTheme() {
  const dark = isAndroid ? client.night : systemDark?.matches
  document.documentElement.dataset.theme = client.theme === 'system' ? (dark ? 'dark' : 'light') : client.theme
}
systemDark?.addEventListener('change', applyTheme)

export function setAppearance(theme: Theme, awake = client.awake) {
  client.theme = theme
  client.awake = awake
  applyTheme()
  if (isAndroid) native('settings', { theme, awake })
  else {
    try { localStorage.setItem('codebox.theme', theme) } catch { /* optional */ }
  }
}

export function initBrowserAppearance() {
  applyTheme()
  try {
    const saved = localStorage.getItem('codebox.theme')
    if (saved === 'dark' || saved === 'light') setAppearance(saved)
  } catch { /* private browsing */ }
}

/** The native side transfers one port to the packaged document, never to frames.
 * Pairing material stays in memory, outside the URL, history and saved hosts. */
export function attachAndroid(router: Router, start: () => void) {
  const onMessage = (event: MessageEvent) => {
    if (port || event.source || event.ports.length !== 1 || typeof event.data !== 'string') return
    const data = JSON.parse(event.data) as Startup
    port = event.ports[0]!
    window.removeEventListener('message', onMessage)
    client.hosts = data.hosts ?? []
    client.device = data.device
    client.label = data.label
    client.projection = data.projection
    pendingCode = data.code
    client.night = data.night
    document.documentElement.dataset.android = 'true'
    port.onmessage = event => {
      if (event.data === 'light' || event.data === 'dark') {
        client.night = event.data === 'dark'
        applyTheme()
      } else if (isLauncher) client.hosts = JSON.parse(event.data)
    }
    setAppearance(data.theme, data.awake)

    window.addEventListener('codebox-back', () => {
      const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      if (!(document.activeElement ?? document.body).dispatchEvent(key)) return
      const name = router.currentRoute.value.name
      if (name === 'workspace' || name === 'settings') void router.replace('/lobby')
      else native(isLauncher ? 'background' : 'home')
    })
    router.afterEach(route => native('workspace', { active: route.name === 'workspace' }))
    start()
  }
  window.addEventListener('message', onMessage)
}
