<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useLobbyStore } from '../stores/lobby'
import { client, isAndroid, native, setAppearance } from '../lib/android'
import { getHostSummary, toApiRequestError } from '../lib/api'
import { ERROR_CODE_AUTH_REVOKED, ERROR_CODE_AUTH_UNPAIRED, ERROR_CODE_AUTH_WINDOW_EXPIRED } from '../lib/contract'
import BrandMark from '../components/BrandMark.vue'

const router = useRouter()
const version = import.meta.env.VITE_CODEBOX_VERSION
const auth = useAuthStore()
const lobby = useLobbyStore()
const serverUrl = window.location.origin
const host = computed(() => auth.host ?? lobby.host)
const checking = ref(false)
const result = ref('')
const healthy = ref(false)
let disposed = false
const authLabel = computed(() => {
  if (checking.value) return '正在验证…'
  if (result.value && !healthy.value) return '网络异常，待验证'
  return { unknown: '待验证', unpaired: '未配对', revoked: '已撤销', expired: '已失效', paired: '已配对 (Cookie 凭据受保护)' }[auth.status]
})
const themes = [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']] as const
const guides = [
  ['providers', '模型服务商配置 (Providers)', '在电脑的服务商设置中管理预设和密钥。密钥由电脑上的系统钥匙串或本地加密服务保管。'],
  ['server', '服务端与网络配置 (Host Settings)', '在电脑「设置 → 远程控制」中调整端口、开启局域网访问，或在可信设备列表中撤销手机授权。'],
  ['dashboard', '使用量与统计大盘 (Dashboard)', '在电脑的用量统计中查看模型消耗、成本和各会话的明细。'],
] as const

function goLobby() {
  void router.push('/lobby')
}
function disconnect() {
  if (isAndroid) native('home')
  else {
    auth.clearLocal()
    void router.push('/connect')
  }
}
async function checkConnection() {
  if (checking.value) return
  checking.value = true
  const start = performance.now()
  try {
    const info = await getHostSummary()
    if (disposed) return
    auth.applyAuthorized(info)
    healthy.value = true
    result.value = '已连接 · 响应 ' + Math.round(performance.now() - start) + ' ms'
  } catch (error) {
    if (disposed) return
    const err = toApiRequestError(error)
    if (err.code === ERROR_CODE_AUTH_UNPAIRED || err.code === ERROR_CODE_AUTH_WINDOW_EXPIRED || err.code === ERROR_CODE_AUTH_REVOKED) {
      if (err.code === ERROR_CODE_AUTH_UNPAIRED && !auth.isPaired && !auth.hasDeviceProjection) auth.applyUnpaired()
      else auth.invalidateAuthorization(err.code === ERROR_CODE_AUTH_REVOKED ? 'revoked' : 'expired')
      void router.replace('/connect')
    } else {
      healthy.value = false
      result.value = '未能连接，请检查电脑的远程服务和当前网络。'
    }
  } finally { checking.value = false }
}
function recheck() {
  if (!document.hidden) void checkConnection()
}
onMounted(() => {
  if (auth.status === 'unknown') void checkConnection()
  window.addEventListener('online', recheck)
  document.addEventListener('visibilitychange', recheck)
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('online', recheck)
  document.removeEventListener('visibilitychange', recheck)
})
</script>

<template>
  <div class="settings-page" data-testid="settings-page">
    <header>
      <button class="back" aria-label="返回会话大厅" data-testid="settings-back-btn" @click="goLobby">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
      </button>
      <h1 class="header-title">设置与管理</h1>
    </header>
    <section data-testid="host-info-section">
      <div class="device">
        <BrandMark/>
        <div><b>{{ client.label || 'Amagi CodeBox' }}</b><p>{{ serverUrl }}</p></div>
      </div>
      <dl>
        <div><dt>配对设备</dt><dd>{{ auth.device?.name || client.device || '当前设备' }}</dd></div>
        <div v-if="auth.device"><dt>配对日期</dt><dd>{{ new Date(auth.device.pairedAt).toLocaleDateString('zh-CN') }}</dd></div>
        <div><dt>授权状态</dt><dd :class="{ success: auth.isPaired && !checking && (!result || healthy) }">{{ authLabel }}</dd></div>
        <div><dt>电脑端版本</dt><dd>{{ host?.serverVersion || '未知' }} · API {{ host?.apiVersion || 'v1' }}</dd></div>
        <div><dt>客户端版本</dt><dd>v{{ version }}</dd></div>
      </dl>
      <button v-if="isAndroid" class="test" @click="native('checkUpdate')">检查客户端更新</button>
      <button class="test" :disabled="checking" @click="checkConnection">
        {{ checking ? '正在检查…' : '测试连接' }}
      </button>
      <p v-if="result && !checking" role="status" class="feedback" :class="{ success: healthy }">{{ result }}</p>
    </section>
    <h2>显示</h2>
    <section class="preferences">
      <div class="themes" role="group" aria-label="应用主题">
        <button v-for="[id, title] in themes" :key="id" :aria-pressed="client.theme === id"
          @click="setAppearance(id)">{{ title }}</button>
      </div>
      <button v-if="isAndroid" class="awake" role="switch" :aria-checked="client.awake"
        @click="setAppearance(client.theme, !client.awake)">
        查看会话时保持亮屏 <span aria-hidden="true"/>
      </button>
    </section>
    <section class="guides" data-testid="desktop-mgmt-section">
      <details>
        <summary>在电脑上管理的功能</summary>
        <article v-for="[id, title, desc] in guides" :key="id" :data-testid="'desktop-' + id + '-guide'">
          <h3>{{ title }} <span lang="en">Desktop Only</span></h3>
          <p>{{ desc }}</p>
        </article>
      </details>
    </section>
    <div class="actions" data-testid="settings-actions">
      <button class="primary" data-testid="go-lobby-btn" @click="goLobby">返回会话大厅</button>
      <button data-testid="disconnect-btn" @click="disconnect">{{ isAndroid ? '切换电脑' : '返回配对页' }}</button>
      <p>{{ isAndroid ? '切换电脑会保留配对。要清除本机授权，请在首页选择「忘记电脑」。' : '返回配对页会清除本地设备信息。要取消授权，请在电脑上撤销此设备。' }}</p>
    </div>
  </div>
</template>

<style scoped>
.settings-page { max-width: 600px; margin: 0 auto; padding: 4px 18px 28px; line-height: 1.5; overflow-wrap: anywhere; }
header,.device,dl div,.awake { display: flex; align-items: center; gap: 12px; }
header { min-height: 62px; margin-bottom: 8px; }
h1 { font-size: 19px; }
h2 { margin: 22px 0 8px 4px; font-size: 15px; }
h3 { font-size: 14px; }
section { background: var(--paper); border: 1px solid var(--VT-border); box-shadow: var(--shadow); border-radius: 18px; padding: 0 16px; font-size: 14px; }
.device { padding: 16px 0; }
.device svg { flex-shrink: 0; }
.device b { font-size: 17px; }
p,dt { font-size: 13px; color: var(--VT-text-secondary); }
dl div { min-height: 42px; justify-content: space-between; border-top: 1px solid var(--VT-border); padding: 8px 0; }
dt { flex-shrink: 0; }
dd { text-align: end; font-size: 13px; font-weight: 500; }
button,summary { min-height: 44px; font-size: 15px; cursor: pointer; color: inherit; font-weight: 550; background: none; border: 0; }
.back { display: grid; place-items: center; width: 44px; margin-left: -10px; margin-right: -6px; }
.test { width: 100%; border-top: 1px solid var(--VT-border); color: var(--VT-accent-strong); min-height: 50px; }
.feedback { text-align: center; padding-bottom: 12px; color: var(--VT-danger); }
.success { color: var(--VT-success); }
.preferences { padding: 12px; }
.themes { display: grid; grid-template-columns: repeat(3, 1fr); border-radius: 12px; padding: 4px; background: var(--VT-surface); }
.themes button { font-size: 14px; color: var(--VT-text-secondary); border-radius: 10px; }
.themes [aria-pressed=true] { color: var(--VT-on-accent); background: var(--VT-accent-strong); }
.awake { width: 100%; justify-content: space-between; padding: 0 4px; margin-top: 8px; font-size: 14px; }
.awake span { display: block; padding: 3px; border-radius: 25px; background: var(--VT-border-strong); width: 44px; }
.awake span::before { content: ''; display: block; background: white; border-radius: 50%; width: 20px; height: 20px; }
.awake[aria-checked=true] span { background: var(--VT-accent-strong); }
.awake[aria-checked=true] span::before { margin-left: auto; background: var(--VT-on-accent); }
.guides { margin-top: 14px; }
summary { line-height: 52px; font-size: 14px; }
article { padding: 14px 0; border-top: 1px solid var(--VT-border); }
article span { font-size: 11px; color: var(--VT-text-secondary); }
article p { margin-top: 6px; }
.actions { display: grid; gap: 10px; margin-top: 22px; text-align: center; }
.actions button { border-radius: 14px; background: var(--VT-surface); min-height: 50px; }
.actions .primary { background: var(--VT-accent-strong); color: var(--VT-on-accent); }
</style>
