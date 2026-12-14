<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BrandMark from '../components/BrandMark.vue'
import QrScannerPanel from '../components/connect/QrScannerPanel.vue'
import LinkIllustration from '../components/connect/LinkIllustration.vue'
import { client, isLauncher, native, takeCode, type RecentHost } from '../lib/android'
import { normalizeCode, pairingTarget } from '../lib/pairingTarget'
import { useAuthStore } from '../stores/auth'
import { ApiRequestError, getHostSummary, completePairing, toApiRequestError } from '../lib/api'
import {
  ERROR_CODE_AUTH_REVOKED, ERROR_CODE_AUTH_UNPAIRED, ERROR_CODE_AUTH_WINDOW_EXPIRED,
  ERROR_CODE_RATE_LIMITED, ERROR_CODE_NET_UNREACHABLE,
} from '../lib/contract'

type Screen = 'home' | 'help' | 'manual' | 'scan' | 'checking' | 'offline' | 'authorize' | 'forget'
const page = ref<Screen>(isLauncher ? 'home' : 'checking')
const auth = useAuthStore()
const router = useRouter()
const locationHost = location.host
const address = ref('')
const label = ref('')
const device = ref(client.device)
const code = ref(takeCode())
const reveal = ref(false)
const fileInput = ref<HTMLInputElement>()
const error = ref('')
const busy = ref(false)
const forgotten = ref<RecentHost>()
const expiry = ref<number | null>(null)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval>
let disposed = false
const remaining = computed(() => expiry.value ? Math.max(0, Math.ceil((expiry.value - now.value) / 1000)) : 0)
const hasHosts = computed(() => client.hosts.length > 0)
const plain = computed(() => isLauncher ? !/^https:\/\//i.test(address.value) : location.protocol === 'http:')
const isHome = computed(() => page.value === 'home')

function navigate(next: Screen) {
  error.value = ''
  reveal.value = false
  page.value = next
  if (next === 'home') {
    address.value = label.value = code.value = ''
    expiry.value = null
    forgotten.value = undefined
  }
  document.querySelector('.content')?.scrollTo(0, 0)
}
function back() {
  if (!isLauncher) native('home')
  else navigate('home')
}
function onKey(key: KeyboardEvent) {
  if (key.key !== 'Escape' || isHome.value) return
  key.preventDefault()
  back()
}

function parseLink(text: string, scanned: boolean) {
  navigate('manual')
  try {
    const target = pairingTarget(text, scanned)
    address.value = target.origin
    code.value = target.code
    now.value = Date.now()
    expiry.value = target.expiresAt
  } catch (e) {
    code.value = ''
    error.value = (e as Error).message
  }
}
function onPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text').trim()
  if (text && (text.startsWith('{') || text.includes('#/connect?'))) {
    event.preventDefault()
    parseLink(text, false)
  }
}
async function readImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode')
    const reader = new Html5Qrcode('codebox-qr-image', {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      useBarCodeDetectorIfSupported: false, verbose: false,
    })
    const text = await reader.scanFile(file, false)
    if (!disposed && isHome.value) parseLink(text, true)
  } catch {
    error.value = '未识别出二维码，请选择清晰的配对截图。'
  } finally { busy.value = false }
}
function connect(saved?: RecentHost) {
  error.value = ''
  try {
    const target = pairingTarget(saved?.origin ?? address.value)
    if (target.code) { parseLink(address.value, false); return }
    const paired = client.hosts.find(h => new URL(h.origin).hostname === new URL(target.origin).hostname)
    if (paired && paired.origin !== target.origin) {
      error.value = '此电脑已保存为 ' + paired.origin + '。更改端口或协议前，请先在首页忘记原连接。'
      return
    }
    if (expiry.value && Date.now() >= expiry.value) throw new Error('配对码已过期，请在电脑上重新生成。')
    const name = saved ? client.device : device.value.trim()
    if (!name) throw new Error('请填写手机名称，方便在电脑上识别此设备。')
    native('connect', {
      origin: target.origin, label: saved?.label ?? (label.value.trim() || paired?.label || ''),
      code: saved ? '' : normalizeCode(code.value), device: name,
    })
    code.value = ''
  } catch (e) { error.value = (e as Error).message }
}
function authorized() {
  code.value = ''
  native('connected', { device: auth.device?.name || device.value.trim(), projection: auth.device })
  void router.replace('/lobby')
}

async function check() {
  if (busy.value) return
  navigate('checking')
  busy.value = true
  let pair = false
  try {
    const host = await getHostSummary()
    if (disposed) return
    if (host?.apiVersion !== 'v1' || !Array.isArray(host.cliAvailability)) {
      navigate('offline')
      error.value = '此地址未提供兼容的 CodeBox 远程服务。'
      return
    }
    auth.applyAuthorized(host)
    authorized()
  } catch (e) {
    if (disposed) return
    const err = toApiRequestError(e)
    if (err.code === ERROR_CODE_AUTH_REVOKED || err.code === ERROR_CODE_AUTH_WINDOW_EXPIRED
      || (err.code === ERROR_CODE_AUTH_UNPAIRED && err.layer === 'auth' && err.status === 401 && err.requestId)) {
      const lost = err.code === ERROR_CODE_AUTH_REVOKED || auth.status === 'revoked' ? 'revoked' :
        (auth.hasDeviceProjection || auth.status === 'expired') ? 'expired' : null
      if (lost) auth.invalidateAuthorization(lost)
      else auth.applyUnpaired()
      navigate('authorize')
      if (lost) error.value = lost === 'revoked' ? '电脑已撤销此手机的授权，请重新配对。' : '此设备的授权已失效，请重新配对。'
      pair = Boolean(code.value)
    } else {
      navigate('offline')
      error.value = err.code === ERROR_CODE_NET_UNREACHABLE
        ? '请检查手机和电脑是否在同一网络，并确认电脑已开启远程控制且允许局域网访问。'
        : '服务未就绪或版本不兼容，请检查电脑端的远程服务和端口。'
    }
  } finally { busy.value = false }
  if (pair) await pairDevice()
}
async function pairDevice() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const value = normalizeCode(code.value)
    if (!value || !device.value.trim()) throw new Error('请填写配对码和手机名称。')
    const result = await completePairing(value, device.value.trim())
    if (disposed) return
    if (!result?.device?.id || result.host?.apiVersion !== 'v1') throw new Error('电脑没有返回有效的配对信息。')
    auth.applyPairing(result)
    authorized()
  } catch (e) {
    const err = toApiRequestError(e)
    if (!(e instanceof ApiRequestError)) error.value = err.message
    else if (err.code === ERROR_CODE_AUTH_WINDOW_EXPIRED || err.code === ERROR_CODE_RATE_LIMITED) {
      code.value = ''
      error.value = '配对窗口已关闭或锁定，请在电脑上重新生成配对码。'
    } else if (err.code === ERROR_CODE_NET_UNREACHABLE) {
      navigate('offline')
      code.value = ''
      error.value = '未收到配对结果。重新连接可检查授权是否生效。'
    } else error.value = '未能配对，请核对电脑上显示的最新配对码和手机名称。'
  } finally { busy.value = false }
}
function forget() {
  if (forgotten.value) native('forget', { origin: forgotten.value.origin })
  navigate('home')
}
function lastUsed(time: number) {
  return new Date(time).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
onMounted(() => {
  document.addEventListener('keydown', onKey)
  timer = setInterval(() => {
    if (expiry.value) {
      now.value = Date.now()
      if (!remaining.value) {
        code.value = ''
        error.value = '配对码已过期，请在电脑上重新生成。'
        expiry.value = null
      }
    }
  }, 1000)
  if (!isLauncher) void check()
})
onUnmounted(() => {
  disposed = true
  clearInterval(timer)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="start">
    <header>
      <template v-if="isHome">
        <BrandMark/><strong>Amagi CodeBox</strong>
        <button class="text" type="button" @click="native('checkUpdate')">检查更新</button>
        <button class="icon" type="button" aria-label="连接帮助" @click="navigate('help')">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 1.7M12 17v.1"/></svg>
        </button>
      </template>
      <template v-else>
        <button type="button" class="icon back" aria-label="返回" @click="back">
          <svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
        </button>
        <strong>{{ isLauncher ? '连接电脑' : client.label || locationHost }}</strong>
      </template>
    </header>

    <template v-if="isHome">
      <section v-if="hasHosts" class="recent">
        <h1>我的电脑</h1>
        <p>选择一台电脑，继续上次的会话。</p>
        <article v-for="host in client.hosts" :key="host.origin">
          <button class="saved" type="button" @click="connect(host)">
            <span class="symbol"><svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8m-4 0v-4m-5-9 2 2-2 2m5 0h4"/></svg></span>
            <span class="summary">
              <b>{{ host.label || host.origin.split('//')[1] }}</b>
              <small v-if="host.label">{{ host.origin }}</small>
              <small>上次连接 {{ lastUsed(host.lastUsed) }}</small>
            </span>
          </button>
          <button type="button" class="icon" :aria-label="'忘记 ' + host.origin" @click="forgotten = host; navigate('forget')">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>
          </button>
        </article>
      </section>
      <div v-else class="welcome">
        <LinkIllustration/>
        <h1>连接你的电脑</h1>
        <p>在手机上查看运行进度、发送指令，<br/>随时接续电脑上的编程会话。</p>
      </div>
      <section class="actions">
        <button type="button" class="action primary" @click="navigate('scan')">
          <svg viewBox="0 0 24 24"><path d="M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3M8 21H5q-2 0-2-2v-3M3 12h18M8 8h2m4 8h2"/></svg>
          扫码连接
        </button>
        <button type="button" class="action" @click="navigate('manual')">
          <svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8"/></svg>
          手动输入
        </button>
        <div class="options">
          <button class="text" type="button" :disabled="busy" @click="fileInput?.click()">{{ busy ? '识别中…' : '从相册识别' }}</button>
          <button class="text" type="button" @click="navigate('help')">如何配对？</button>
        </div>
        <input ref="fileInput" class="sr-only" type="file" accept="image/*" aria-label="选择二维码图片" tabindex="-1" @change="readImage"/>
        <div id="codebox-qr-image" aria-hidden="true"></div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </section>
      <footer>
        <svg viewBox="0 0 24 24"><path d="M12 2 4 5v6q0 6 8 11 8-5 8-11V5zM9 12l2 2 4-4"/></svg>
        请在可信网络下连接自己的电脑
      </footer>
    </template>

    <section v-else-if="page === 'help'" class="panel">
      <h1>从电脑开始配对</h1>
      <ol>
        <li><b>连接同一网络</b><p>手机和电脑需能互相访问。使用家庭网络或其他可信网络。</p></li>
        <li><b>开启远程控制</b><p>在电脑上打开 Amagi CodeBox 的「设置 → 远程控制」，启动远程服务并允许局域网访问。</p></li>
        <li><b>创建配对窗口</b><p>在电脑的配对卡片中生成二维码。用手机扫码，或手动输入电脑地址与一次性配对码。</p></li>
      </ol>
      <p class="note">HTTP 连接使用明文传输。手机丢失或不再使用时，请在电脑的「可信设备」中撤销授权。</p>
      <button class="action primary" @click="navigate('scan')">扫码连接</button>
      <button class="action" @click="navigate('manual')">手动输入</button>
    </section>

    <section v-else-if="page === 'scan'" class="panel">
      <h1>扫描配对二维码</h1>
      <p>将电脑「设置 → 远程控制」中的二维码对准取景框。</p>
      <QrScannerPanel @decoded="text => parseLink(text, true)" @cancel="back"/>
      <button class="action" @click="navigate('manual')">改用手动输入</button>
    </section>

    <section v-else-if="page === 'checking'" class="center" role="status">
      <div class="spin"></div><h1>正在连接电脑</h1><p>{{ locationHost }}</p>
      <button class="text" @click="back">取消连接</button>
    </section>
    <section v-else-if="page === 'offline'" class="center">
      <span class="symbol"><svg viewBox="0 0 24 24"><path d="m3 3 18 18M3 9l3-2m3-1q6-2 12 3M6 13l4-2m4 0 4 2M9 17q3-2 6 0m-3 3v.1"/></svg></span>
      <h1>无法连接电脑</h1><p>{{ locationHost }}</p>
      <p role="alert">{{ error }}</p>
      <button class="action primary" @click="check">重新连接</button>
      <button class="action" @click="back">选择其他电脑</button>
    </section>
    <section v-else-if="page === 'forget'" class="panel">
      <h1>忘记这台电脑？</h1>
      <b>{{ forgotten?.origin }}</b>
      <p>将从手机上删除连接记录和此电脑的授权凭据。下次连接需要重新配对。若要撤销设备授权，请在电脑的可信设备列表中操作。</p>
      <button type="button" class="action danger" @click="forget">忘记电脑</button>
      <button type="button" class="action" @click="back">取消</button>
    </section>
    <form v-else class="panel" autocomplete="off" @submit.prevent="isLauncher ? connect() : pairDevice()">
      <h1>{{ !isLauncher ? '配对手机' : expiry ? '确认连接' : '手动连接' }}</h1>
      <p v-if="isLauncher">使用电脑「设置 → 远程控制」中的连接信息。</p>
      <p v-else>{{ locationHost }} · 请使用电脑上新生成的配对码。</p>
      <label v-if="isLauncher">电脑地址
        <input v-model.trim="address" required type="text" inputmode="url" :spellcheck="false" autocapitalize="off" placeholder="192.168.1.8:8680" @paste="onPaste" @input="code = ''; expiry = null"/>
      </label>
      <label>一次性配对码 <small v-if="remaining">{{ remaining }} 秒后过期</small>
        <span class="secret">
          <input v-model="code" :required="!isLauncher" :type="reveal ? 'text' : 'password'" autocomplete="off" autocapitalize="characters" :spellcheck="false" placeholder="粘贴或输入 26 位配对码" @input="expiry = null" @paste="isLauncher && onPaste($event)"/>
          <button type="button" class="icon" :aria-label="reveal ? '隐藏配对码' : '显示配对码'" @click="reveal = !reveal">
            <svg viewBox="0 0 24 24"><path d="M2 12q10-15 20 0-10 15-20 0Z"/><circle cx="12" cy="12" r="3"/><path v-if="reveal" d="M3 3l18 18"/></svg>
          </button>
        </span>
      </label>
      <label>手机名称
        <input v-model="device" required maxlength="64" placeholder="显示在电脑的可信设备列表中"/>
      </label>
      <label v-if="isLauncher">电脑备注 <small>选填</small>
        <input v-model="label" maxlength="40" placeholder="例如，书房电脑"/>
      </label>
      <p v-if="plain" class="note">HTTP 明文传输。请核对电脑地址，仅在可信网络下继续。</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="action primary" :disabled="busy">{{ busy ? '正在配对…' : isLauncher ? '连接电脑' : '完成配对' }}</button>
      <button v-if="!isLauncher" type="button" class="text" @click="back">返回选择电脑</button>
    </form>
  </div>
</template>

<style scoped>
.start { width: min(100%, 500px); margin: auto; min-height: 100%; display: flex; flex-direction: column; padding: 12px 24px 22px; line-height: 1.5; overflow-wrap: anywhere; }
header, button, footer, article, .symbol { display: flex; align-items: center; }
header { gap: 10px; min-height: 52px; }
header strong { font-size: 18px; letter-spacing: -.45px; flex: 1; }
button { color: inherit; font-size: 15px; font-weight: 550; padding: 0; border: none; background: none; cursor: pointer; min-height: 44px; justify-content: center; gap: 9px; }
button:disabled { opacity: .6; }
button svg, footer svg, .symbol svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.icon { width: 44px; color: var(--VT-text-secondary); flex-shrink: 0; }
header .icon { margin-right: -9px; }
header .back { margin-left: -10px; margin-right: -6px; color: var(--VT-text); }
.welcome { margin: auto 0; text-align: center; padding: 20px 0 clamp(24px,5dvh,56px); }
.welcome h1 { margin: clamp(16px,3dvh,34px) 0 9px; font-size: 29px; }
h1 { font-size: 26px; letter-spacing: -.7px; line-height: 1.3; }
p { font-size: 15px; color: var(--VT-text-secondary); line-height: 1.65; }
.actions,.panel,.center,.recent { display: flex; flex-direction: column; gap: 12px; }
.actions { padding-bottom: 20px; }
.action { width: 100%; border-radius: 16px; min-height: 54px; font-size: 16px; border: 1px solid var(--VT-border); background: var(--paper); box-shadow: var(--shadow); }
.primary { background: var(--VT-accent-strong); color: var(--VT-on-accent); border-color: transparent; }
.danger { color: var(--VT-danger); border-color: currentColor; }
.text { color: var(--VT-accent-strong); font-size: 14px; align-self: center; padding: 0 8px; gap: 6px; }
.options { display: flex; justify-content: center; gap: 18px; }
#codebox-qr-image { position: fixed; top: 0; left: -1000px; width: 720px; visibility: hidden; }
input[type=file] { display: none; }
footer { margin-top: auto; gap: 6px; justify-content: center; color: var(--VT-text-secondary); font-size: 12px; }
footer svg { width: 16px; height: 16px; }
.panel,.recent { padding-top: clamp(16px,4dvh,42px); gap: 16px; }
.panel h1,.recent h1 { margin-bottom: -8px; }
.panel label { font-size: 14px; font-weight: 600; }
input { border: 1px solid var(--VT-border-strong); background: var(--paper); border-radius: 13px; height: 50px; display: block; color: var(--VT-text); padding: 0 14px; width: 100%; font-size: 16px; margin-top: 7px; }
input::placeholder { color: var(--VT-text-secondary); font-size: 14px; }
.secret { position: relative; display: block; }
.secret .icon { position: absolute; top: 3px; right: 4px; }
.secret input { padding-right: 48px; font-family: monospace; }
.note,.error { background: var(--VT-surface); padding: 12px 14px; border-radius: 12px; font-size: 13px; }
.error { color: var(--VT-danger); }
small { font-size: 12px; color: var(--VT-text-secondary); font-weight: 400; }
.center { margin: auto 0; align-items: center; text-align: center; }
.center p { margin-bottom: 10px; }
.spin { height: 42px; width: 42px; margin-bottom: 8px; border: 4px solid var(--peach); border-top-color: var(--VT-accent); border-radius: 50%; animation: turn 1s linear infinite; }
@keyframes turn { to { transform: rotate(1turn); } }
ol { list-style: none; counter-reset: step; }
li { counter-increment: step; padding: 8px 0 10px 44px; position: relative; }
li::before { position: absolute; left: 0; content: counter(step); background: var(--peach); color: var(--VT-text); border-radius: 50%; width: 32px; line-height: 32px; text-align: center; font-weight: 600; }
li p { margin-top: 6px; font-size: 14px; }
.recent { margin-bottom: 32px; }
article { border-radius: 18px; background: var(--paper); border: 1px solid var(--VT-border); box-shadow: var(--shadow); padding-right: 6px; }
.saved { text-align: left; flex: 1; min-width: 0; padding: 18px 4px 18px 14px; justify-content: flex-start; gap: 13px; }
.symbol { width: 44px; height: 44px; flex-shrink: 0; border-radius: 14px; background: var(--peach); color: var(--VT-accent-strong); justify-content: center; }
.summary { display: grid; gap: 4px; min-width: 0; }
.summary b { font-size: 16px; }
@media (max-height: 650px) {
  .welcome { padding: 10px 0 24px; }
  .welcome h1 { font-size: 24px; margin-top: 12px; }
  .link-illustration { max-height: 22dvh; }
  .actions { padding-bottom: 12px; }
}
@media (orientation: landscape) and (max-height: 540px) { .link-illustration { display: none; } }
</style>
