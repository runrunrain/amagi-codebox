<template>
  <section class="input-dock" :class="compact ? 'mobile-dock' : 'desktop-dock'" aria-label="会话输入">
    <form class="input-card" @submit.prevent="composer.submit()">
      <div class="input-row">
        <textarea ref="textareaRef" rows="1" :value="composer.text"
          :disabled="composer.mode === 'ended'" :placeholder="placeholder" aria-label="会话输入框"
          :aria-describedby="describedBy" :aria-invalid="!compact && composer.overLimit ? true : undefined"
          @input="onInput" @keydown.enter="onEnter" @keydown.escape="onEscape"></textarea>
      </div>
      <div v-if="inputError" id="composer-error" class="input-error" role="alert">
        {{ inputError }}
      </div>
      <div class="input-foot">
        <div v-if="showShortcuts" id="composer-shortcuts" class="input-shortcuts">
          <span><kbd>Enter</kbd> {{ composer.mode === 'busy' ? '排队发送' : '发送' }}</span>
          <span><kbd>Shift+Enter</kbd> 换行</span>
          <span v-if="composer.mode === 'busy'"><kbd>Esc</kbd> 停止</span>
        </div>
        <NativeModelPicker v-if="harness" :compact="compact" :harness="harness" :token="token" :ended="ended" :busy="busy"
          :summary="modelSummary" :send-key="composer.sendKey" @visibility="emit('picker', $event)" />
        <span v-if="!compact" ref="dictationSlot" class="dictation-slot" hidden aria-hidden="true"></span>
        <button id="input-send" :type="stopTurn ? 'button' : 'submit'" :class="{ 'stop-turn': stopTurn }"
          :aria-label="stopTurn ? '停止本轮生成' : undefined" :title="stopTurn ? '停止本轮生成' : undefined"
          :aria-busy="compact ? undefined : stopTurn ? composer.interrupting : composer.sending"
          :disabled="stopTurn ? !composer.canInterrupt : !composer.canSubmit" @click="onActionClick">
          {{ stopTurn ? (compact ? '' : '停止') : composer.mode === 'busy' ? '排队发送' : '发送' }}
        </button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
/**
 * Composer.vue — 输入面薄视图（design §7.2，t8）。
 *
 * 全部逻辑在 views/composerState.ts（createComposer 控制器：状态机三态/
 * 提交字节流/防抖草稿/错误分流/键位裁决——单测锚在那侧）；本组件只做：
 *   - 模板绑定（textarea + 按钮组 + 行内提示）；
 *   - 挂载恢复草稿、卸载 dispose；
 *   - 安装宿主桥（host-bridge.ts）：insert-input 追加进本输入框并聚焦，
 *     a[target=_blank] 点击上抛 open-url。桥凭证取自身 fragment（#/t=），
 *     与 props.token（API Bearer）同源但独立解析——接收端守卫以自身
 *     fragment 为准（冻结契约）。
 *
 * Enter 提交 / Shift+Enter 换行 / busy 态 Esc 中断在 composerKeyEvent
 * 裁决；preventDefault 在裁决通过后才调用（输入法组合态的 Enter 不拦截）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PlaneLocation } from '../data/basePath'
import { browserTransport, extractPlaneToken } from '../data/httpSource'
import type { Transport } from '../data/source'
import { installHostBridge } from '../host-bridge'
import { installDictationSlot } from '../amagi-pi/dictation-slot'
import { composerKeyEvent, createComposer, type Composer } from './composerState'
import NativeModelPicker from './NativeModelPicker.vue'
const emit = defineEmits<{ picker: [open: boolean] }>()

const props = withDefaults(
  defineProps<{
    /** 平面 capability token（API Bearer 用）。 */
    token: string
    compact?: boolean
    harness?: string
    modelSummary?: string
    bracketedPaste?: boolean
    /** 平面忙闲（doc.busy）：其中空输入显示「停止」，有内容显示「排队发送」。 */
    busy?: boolean
    /** 会话已结束：输入禁用。 */
    ended?: boolean
    /** IO 缝注入（测试/开发态）；缺省 browserTransport()。 */
    transport?: Transport
    /** 位置面注入；缺省 window.location（双 base 推导输入）。 */
    loc?: PlaneLocation
  }>(),
  { busy: false, ended: false },
)

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const dictationSlot = ref<HTMLElement | null>(null)
let uninstallSlot: (() => void) | undefined
let uninstallBridge: (() => void) | null = null

const composer: Composer = createComposer({
  transport: props.transport ?? browserTransport(),
  loc: props.loc ?? window.location,
  // getter 而非值捕获：App.vue 在 onMounted 才给 planeToken 赋值，本组件
  // setup 先于父 mounted 执行（Vue 挂载顺序），值捕获会定格为空串——
  // 真机「发送失败，请重试」的根因（2026-11-14）。
  token: () => props.token,
  busy: () => props.busy === true,
  ended: () => props.ended === true,
  bracketedPaste: () => props.bracketedPaste === true,
  focusInput: () => textareaRef.value?.focus(),
})
defineExpose({ sendKey: composer.sendKey })

const placeholder = computed(() =>
  composer.mode === 'ended' ? '会话已结束' : props.compact ? '跟进' : '输入消息…',
)
const stopTurn = computed(() => composer.mode === 'busy' && !composer.text.trim())
const inputError = computed(() => composer.errorText ?? (composer.overLimit ? '内容超过 128 KiB 上限，无法发送' : null))
const showShortcuts = computed(() => !props.compact && composer.mode !== 'ended')
const describedBy = computed(() => props.compact ? undefined : [
  showShortcuts.value ? 'composer-shortcuts' : '',
  inputError.value ? 'composer-error' : '',
].filter(Boolean).join(' ') || undefined)

function onInput(e: Event): void {
  composer.setText((e.target as HTMLTextAreaElement).value)
}

/** 高度随内容双向伸缩，min/max 由 CSS 钳制，超出转内部滚动。
 * 键入、草稿恢复与宿主桥插入统一经 watch 驱动。 */
function autoGrow(): void {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

const stopGrowWatch = watch(
  () => composer.text,
  () => autoGrow(),
  { flush: 'post' },
)

function onEnter(e: KeyboardEvent): void {
  if (composerKeyEvent(e, composer.mode) !== 'submit') return
  e.preventDefault()
  void composer.submit()
}

function onEscape(e: KeyboardEvent): void {
  if (composerKeyEvent(e, composer.mode) !== 'interrupt') return
  e.preventDefault()
  void composer.interrupt()
}

function onActionClick(): void {
  if (stopTurn.value) void composer.interrupt()
}

// 草稿恢复等 token 就绪：本组件 mounted 先于父 App 的 onMounted（token
// 赋值点），立即恢复会带空 Bearer 401 被静默吞掉。watch immediate 兼容
// 两种时序——token 已就绪立即恢复，未就绪等 planeToken 赋值后一次恢复。
const stopDraftWatch = watch(
  () => props.token,
  (tok) => {
    if (!tok) return
    void composer.restoreDraft()
  },
  { immediate: true },
)

onMounted(() => {
  if (!props.compact) window.addEventListener('resize', autoGrow)
  if (dictationSlot.value) uninstallSlot = installDictationSlot(dictationSlot.value, () => extractPlaneToken(window.location.hash))
  uninstallBridge = installHostBridge(window, {
    getOwnToken: () => extractPlaneToken(window.location.hash),
    onInsertText: (text) => composer.insertText(text),
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', autoGrow)
  stopDraftWatch() // token 全程未就绪（异常时序）时回收 watcher
  stopGrowWatch()
  uninstallSlot?.()
  uninstallBridge?.()
  uninstallBridge = null
  composer.dispose()
})
</script>

<style scoped>
.mobile-dock .input-foot { flex-wrap: wrap; }
.mobile-dock .input-foot .model-anchor ~ #input-send { margin-left: 0; }
.dictation-slot:not([hidden]) { width: 32px; height: 32px; flex: 0 0 32px; }

/* Only the CodeBox desktop composer opts in. The compact layout is owned by the Pi mirror. */
.desktop-dock { --composer-action-ink: var(--card); }
.webui-embedded:not(.webui-embedded-light) .desktop-dock { --composer-action-ink: var(--termBg); }

.input-dock.desktop-dock .input-card {
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-sm);
}
.desktop-dock .input-card:has(textarea:focus) {
  border-color: var(--accent-strong);
}
.input-dock.desktop-dock .input-row textarea {
  color: var(--label);
  font-size: 14px;
  max-height: calc(1.5em * 8 + 8px);
}
.desktop-dock .input-row textarea::placeholder,
.desktop-dock .input-row textarea:disabled { color: var(--secondary); }
.desktop-dock .input-error { overflow-wrap: anywhere; }

.desktop-dock .input-foot {
  justify-content: flex-end;
  min-height: 32px;
}
.input-shortcuts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  margin-inline-end: auto;
  color: var(--secondary);
  line-height: 1.5;
}
.input-shortcuts span { white-space: nowrap; }
.input-shortcuts kbd { font: inherit; font-weight: 600; }

.desktop-dock .input-foot #input-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: auto;
  height: 32px;
  min-height: 32px;
  margin-left: 0;
  padding-inline: 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  color: var(--composer-action-ink);
  background: var(--accent-strong);
  font-size: 13px;
  white-space: nowrap;
}
.desktop-dock .input-foot #input-send::before { width: 16px; height: 16px; flex: none; }
.desktop-dock .input-foot #input-send.stop-turn::before { width: 9px; height: 9px; border-radius: 2px; }
.desktop-dock .input-foot #input-send:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent-strong) 88%, var(--composer-action-ink));
}
.desktop-dock .input-foot #input-send.stop-turn,
.desktop-dock .input-foot #input-send:disabled {
  color: var(--label);
  background: var(--control);
  border-color: var(--separator);
}
.desktop-dock .input-foot #input-send.stop-turn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--label) 10%, transparent);
}
.desktop-dock .input-foot #input-send:disabled { color: var(--secondary); opacity: .7; }
.desktop-dock .input-foot #input-send:focus-visible { outline-color: var(--accent-strong); }

@media (max-width: 520px) {
  /* Wrap the legend as a unit; never strand Send below the model/mic controls. */
  .desktop-dock .input-foot { flex-wrap: wrap; }
  .desktop-dock .input-shortcuts { flex-basis: 100%; }
  .desktop-dock .model-anchor { flex: 1 1 0; }
}
</style>
