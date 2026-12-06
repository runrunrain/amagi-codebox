<template>
  <div class="model-anchor" :class="{ 'desktop-picker': !compact }">
    <button ref="trigger" class="model-trigger" type="button" aria-haspopup="dialog" :aria-expanded="open"
      :aria-label="'模型与思考强度，' + label" :title="compact ? undefined : label" :disabled="ended || busy" @click="show">
      <span>{{ triggerParts[0] }}</span><small v-if="compact || triggerParts[1]">{{ triggerParts[1] }}</small>
    </button>
    <dialog ref="panel" class="model-panel" aria-label="模型与思考强度" @cancel.prevent="dismiss" @click="backdrop" @close="onClose">
      <div v-if="!compact" class="model-heading">
        <span>模型设置</span>
        <button type="button" class="model-close" aria-label="关闭模型设置" autofocus @click="dismiss">×</button>
      </div>
      <template v-if="open">
        <div v-show="!menu && manual && issued && !occupied" class="native-preview">
          <TerminalScreen :token="token" :ended="ended" @frame="onFrame" @key="sendKey"
            @ended="fail('会话已结束')" @unavailable="fail('当前会话无法读取模型菜单')"
            @modes="(_, cursor) => applicationKeys = cursor" />
        </div>
        <template v-if="advanced && menu?.kind === 'effort'">
          <div class="advanced-title">高级</div>
          <button type="button" class="advanced-row" @click="advanced = false; switchMenu('model')"><span>模型</span><span>{{ menu.model || activeModelName || '选择模型' }} ›</span></button>
          <button type="button" class="advanced-row" @click="advanced = false"><span>思考强度</span><span>{{ nativeLevel(menu.rows[index]?.name || '') }} ›</span></button>
        </template>
        <template v-else-if="menu?.kind === 'model'">
          <div class="model-caption">选择模型</div>
          <button v-for="(row, i) in menu.rows" :key="i" type="button" class="model-option"
            :disabled="pending" :aria-pressed="row.current" @click="select(i)">{{ row.name }}</button>
          <div v-if="harness === 'claudecode'" class="native-actions">
            <button type="button" @click="switchMenu('effort')">思考强度 ›</button>
          </div>
        </template>
        <template v-else-if="menu?.kind === 'effort'">
          <strong class="model-effort">{{ nativeLevel(menu.rows[index]?.name || '') }}</strong>
          <button type="button" class="model-name" :disabled="pending" @click="openModels">{{ menu.model || activeModelName || '选择模型' }} <span class="mobile-level">{{ nativeLevel(menu.rows[index]?.name || '') }}</span> ›</button>
          <input v-if="menu.rows.length > 1" v-model.number="index" class="model-range" type="range"
            min="0" :max="menu.rows.length - 1" :disabled="pending" aria-label="思考强度"
            :aria-valuetext="nativeLevel(menu.rows[index]?.name || '')"
            @change="select(index)" @pointerup="select(index)" @keydown.enter.prevent="select(index)"
            :style="{ '--steps': menu.rows.length - 1, '--fill': 100 * index / (menu.rows.length - 1) + '%' }" />
          <button v-else class="apply-effort" type="button" :disabled="pending" @click="select(index)">使用此模型</button>
        </template>
        <p v-else-if="occupied" role="status">终端有未提交的输入。清空输入后可选择模型。</p>
        <div v-else-if="manual && !issued" class="native-actions">
          <button type="button" @click="issue('model')">选择模型</button>
          <button v-if="harness !== 'codex'" type="button" @click="issue('effort')">思考强度</button>
        </div>
        <p v-else-if="!error && !manual" role="status">正在读取会话选项…</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <button v-if="compact" type="button" class="model-close" aria-label="关闭模型设置" @click="dismiss">×</button>
      </template>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { pickerDialog } from '../amagi-pi/picker-dialog'
import { nativeLevel, nativeModelMenu, nativePromptState, openCodeMenu, openCodeStatus, type NativeMenu } from './nativeModelMenu'
import '../amagi-pi/model-picker.css'

const TerminalScreen = defineAsyncComponent(() => import('./TerminalScreen.vue'))
const props = defineProps<{ compact?: boolean; harness: string; token: string; ended: boolean; busy: boolean; sendKey: (value: string) => Promise<boolean>; summary?: string }>()
const emit = defineEmits<{ visibility: [open: boolean] }>()
const panel = ref<HTMLDialogElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const menu = ref<NativeMenu | null>(null)
const index = ref(0)
const label = ref('模型')
const activeModelName = ref('')
const advanced = ref(false)
const triggerParts = computed(() => {
  const parts = /^(.*) (默认|关闭|最低|低|中|高|极高|最高|超高)$/.exec(label.value)
  return parts ? [parts[1], parts[2]] : [label.value, '']
})
function openModels() {
  if (document.documentElement.classList.contains('mobile-session')) { dialog?.advanced(); advanced.value = true }
  else void switchMenu('model')
}
const manual = ref(false)
const occupied = ref(false)
const error = ref('')
const pending = ref(false)
const issued = ref(false)
const applicationKeys = ref(false)
const direction = (code: string) => (applicationKeys.value ? '\x1bO' : '\x1b[') + code
let firstFrame = true
let desired: 'model' | 'effort' | null = null
let previousKind = ''
let timeout: ReturnType<typeof setTimeout> | undefined
let finishing = false
let selectedName = ''
let generation = 0
let command: 'model' | 'effort' | null = null
let openCodeReady = false
let typingCommand = false
let closeRequested = false
let dialog: ReturnType<typeof pickerDialog> | undefined
onMounted(() => { if (trigger.value && panel.value) dialog = pickerDialog(trigger.value, panel.value, () => void dismiss()) })

watch(() => props.summary, value => {
  if (value) {
    label.value = value
    if (props.harness === 'claudecode') activeModelName.value = value
  }
}, { immediate: true })
watch(() => props.ended, ended => { if (ended) panel.value?.close() })
function fail(message: string) { pending.value = false; error.value = message }
function position() {
  if (!trigger.value || !panel.value) return
  const rect = trigger.value.getBoundingClientRect()
  panel.value.style.setProperty('--picker-right', Math.max(8, innerWidth - rect.right) + 'px')
  panel.value.style.setProperty('--picker-bottom', Math.max(8, innerHeight - rect.top + 5) + 'px')
  panel.value.style.setProperty('--picker-height', Math.max(88, rect.top - 16) + 'px')
}
function show() {
  if (!panel.value || open.value) return
  position()
  firstFrame = true
  advanced.value = false
  desired = null
  previousKind = ''
  finishing = false
  command = null
  openCodeReady = typingCommand = closeRequested = false
  selectedName = ''
  menu.value = null
  issued.value = manual.value = pending.value = occupied.value = false
  error.value = ''
  open.value = true
  emit('visibility', true)
  dialog?.show()
  window.addEventListener('resize', position)
  armFallback()
}
function armFallback() {
  clearTimeout(timeout)
  timeout = setTimeout(() => {
    pending.value = false
    // Models with no variants can return directly to the OpenCode prompt.
    if (props.harness === 'opencode' && openCodeReady && command === 'effort' && !menu.value && !finishing) {
      void issue('model')
    } else manual.value = true
  }, 2200)
}
async function issue(which: 'model' | 'effort') {
  if (pending.value || occupied.value) return
  const epoch = generation
  command = which
  const slash = props.harness === 'opencode'
    ? (which === 'effort' ? '/variants' : '/models')
    : (which === 'effort' ? '/effort' : '/model')
  issued.value = pending.value = typingCommand = true
  if (!await props.sendKey(slash)) { issued.value = typingCommand = false; fail('无法打开选项，请检查会话控制权'); return }
  // Slash completion and Enter are separate terminal events, as when typing.
  await new Promise(resolve => setTimeout(resolve, 160))
  if (epoch !== generation || !open.value) return
  const sent = await props.sendKey('\r')
  typingCommand = false
  if (!sent) { fail('无法确认命令，请检查会话连接'); return }
  if (closeRequested) { await dismiss(); return }
  armFallback()
}
function onFrame(lines: string[], cursorY: number, cursorX: number, dimHint: boolean, paint: (y: number, x: number) => number) {
  if (props.harness === 'opencode') {
    const current = openCodeStatus(lines)
    if (current) activeModelName.value = current.model
  }
  if (props.harness === 'claudecode') {
    const confirmation = lines.findLast(l => /⎿\s+Set model to /i.test(l))?.match(/Set model to (.+?)(?: for this session only)?\s*$/i)
    const header = lines.find(l => /· API Usage Billing\s*$/.test(l))?.match(/\b((?:Opus|Sonnet|Haiku|Fable)\s+[\d.]+)\s+·/)
    if (confirmation) activeModelName.value = confirmation[1]
    else if (!activeModelName.value && header) activeModelName.value = header[1]
  }
  const next = props.harness === 'opencode' ? openCodeMenu(lines, paint) : nativeModelMenu(lines)
  if (next) {
    clearTimeout(timeout)
    if (props.harness === 'codex' && next.kind === 'model') {
      const current = next.rows.find(row => row.current)
      if (current) activeModelName.value = current.name
    }
    const key = next.kind + '|' + next.model
    if (previousKind !== key || !menu.value) {
      index.value = next.rows.findIndex(row => row.highlighted)
      pending.value = false
      if (next.kind === 'effort' && activeModelName.value && (!next.model || next.model === activeModelName.value)) {
        label.value = activeModelName.value + ' ' + nativeLevel(next.rows[index.value].name)
      }
    }
    menu.value = next
    previousKind = key
    firstFrame = false
    // Codex opens on models. Enter on the active row only opens its effort
    // picker. A click on the model name explicitly returns to the list.
    if (desired === 'effort' && next.kind === 'model' && props.harness === 'codex') {
      desired = null
      const active = next.rows.findIndex(r => r.current)
      if (active >= 0) void select(active)
    }
    if (desired === next.kind) desired = null
    return
  }
  menu.value = null
  const prompt = nativePromptState(props.harness, lines, cursorY, cursorX, dimHint)
  occupied.value = prompt === 'occupied' && !issued.value
  openCodeReady = props.harness === 'opencode' && lines.some(l => /┃\s+Ask anything/.test(l))
  const atPrompt = prompt === 'empty' || openCodeReady
  if (props.harness === 'opencode' && !issued.value && !atPrompt && openCodeStatus(lines)) occupied.value = true
  if (finishing && atPrompt) {
    panel.value?.close()
    return
  }
  if (desired && previousKind && atPrompt) {
    const which = desired
    desired = null
    previousKind = ''
    pending.value = false
    void issue(which)
    return
  }
  if (firstFrame) {
    firstFrame = false
    if (atPrompt && ['codex', 'claudecode', 'opencode'].includes(props.harness)) {
      if (props.harness === 'codex') desired = 'effort'
      void issue(props.harness === 'codex' ? 'model' : 'effort')
    } else manual.value = true
  }
}
async function select(target: number) {
  const view = menu.value
  if (pending.value || !view || !view.rows[target]) return
  const epoch = generation
  const from = view.rows.findIndex(r => r.highlighted)
  if (from < 0) return
  pending.value = true
  const delta = target - from
  const cell = view.rows[target].cell
  if (cell) {
    finishing = true
    selectedName = view.kind === 'model' ? view.rows[target].name : [activeModelName.value, nativeLevel(view.rows[target].name)].join(' ').trim()
    if (view.kind === 'model') activeModelName.value = selectedName
    const pos = cell[0] + ';' + cell[1]
    if (!await props.sendKey('\x1b[<0;' + pos + 'M\x1b[<0;' + pos + 'm')) fail('未能应用选项')
    else armFallback()
    return
  }
  // Complete only the row the user selected in this observed menu.
  const arrow = view.horizontal ? (delta > 0 ? 'C' : 'D') : (delta > 0 ? 'B' : 'A')
  if (delta && !await props.sendKey(direction(arrow).repeat(Math.abs(delta)))) {
    fail('未能选择该选项，请检查控制权'); return
  }
  if (epoch !== generation || !open.value) return
  finishing = view.kind === 'effort' || props.harness === 'claudecode'
  selectedName = view.kind === 'effort' ? [view.model || activeModelName.value, nativeLevel(view.rows[target].name)].join(' ').trim() : view.rows[target].name
  if (!await props.sendKey(view.sessionOnly ? 's' : '\r')) { finishing = false; fail('未能应用选项'); return }
  armFallback()
}
async function switchMenu(which: 'model' | 'effort') {
  if (pending.value) return
  desired = which
  finishing = false
  pending.value = true
  if (!await props.sendKey('\x1b')) { desired = null; fail('无法切换菜单'); return }
  armFallback()
}
async function dismiss() {
  if (typingCommand) { closeRequested = true; return }
  if (menu.value || issued.value) await props.sendKey('\x1b')
  finishing = false
  panel.value?.close()
}
function backdrop(e: MouseEvent) {
  if (e.target !== panel.value || !panel.value) return
  const r = panel.value.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) void dismiss()
}
function onClose() {
  generation++
  if (finishing && selectedName) label.value = selectedName
  open.value = false
  emit('visibility', false)
  clearTimeout(timeout)
  window.removeEventListener('resize', position)
  dialog?.closed()
}
onBeforeUnmount(() => {
  dialog?.dispose()
  generation++
  clearTimeout(timeout)
  window.removeEventListener('resize', position)
  if (open.value) emit('visibility', false)
})
</script>

<style scoped>
.native-actions { display: flex; flex-wrap: wrap; gap: 4px; }
.native-actions button, .apply-effort { background: var(--control); border-radius: 10px; padding: 7px 10px; }
.apply-effort { display: block; margin: 10px auto 0; }
.native-preview { overflow: auto; max-height: 45dvh; }
.native-preview :deep(.shell), .native-preview :deep(.turns-wrap) { padding: 0; margin: 0; }
.native-preview :deep(.screen-panel) { border: 0; padding: 0; }
.model-panel:has(.native-preview:not([style*="display: none"])) {
  --native-panel-width: min(560px, calc(100vw - 16px));
  width: var(--native-panel-width);
}

.desktop-picker { display: flex; justify-content: flex-end; }
.desktop-picker .model-trigger {
  height: 32px;
  max-width: min(100%, 38vw, 22em);
  gap: 6px;
  padding-inline: 8px;
  border-radius: var(--radius-md);
  font-size: 13px;
}
.desktop-picker .model-trigger small { flex: none; }
.desktop-picker .model-trigger::after {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  border: solid currentColor;
  border-width: 0 1px 1px 0;
  transform: translateY(-2px) rotate(45deg);
}
.desktop-picker .model-trigger:disabled { color: var(--secondary); background: transparent; cursor: not-allowed; }
.desktop-picker .model-trigger:not(:disabled):is(:hover, :focus-visible, [aria-expanded="true"]) {
  background: color-mix(in srgb, var(--label) 9%, transparent);
}
.desktop-picker :is(button, input):focus-visible { outline: 2px solid var(--accent-strong); outline-offset: 1px; }

.desktop-picker .model-panel {
  --picker-accent: var(--accent-strong);
  --picker-fit-width: var(--native-panel-width, min(288px, calc(100vw - 16px)));
  width: var(--picker-fit-width);
  /* Prefer the trigger's trailing edge, but don't push the panel off the left of a split pane. */
  right: min(var(--picker-right, 8px), calc(100vw - var(--picker-fit-width) - 8px));
  border-radius: var(--radius-card);
}
.model-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
  font-weight: 600;
}
.desktop-picker .model-heading .model-close {
  position: static;
  flex: none;
  width: 30px;
  height: 30px;
  opacity: 1;
  font-size: 18px;
}
.desktop-picker .model-heading .model-close:hover { background: var(--controlHover); }
.desktop-picker .model-effort { color: var(--label); }
.desktop-picker .model-panel :is(p, .model-name) { overflow-wrap: anywhere; }

@media (max-width: 320px) {
  .desktop-picker .model-trigger small { display: none; }
}
</style>
