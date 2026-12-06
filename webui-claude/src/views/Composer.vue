<template>
  <section class="input-dock" :class="{ 'mobile-dock': compact }" aria-label="会话输入">
    <form class="input-card" @submit.prevent="composer.submit()">
      <div class="input-row">
        <textarea ref="textareaRef" :rows="compact ? 1 : 3" :value="composer.text"
          :disabled="composer.mode === 'ended'" :placeholder="placeholder" aria-label="会话输入框"
          @input="onInput" @keydown.enter="onEnter" @keydown.escape="onEscape"></textarea>
      </div>
      <div v-if="composer.errorText || composer.overLimit" class="input-error" role="alert">
        {{ composer.errorText || '内容超过 128 KiB 上限，无法发送' }}
      </div>
      <div class="input-foot">
        <NativeModelPicker v-if="harness" :harness="harness" :token="token" :ended="ended" :busy="busy"
          :summary="modelSummary" :send-key="composer.sendKey" @visibility="emit('picker', $event)" />
        <span v-if="!compact" ref="dictationSlot" class="dictation-slot" hidden aria-hidden="true"></span>
        <button v-if="composer.mode === 'busy' && !composer.text.trim()" id="input-send" type="button" class="stop-turn"
          aria-label="停止本轮生成" title="停止本轮生成" :disabled="!composer.canInterrupt" @click="composer.interrupt()"></button>
        <button v-else id="input-send" type="submit" :disabled="!composer.canSubmit">
          {{ composer.mode === 'busy' ? '排队发送' : '发送' }}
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
    /** 平面忙闲（doc.busy）：true 时主按钮变「中断」。 */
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

function onInput(e: Event): void {
  composer.setText((e.target as HTMLTextAreaElement).value)
}

/** 自动增高（pi 同规格）：高度随内容双向伸缩；min/max 由 CSS 钳制
 *（最小 3 行、最大 8 行，超出转内部滚动）。文本变化来源除键入外还有
 * 草稿恢复与宿主桥插入，统一经 watch 驱动。 */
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
  if (dictationSlot.value) uninstallSlot = installDictationSlot(dictationSlot.value, () => extractPlaneToken(window.location.hash))
  uninstallBridge = installHostBridge(window, {
    getOwnToken: () => extractPlaneToken(window.location.hash),
    onInsertText: (text) => composer.insertText(text),
  })
})

onBeforeUnmount(() => {
  stopDraftWatch() // token 全程未就绪（异常时序）时回收 watcher
  stopGrowWatch()
  uninstallSlot?.()
  uninstallBridge?.()
  uninstallBridge = null
  composer.dispose()
})
</script>

<style scoped>
.input-foot { flex-wrap: wrap; }
.dictation-slot:not([hidden]) { width: 32px; height: 32px; flex: 0 0 32px; }
.input-foot .model-anchor ~ #input-send { margin-left: 0; }
</style>
