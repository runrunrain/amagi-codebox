<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useWorkspaceStore } from '../../stores/workspace';
import { copyText } from '../../utils/copyText';
import ComposerBar from './ComposerBar.vue';
import RawTerminalView from './RawTerminalView.vue';

const emit = defineEmits<{ web: [] }>();
const store = useWorkspaceStore();
const terminal = ref<InstanceType<typeof RawTerminalView>>();
const ready = ref(false);
const canWrite = computed(() => ready.value && store.canWrite);
const fontSize = ref(12);

// xterm 只解码输出。输入必须来自点按快捷键或明确发送的 IME 草稿。
const keys = [
  ['Esc', '\x1b', 'Esc'],
  ['Tab', '\t', 'Tab'],
  ['↑', '\x1b[A', '向上'],
  ['↓', '\x1b[B', '向下'],
  ['↵', '\r', '回车'],
  ['←', '\x1b[D', '向左'],
  ['→', '\x1b[C', '向右'],
  ['空格', ' ', '空格'],
  ['⌫', '\x7f', '退格'],
  ['Shift Tab', '\x1b[Z', 'Shift Tab'],
  ['Ctrl C', '\x03', 'Ctrl C 中断'],
  ['Ctrl U', '\x15', 'Ctrl U 清除行'],
] as const;

// 快照在查找期间保持静止，底下的终端继续直播；退出即释放文本与检索词。
const snapshot = ref<string | null>(null);
const query = ref('');
const snapshotEl = ref<HTMLElement | null>(null);
const snapshotButton = ref<HTMLButtonElement | null>(null);
const copyStatus = ref('');
const matches = computed(() => {
  const text = snapshot.value ?? '';
  const filter = query.value.trim().toLowerCase();
  return filter ? text.split('\n').filter(line => line.toLowerCase().includes(filter)) : text ? text.split('\n') : [];
});

async function openSnapshot(): Promise<void> {
  snapshot.value = terminal.value?.snapshot() ?? '';
  copyStatus.value = '';
  await nextTick();
  const el = snapshotEl.value;
  if (el) {
    el.focus({ preventScroll: true });
    el.scrollTop = el.scrollHeight;
  }
}

async function closeSnapshot(): Promise<void> {
  snapshot.value = null;
  query.value = '';
  await nextTick();
  snapshotButton.value?.focus({ preventScroll: true });
}

async function copyMatches(): Promise<void> {
  const content = matches.value.join('\n');
  const ok = await copyText(content);
  if (matches.value.join('\n') === content) copyStatus.value = ok ? '已复制' : '请长按文本复制';
}

function handleBack(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  if (snapshot.value !== null) void closeSnapshot();
  else emit('web');
}

onMounted(() => window.addEventListener('keydown', handleBack));
onBeforeUnmount(() => window.removeEventListener('keydown', handleBack));
</script>

<template>
  <section class="android-terminal" aria-label="远程终端">
    <RawTerminalView
      ref="terminal"
      :inert="snapshot !== null"
      :subscribe="store.subscribeRawOutput"
      :ws-attached="store.wsState === 'attached'"
      :readonly="!store.canWrite"
      :readonly-reason="store.writeBlockReason"
      :font-size="fontSize"
      separate-input
      @ready="ready = true"
    />
    <div class="key-strip" aria-label="终端工具" :inert="snapshot !== null">
      <button type="button" class="return-web" aria-label="返回会话网页" @click="emit('web')">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M3 9h18M6 6.5h1"/></svg>
      </button>
      <button ref="snapshotButton" type="button" :disabled="!ready" aria-label="查找与复制终端文本" @click="openSnapshot">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      </button>
      <div class="keys" role="group" aria-label="快捷键和字号，可横向滑动">
        <template v-if="canWrite">
          <button v-for="[label, data, name] in keys" :key="label" type="button" :aria-label="name"
            @mousedown.prevent @click="store.sendRaw(data)">{{ label }}</button>
        </template>
        <button type="button" aria-label="减小终端字号" :disabled="fontSize <= 9" @click="fontSize--">A−</button>
        <button type="button" aria-label="增大终端字号" :disabled="fontSize >= 20" @click="fontSize++">A+</button>
      </div>
    </div>
    <ComposerBar
      v-if="canWrite || store.draft || store.outboxView.haltedCount"
      :inert="snapshot !== null"
      v-model:draft="store.draft"
      :can-write="canWrite"
      :can-control="false"
      :sending="store.sending"
      :stopping="store.stopping"
      :history="store.commandHistory"
      :outbox="store.outboxView"
      :block-reason="null"
      @send="store.sendDraft()"
      @reuse="store.reuseCommand"
    />

    <section v-if="snapshot !== null" class="snapshot" aria-label="终端文本快照">
      <div class="search-bar">
        <input v-model="query" type="search" placeholder="筛选包含关键词的行" aria-label="查找终端文本"
          autocomplete="off" autocapitalize="off" spellcheck="false"
          @input="copyStatus = ''; snapshotEl?.scrollTo(0, 0)" />
        <button type="button" :disabled="!matches.length" @click="copyMatches">复制</button>
        <button type="button" @click="closeSnapshot">关闭</button>
      </div>
      <p role="status">{{ copyStatus || (query.trim() ? '找到 ' + matches.length + ' 行' : '终端快照 · 最多保留最近 2,000 行') }}</p>
      <pre ref="snapshotEl" tabindex="-1">{{ matches.length ? matches.join('\n') : query.trim() ? '没有匹配的行' : '还没有终端输出' }}</pre>
    </section>
  </section>
</template>

<style scoped>
.android-terminal, .snapshot {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  min-width: 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: var(--VT-canvas);
}
.android-terminal {
  position: relative;
  /* Keep the editor reachable even if a landscape IME leaves less room than
     the toolbar and editor combined. Scroll locally, never move the header. */
  overflow: auto;
  overscroll-behavior: contain;
}
.android-terminal :deep(.composer) { position: relative; padding-bottom: 6px; }
/* 快捷键连续点按时，ACK 提示不能挤走键盘或反复触发网格重排。 */
.android-terminal :deep(.outbox-strip) {
  position: absolute;
  bottom: calc(100% + 52px);
  inset-inline: 12px;
  z-index: 2;
}
.key-strip, .keys, .search-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.key-strip {
  flex: none;
  padding-inline: max(6px, env(safe-area-inset-left)) max(6px, env(safe-area-inset-right));
  padding-top: 4px;
}
.keys { overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin; }
.keys::-webkit-scrollbar { height: 2px; }
button {
  display: grid;
  place-items: center;
  flex: none;
  min-height: 44px;
  min-width: 44px;
  color: var(--VT-text);
  background: transparent;
  border: none;
  border-radius: 10px;
  padding: 0 9px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
}
.keys button { background: var(--VT-surface); white-space: nowrap; }
.return-web, .search-bar button { color: var(--VT-accent-strong); }
button:active { background: var(--VT-surface-raised); }
button:disabled { opacity: .45; cursor: not-allowed; }
button:focus-visible { outline-offset: -3px; }
.snapshot {
  position: absolute;
  inset: 0;
  z-index: 4;
  padding-inline: max(14px, env(safe-area-inset-left)) max(14px, env(safe-area-inset-right));
}
input {
  flex: 1;
  min-width: 44px;
  min-height: 44px;
  font-size: 16px;
  background: var(--VT-surface);
  color: var(--VT-text);
  border-radius: 12px;
  padding: 0 12px;
  border: 1px solid var(--VT-border-strong);
}
.snapshot p { font-size: 12px; color: var(--VT-text-secondary); padding: 10px 0; }
.snapshot pre {
  flex: 1;
  padding-bottom: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  color: var(--VT-text);
  font: 14px/1.5 ui-monospace, monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  outline: none;
}
</style>
