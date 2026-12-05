<template>
  <header v-if="!mobileLayout || reconnecting || doc.truncatedHead || ended || phase !== 'live'" class="hdr">
    <div class="hdr-l">
      <span v-if="!mobileLayout" class="hdr-title" :title="doc.title">{{ headerTitle }}</span>
      <span v-if="doc.truncatedHead" class="pill">已省略较早消息</span>
      <span v-if="reconnecting" class="pill pill-queue" role="status">连接中断，重连中…</span>
    </div>
    <div class="hdr-r">
      <span class="conn" :data-conn="connState" role="status">
        <span class="conn-dot" aria-hidden="true"></span>
        <span>{{ connText }}</span>
      </span>
    </div>
  </header>

  <!-- 页内错误态（design §7.2-3，白屏防线的另一半）：token 缺失/非法或
       /api/info 失败时给出可读错误与重试，不依赖宿主 iframe load 侦测。 -->
  <div v-if="phase === 'error'" class="plane-error" role="alert">
    <p class="plane-error-title">{{ errorTitle }}</p>
    <p class="plane-error-detail">{{ errorDetail }}</p>
    <button type="button" class="plane-btn" @click="retry">重试</button>
  </div>

  <TerminalScreen v-else-if="terminalBacked" :token="planeToken" :ended="ended" :paused="pickerOpen" @ended="ended = true" @key="composerRef?.sendKey($event)" @modes="bracketedPaste = $event" @frame="readModelSummary" />
  <Stream v-else :doc="doc" :ended="ended" :compact="mobileLayout" />

  <!-- 输入面（t8）：错误相位不渲染；.stream-scroll 为 flex:1，本组件自然落底。 -->
  <Composer ref="composerRef" :compact="mobileLayout" v-if="phase !== 'error'" :token="planeToken" :busy="doc.busy" :ended="ended"
    :harness="appType" :model-summary="modelSummary" :bracketed-paste="bracketedPaste" @picker="pickerOpen = $event" />

  <!-- aria-live=polite 仅终态播报（design §7.2：busy 起落不刷屏，
       只在回复完成/会话结束时播报一次）。 -->
  <div class="sr-only" aria-live="polite">{{ announcement }}</div>
</template>

<script setup lang="ts">
/**
 * App.vue — webui-claude 根组件（t7）。
 *
 * 接线：位置/凭证解析（?mock=1、?skin=light、#/t= token）→ 数据源选择
 * （MockDataSource / HttpDataSource）→ 回调落到 StreamDoc 与 UI 相位。
 * 输入面（Composer，t8：提交/中断/草稿/宿主桥）在非错误相位渲染，
 * token 经 planeToken 下发；mock 模式为占位值（提交仅会命中 401 行内提示）。
 */
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { browserTransport, extractPlaneToken, HttpDataSource } from './data/httpSource'
import { MockDataSource } from './data/mockSource'
import type { DataSource, SourceCallbacks } from './data/source'
import { createStreamDoc } from './state/doc'
import Stream from './views/Stream.vue'
import Composer from './views/Composer.vue'
import { nativeLevel, openCodeStatus } from './views/nativeModelMenu'

const TerminalScreen = defineAsyncComponent(() => import('./views/TerminalScreen.vue'))
const harnessNames: Record<string, string> = {
  claudecode: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', agy: 'Antigravity',
}
const appType = ref('')
const modelSummary = ref('')
const pickerOpen = ref(false)
function readModelSummary(lines: string[]) {
  if (appType.value === 'opencode') {
    const current = openCodeStatus(lines)
    if (current) modelSummary.value = [current.model, nativeLevel(current.effort)].filter(Boolean).join(' ')
    return
  }
  if (appType.value !== 'codex') return
  const footer = lines.filter(l => l.trim()).at(-1)?.match(/^\s*([\w./:-]+)\s+(default|minimal|low|medium|high|xhigh|max|ultra)\s*[·•]/i)
  if (footer) modelSummary.value = footer[1] + (footer[2] === 'default' ? '' : ' ' + nativeLevel(footer[2]))
}
const terminalBacked = computed(() => ['codex', 'opencode', 'agy'].includes(appType.value))
const mobileLayout = new URLSearchParams(window.location.search).get('layout') === 'mobile'
const composerRef = ref<InstanceType<typeof Composer> | null>(null)
const bracketedPaste = ref(false)
const doc = createStreamDoc()
const phase = ref<'connecting' | 'live' | 'error'>('connecting')
const errorKind = ref<'no-token' | 'info' | 'history'>('info')
const ended = ref(false)
const reconnecting = ref(false)
const announcement = ref('')
/** 平面 token（Composer 的 API Bearer 用）；mock 模式为占位值。 */
const planeToken = ref('')

let source: DataSource | null = null
let mockMode = false

const headerTitle = computed(() => doc.title || (harnessNames[appType.value] ?? 'CodeBox') + ' · 会话')

/** 连接指示三态（pi hdr conn 同构）：live / connecting / ended。 */
const connState = computed(() => {
  if (ended.value) return 'ended'
  return phase.value === 'live' ? 'live' : 'connecting'
})

const connText = computed(() => {
  if (ended.value) return '会话已结束'
  if (reconnecting.value) return '重连中…'
  return phase.value === 'live' ? '已连接' : '连接中…'
})

const errorTitle = computed(() => {
  switch (errorKind.value) {
    case 'no-token':
      return '缺少访问凭证'
    case 'info':
      return '无法连接会话平面服务'
    case 'history':
      return '无法加载会话历史'
  }
})

const errorDetail = computed(() => {
  switch (errorKind.value) {
    case 'no-token':
      return 'URL 未携带访问凭证（#/t=…）。请从 CodeBox 重新打开 Web 平面。'
    case 'info':
      return '会话网页服务暂时不可达，请稍后重试。'
    case 'history':
      return '暂时无法读取会话历史，请重试。'
  }
})

function buildCallbacks(): SourceCallbacks {
  return {
    onInfo: (type) => { appType.value = type },
    onHello: () => {
      phase.value = 'live'
      reconnecting.value = false
    },
    onTranscript: (ev) => {
      const model = ev.items.findLast(item => item.model)?.model
      if (model) modelSummary.value = model
      phase.value = 'live'
      if (ev.snapshot) {
        doc.applySnapshot(ev.items, { title: ev.title, truncatedHead: ev.truncatedHead })
      } else {
        doc.applyRecords(ev.items)
      }
    },
    onBusy: (value) => doc.setBusy(value),
    onEnded: () => {
      ended.value = true
    },
    onReconnect: () => {
      reconnecting.value = true
    },
    onFatal: (kind) => {
      phase.value = 'error'
      errorKind.value = kind
    },
  }
}

function startSource(): void {
  const token = extractPlaneToken(window.location.hash)
  mockMode = new URLSearchParams(window.location.search).get('mock') === '1'
  if (!mockMode && !token) {
    phase.value = 'error'
    errorKind.value = 'no-token'
    return
  }
  const callbacks = buildCallbacks()
  const transport = browserTransport()
  if (mockMode) {
    // 开发态剧本回放：无后端依赖（design §7.2 ?mock=1）。Composer 占位
    // token 只会命中真实端点的 401，行内错误提示即预期开发态表现。
    appType.value = 'claudecode'
    planeToken.value = 'mock'
    source = new MockDataSource({ transport, callbacks })
  } else {
    planeToken.value = token as string
    source = new HttpDataSource({
      transport,
      loc: window.location,
      token: token as string,
      callbacks,
    })
  }
  source.start()
}

function retry(): void {
  source?.stop()
  source = null
  ended.value = false
  reconnecting.value = false
  phase.value = 'connecting'
  startSource()
}

onMounted(() => {
  startSource()
})

onBeforeUnmount(() => {
  source?.stop()
  source = null
})

// aria-live 终态播报：busy 下落沿 → 「回复完成」；ended → 「会话已结束」。
watch(
  () => doc.busy,
  (value, old) => {
    if (old && !value) announcement.value = '回复完成'
  },
)
watch(ended, (value) => {
  if (value) announcement.value = '会话已结束'
})
</script>

<style>
html.webui-embedded.solid-backdrop { background: var(--termBg); }
html.webui-embedded-light.solid-backdrop { background: var(--window); }
.plane-error { margin: 48px auto; padding: 20px 24px; max-width: 420px; background: var(--embed-panel); border: 1px solid var(--separator); border-radius: var(--radius-card); }
.plane-error-title { font-weight: 600; }
.plane-error-detail { color: var(--secondary); }
.plane-btn { font: inherit; cursor: pointer; border: 1px solid var(--separator); border-radius: var(--radius-sm); color: var(--label); background: var(--control); }
</style>
