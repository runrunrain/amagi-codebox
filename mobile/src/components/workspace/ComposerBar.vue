<script setup lang="ts">
/**
 * ComposerBar — PG-03 输入区（§6 Composer 组件契约 + CHG-20260801-05 + P1-A 终端托盘协作）
 * ---------------------------------------------------------------------------
 * · 多行自动增高（上限 ~5 行）；草稿保留（store.draft，发送成功才清空）；
 * · 历史指令复用入口（≥44px；点选回填草稿，不直接发送）；
 * · 发送态防连点（sending 期间禁用；空草稿禁用）；
 * · 「停止运行」显式按钮（控制者 ≥44px，danger；点击 → ConfirmDialog）；
 * · 写操作经控制权过滤：观察者禁用输入并明示原因（writeBlockReason）。
 * ---------------------------------------------------------------------------
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

/** outbox 可视投影（M3-C；store.outboxView 形状）。 */
interface OutboxStripView {
  pendingCount: number;
  haltedCount: number;
  maxAttemptNo: number;
  resending: boolean;
  exhaustedUnconfirmed: boolean;
}

const props = defineProps<{
  draft: string;
  sending: boolean;
  stopping: boolean;
  canWrite: boolean;
  /** 控制者（停止运行按钮可见性）。 */
  canControl: boolean;
  /** 观察者/不可写原因（null = 可写）。 */
  blockReason: string | null;
  history: string[];
  /** outbox 待确认/停发投影（可选；无 capability 时全 0 不渲染）。 */
  outbox?: OutboxStripView;
}>();

const emit = defineEmits<{
  'update:draft': [value: string];
  send: [];
  stop: [];
  reuse: [text: string];
}>();

const textareaEl = ref<HTMLTextAreaElement | null>(null);
const historyOpen = ref(false);

const dock = ref<HTMLElement | null>(null);
let panelTrigger: HTMLButtonElement | null = null;

async function toggleHistory(event: MouseEvent): Promise<void> {
  panelTrigger = event.currentTarget as HTMLButtonElement;
  historyOpen.value = !historyOpen.value;
  if (historyOpen.value && event.detail === 0) {
    await nextTick();
    dock.value?.querySelector<HTMLButtonElement>('.history-item')?.focus();
  }
}

function onEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !historyOpen.value || event.defaultPrevented) return;
  event.preventDefault();
  historyOpen.value = false;
  panelTrigger?.focus();
}

function onFocusOut(event: FocusEvent): void {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) historyOpen.value = false;
}

const MAX_HEIGHT_PX = 132; // ~5 行

async function autoGrow(): Promise<void> {
  await nextTick();
  const el = textareaEl.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
}

watch(
  () => props.draft,
  () => autoGrow(),
);

onMounted(() => {
  void autoGrow();
  document.addEventListener('keydown', onEscape);
});
onBeforeUnmount(() => document.removeEventListener('keydown', onEscape));

function onInput(ev: Event): void {
  emit('update:draft', (ev.target as HTMLTextAreaElement).value);
}

function onSend(): void {
  emit('send');
}

function onReuse(text: string): void {
  emit('reuse', text);
  historyOpen.value = false;
  textareaEl.value?.focus();
}
</script>

<template>
  <div class="composer" @focusout="onFocusOut">
    <p v-if="blockReason" class="composer-block-reason" role="note">{{ blockReason }}</p>

    <!-- outbox 可视条（M3-C）：待确认/自动重发反馈/停发态，如实呈现不伪造 confirmed -->
    <div
      v-if="outbox && (outbox.pendingCount > 0 || outbox.haltedCount > 0)"
      class="outbox-strip"
      :class="{ 'outbox-strip--initial': !outbox.haltedCount && !outbox.resending && outbox.maxAttemptNo <= 1 }"
      role="status"
      aria-live="polite"
      data-testid="outbox-strip"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" />
      </svg>
      <span v-if="outbox.resending" class="outbox-text outbox-text--resending">
        已恢复，正在自动重发 {{ outbox.pendingCount }} 条未确认指令…
      </span>
      <span v-else-if="outbox.pendingCount > 0" class="outbox-text">
        {{ outbox.pendingCount }} 条指令待确认<template v-if="outbox.maxAttemptNo > 1">（第 {{ outbox.maxAttemptNo }} 次尝试）</template>
      </span>
      <span v-if="outbox.exhaustedUnconfirmed" class="outbox-text outbox-text--warn">
        已达重试上限仍未确认：发送状态未知，请人工判断后重发
      </span>
      <span v-if="outbox.haltedCount > 0" class="outbox-text outbox-text--warn">
        {{ outbox.haltedCount }} 条输入已停止重试，请核对终端输出
      </span>
    </div>

    <div ref="dock" class="input-dock">
      <div v-if="historyOpen && history.length > 0" class="history-panel" role="menu" aria-label="历史指令">
        <button
          v-for="(cmd, i) in history"
          :key="i"
          type="button"
          class="history-item"
          role="menuitem"
          @click="onReuse(cmd)"
        >
          {{ cmd }}
        </button>
      </div>

      <div class="composer-row" :class="{ 'has-draft': draft.trim() }">
        <button
          type="button"
          v-if="history.length"
          class="composer-history"
          aria-label="历史指令"
          :aria-expanded="historyOpen"
          @click="toggleHistory($event)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 3v5h5" /><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" /><path d="M12 7v5l4 2" />
          </svg>
        </button>
        <textarea
          ref="textareaEl"
          class="composer-input"
          @focus="historyOpen = false"
          :value="draft"
          :disabled="!canWrite"
          rows="1"
          placeholder="输入指令并发送回车"
          autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
          aria-label="输入指令"
          @input="onInput"
        ></textarea>
        <button
          type="button"
          v-show="!canControl || draft.trim() || sending"
          class="composer-send"
          :aria-label="sending ? '发送中' : '发送'"
          title="发送"
          :disabled="!canWrite || sending || draft.trim().length === 0"
          @mousedown.prevent
          @click="onSend"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>
        </button>
        <button
          v-if="canControl"
          type="button"
          class="composer-stop"
          aria-label="停止运行"
          title="停止运行"
          :disabled="stopping"
          @click="emit('stop')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.composer {
  flex: none;
  padding: 4px calc(12px + env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));
}
.input-dock { position: relative; }
.composer-block-reason {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--VT-text-secondary);
  line-height: 1.5;
}

.outbox-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  max-height: max(2.5em, calc(var(--vvh, 100dvh) * 0.2));
  overflow-y: auto;
  gap: 6px 8px;
  margin: 0 0 6px;
  padding: 6px 10px;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-left: 4px solid var(--VT-warning);
  border-radius: 8px;
  font-size: 12px;
  color: var(--VT-text);
  line-height: 1.5;
}

.outbox-strip > svg {
  flex-shrink: 0;
  color: var(--VT-warning);
}

/* 局域网的快速确认不会闪烁。队列本身仍实时更新、可由读屏访问。 */
@media (prefers-reduced-motion: no-preference) {
  .outbox-strip--initial { animation: show-pending 120ms 300ms both; }
  @keyframes show-pending { from { opacity: 0; } to { opacity: 1; } }
}

.outbox-text--resending {
  color: var(--VT-accent-strong);
  font-weight: 600;
}

.outbox-text--warn {
  color: var(--VT-warning);
  font-weight: 600;
}

.history-panel {
  position: absolute;
  z-index: 3;
  inset: auto 0 calc(100% + 6px);
  max-height: min(40dvh, calc(var(--vvh, 100dvh) * 0.4));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px;
  border-radius: 16px;
  border: 1px solid var(--VT-border);
  background: var(--VT-surface);
  box-shadow: 0 8px 24px rgb(0 0 0 / 30%);
}
.history-panel { display: grid; }
.history-item {
  min-height: 44px;
  padding: 6px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--VT-text);
  font-size: 13px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  text-align: left;
  word-break: break-word;
  cursor: pointer;
}

@media (hover: hover) {
  .history-item:hover {
    background: var(--VT-surface-raised);
  }
}

.history-item:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.composer-row {
  display: flex;
  align-items: flex-end;
  padding: 2px 4px;
  border: 1px solid var(--VT-border);
  border-radius: 24px;
  background: var(--VT-surface);
}
.composer-row:focus-within { border-color: var(--VT-accent); }
.composer-history, .composer-send, .composer-stop {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--VT-text-secondary);
  cursor: pointer;
}
.composer-history[aria-expanded="true"] {
  color: var(--VT-accent);
}
.composer-input {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  max-height: min(132px, calc(var(--vvh, 100dvh) * 0.3));
  padding: 10px;
  resize: none;
  border: none;
  border-radius: 18px;
  background: transparent;
  font: inherit;
  font-size: 16px;
  line-height: 24px;
  color: var(--VT-text);
}
.composer-input::placeholder { color: var(--VT-text-secondary); }
.composer-input:focus-visible { outline: none; }
.composer-row .composer-send, .composer-row .composer-stop {
  background: var(--VT-accent);
  color: var(--VT-on-accent, #fff);
  border: 4px solid var(--VT-surface);
}
.composer-row.has-draft .composer-stop {
  background: var(--VT-surface-raised);
  color: var(--VT-text-secondary);
}
.composer-row button:disabled { opacity: 0.45; cursor: not-allowed; }
@media (max-width: 260px) {
  .composer-row { flex-wrap: wrap; }
  .composer-input { flex: 1 0 100%; order: -1; }
}
</style>
