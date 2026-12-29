<script setup lang="ts">
/**
 * SessionCard — PG-02 会话卡片（M2-B）
 * ---------------------------------------------------------------------------
 * 契约（Task Contract M2-B / design §5.3 投影）：
 *   · 字段：名称（host 安全 title）/ CLI 类型 / 运行状态 / 控制者投影
 *     （ControlSnapshot 四变体）/ 最后活动时间；
 *   · overflow 危险菜单：获取/释放控制权、停止、重启、移除（⋯ 44px 按钮）；
 *   · 观察者语义：无控制权时写操作禁用并说明原因（disabled + reason，不伪装可点）；
 *   · 状态呈现：图标 + 文字 + 颜色三通道，禁用彩色圆点。
 * ---------------------------------------------------------------------------
 */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import type { SessionDetail, SessionState, SessionSummary } from '../../lib/contract';
import { cliLabel, controlProjection, useLobbyStore } from '../../stores/lobby';

const props = defineProps<{
  session: SessionSummary;
  ordinal?: number;
  busy?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  open: [session: SessionSummary];
  acquire: [session: SessionSummary];
  release: [session: SessionSummary];
  stop: [session: SessionSummary];
  restart: [session: SessionSummary];
  remove: [session: SessionSummary];
}>();

const control = computed(() => controlProjection(props.session.control));
const label = computed(() => cliLabel(props.session.cliType));
const prefixedTitle = computed(() => props.session.title.startsWith(label.value + ' · '));
const displayName = computed(() => props.session.title + (props.ordinal ? ' #' + props.ordinal : ''));

// --- 运行状态三通道映射（图标 + 文字 + 颜色；removed 永不出现在列表，design §5.3） ---
const STATE_MAP: Record<Exclude<SessionState, 'removed'>, { label: string; tone: 'ok' | 'warning' | 'neutral'; icon: string }> = {
  running: { label: '运行中', tone: 'ok', icon: 'M5 3l14 9-14 9V3z' },
  stopped: { label: '已停止', tone: 'neutral', icon: 'M6 6h12v12H6z' },
  exited: { label: '已退出', tone: 'neutral', icon: 'M18 6L6 18M6 6l12 12' },
  unavailable: { label: '不可用', tone: 'warning', icon: 'M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' },
};

const stateMeta = computed(() => STATE_MAP[props.session.state as Exclude<SessionState, 'removed'>] ?? STATE_MAP.unavailable);

// --- 最后活动时间（相对时间，等宽数字） ---
const relativeActivity = computed(() => {
  const ts = Date.parse(props.session.lastActivityAt);
  if (Number.isNaN(ts)) return props.session.lastActivityAt;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  return `${Math.floor(diffSec / 86400)} 天前`;
});

// --- overflow 菜单 ---
const menuOpen = ref(false);
const menuRef = ref<HTMLElement | null>(null);
const menuButton = ref<HTMLButtonElement | null>(null);
const lobby = useLobbyStore();
const detail = ref<SessionDetail | null>(null);
const detailState = ref<'hidden' | 'loading' | 'shown' | 'error'>('hidden');
let detailRequest = 0;

async function toggleDetail() {
  if (detailState.value === 'loading') return;
  if (detailState.value === 'shown') {
    detailState.value = 'hidden';
    detail.value = null;
    return;
  }
  const request = ++detailRequest;
  detailState.value = 'loading';
  const result = await lobby.inspectSession(props.session.id);
  if (request !== detailRequest) return;
  detail.value = result;
  detailState.value = result ? 'shown' : 'error';
}

function formatTime(value: string) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? value : time.toLocaleString('zh-CN', { hour12: false });
}

async function openMenu() {
  if (props.disabled) return;
  menuOpen.value = true;
  document.addEventListener('keydown', onMenuKeydown, true);
  await nextTick();
  menuRef.value?.querySelector<HTMLButtonElement>('button[role="menuitem"]:not([disabled]), .menu-cancel')?.focus();
}

function closeMenu() {
  menuOpen.value = false;
  ++detailRequest;
  detailState.value = 'hidden';
  detail.value = null;
  document.removeEventListener('keydown', onMenuKeydown, true);
  menuButton.value?.focus({ preventScroll: true });
}

function onMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeMenu();
    return;
  }
  if (!menuRef.value || !['ArrowUp', 'ArrowDown', 'Tab'].includes(event.key)) return;
  const buttons = [...menuRef.value.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
  const current = buttons.findIndex((element) => element === document.activeElement);
  const step = event.key === 'ArrowUp' || event.shiftKey ? -1 : 1;
  event.preventDefault();
  buttons[(current + step + buttons.length) % buttons.length]?.focus();
}

onBeforeUnmount(() => {
  ++detailRequest;
  document.removeEventListener('keydown', onMenuKeydown, true);
});

function onCardClick() {
  emit('open', props.session);
}

type MenuAction = 'acquire' | 'release' | 'stop' | 'restart' | 'remove';

function onMenuAction(action: MenuAction) {
  closeMenu();
  const s = props.session;
  if (action === 'acquire') emit('acquire', s);
  else if (action === 'release') emit('release', s);
  else if (action === 'stop') emit('stop', s);
  else if (action === 'restart') emit('restart', s);
  else emit('remove', s);
}
</script>

<template>
  <!-- M4-A：article 不再兼任可交互角色（role=button 嵌套菜单按钮违反
       nested-interactive / WCAG 4.1.2）。打开动作收束为真实 <button>，
       菜单按钮为其兄弟节点，键盘/读屏路径各自独立可达。 -->
  <article class="session-card">
    <button
      type="button"
      class="card-open"
      :aria-label="`打开会话 ${displayName}`"
      @click="onCardClick"
    >
      <span class="card-main">
        <span class="card-top">
          <span class="state-chip" :class="`state-chip--${stateMeta.tone}`">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="stateMeta.icon" />
            </svg>
            {{ stateMeta.label }}
          </span>
          <span class="activity-time" :title="session.lastActivityAt">最后活动 · {{ relativeActivity }}</span>
        </span>

        <!-- The desktop's default title already contains the CLI. Avoid
             repeating it while retaining arbitrary custom titles verbatim. -->
        <span class="session-title" role="heading" aria-level="3">
          <template v-if="prefixedTitle"><span class="cli-badge">{{ label }}</span>{{ session.title.slice(label.length) }}</template>
          <span v-else-if="session.title === label" class="cli-badge">{{ label }}</span>
          <template v-else>{{ session.title }}</template>
          <span v-if="ordinal" class="ordinal"> #{{ ordinal }}</span>
        </span>

        <!-- 控制者投影 + 最后活动 -->
        <span class="card-meta">
          <span class="control-chip" :class="{ 'control-chip--you': session.control.state === 'you' }">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </svg>
            {{ control.text }}
          </span>
          <span v-if="!prefixedTitle && session.title !== label" class="cli-badge">{{ label }}</span>
          <span v-if="busy" role="status">处理中…</span>
        </span>
      </span>
    </button>

    <div class="card-menu">
      <button
        type="button"
        ref="menuButton"
        class="menu-btn"
        :disabled="disabled"
        aria-haspopup="dialog"
        :aria-expanded="menuOpen"
        :aria-label="`会话 ${displayName} 的操作菜单`"
        @click="openMenu"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>

      <Teleport to="body">
        <div v-if="menuOpen" class="menu-overlay" @click.self="closeMenu">
          <div ref="menuRef" class="menu-sheet menu-pop" role="dialog" aria-modal="true" :aria-label="`管理会话 ${displayName}`">
            <div class="menu-heading">
              <p class="menu-title">{{ displayName }}</p>
              <button
                type="button"
                class="menu-detail"
                :aria-expanded="detailState !== 'hidden'"
                :disabled="detailState === 'loading'"
                @click="toggleDetail"
              >
                {{ detailState === 'shown' ? '收起' : detailState === 'error' ? '重试' : '详情' }}
              </button>
            </div>
            <p v-if="detailState === 'loading'" class="detail-note" role="status">正在读取会话详情…</p>
            <p v-else-if="detailState === 'error'" class="detail-note" role="alert">无法读取详情，请检查连接或刷新列表。</p>
            <dl v-else-if="detail" class="detail-list">
              <dt>工作目录</dt><dd>{{ detail.workdir || '桌面端默认目录' }}</dd>
              <dt>启动时间</dt><dd>{{ formatTime(detail.startedAt) }}</dd>
              <dt>最后活动</dt><dd>{{ formatTime(session.lastActivityAt) }}</dd>
            </dl>
            <div role="menu" aria-label="会话操作">
              <!-- 控制权操作 -->
              <button
                v-if="session.control.state === 'none'"
                type="button"
                role="menuitem"
                class="menu-item"
                @click="onMenuAction('acquire')"
              >
                获取控制权
              </button>
              <button
                v-else-if="session.control.state === 'you'"
                type="button"
                role="menuitem"
                class="menu-item"
                @click="onMenuAction('release')"
              >
                释放控制权
              </button>
              <div v-else class="menu-item menu-item--note" role="menuitem" aria-disabled="true">
                控制权被占用，无法获取
              </div>

              <div class="menu-divider" aria-hidden="true"></div>

              <!-- 危险操作：观察者语义（无控制权禁用 + 原因） -->
              <button
                type="button"
                role="menuitem"
                class="menu-item menu-item--danger"
                :disabled="!control.writable"
                @click="onMenuAction('stop')"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/></svg>
                停止会话…
              </button>
              <button
                type="button"
                role="menuitem"
                class="menu-item menu-item--danger"
                :disabled="!control.writable"
                @click="onMenuAction('restart')"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 .5 6M4 4v6h6"/></svg>
                重启会话…
              </button>
              <button
                type="button"
                role="menuitem"
                class="menu-item menu-item--danger"
                :disabled="!control.writable"
                @click="onMenuAction('remove')"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/></svg>
                移除会话…
              </button>
            </div>
            <div v-if="!control.writable" class="menu-reason" role="note">{{ control.reason }}</div>
            <button type="button" class="menu-cancel" @click="closeMenu">取消</button>
          </div>
        </div>
      </Teleport>
    </div>
  </article>
</template>

<style scoped>
.session-card {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 14px;
  background: var(--paper, var(--VT-surface));
  box-shadow: var(--shadow, none);
  border: 1px solid var(--VT-border);
  border-radius: 16px;
}

/* M4-A：打开动作真实按钮（原 article[role=button] 交互样式迁移至此）。 */
/* M4-R1：显式 min-height 声明——卡片全高按钮，静态审计可判定（运行时实证 ≫44px）。 */
.card-open {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  margin: -14px 0 -14px -14px;
  padding: 14px 0 14px 14px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  border-radius: 16px 0 0 16px;
}

.card-open:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.card-open:active {
  background: var(--VT-surface-raised);
}

.card-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.cli-badge {
  color: var(--VT-accent-strong);
  font-weight: 600;
}

.state-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--VT-text);
}

.state-chip--ok {
  color: var(--VT-success);
}

.state-chip--warning {
  color: var(--VT-warning);
}

.state-chip--neutral svg {
  color: var(--VT-secondary);
}

.session-title {
  display: block;
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--VT-text);
  line-height: 1.4;
  word-break: break-word;
}

.ordinal { font-size: 13px; color: var(--VT-text-secondary); font-variant-numeric: tabular-nums; }

.card-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 12px;
  color: var(--VT-text-secondary);
}

.control-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--VT-text);
}

.control-chip svg {
  color: var(--VT-secondary);
}

.control-chip--you {
  color: var(--VT-control);
}

.control-chip--you svg {
  color: var(--VT-control);
}

.activity-time {
  font-size: 12px;
  color: var(--VT-text-secondary);
  font-variant-numeric: tabular-nums;
}

/* overflow 菜单 */
.card-menu {
  position: relative;
  flex-shrink: 0;
}

.menu-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin: -10px -10px 0 0;
  border: none;
  background: transparent;
  color: var(--VT-text-secondary);
  cursor: pointer;
  border-radius: 8px;
}

.menu-btn:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.menu-overlay {
  position: fixed;
  inset: 0;
  top: var(--vv-offset, 0px);
  bottom: var(--vv-bottom, 0px);
  z-index: 200;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, .4);
  overscroll-behavior: contain;
}

.menu-sheet {
  width: min(100%, 460px);
  padding: 16px 18px calc(12px + env(safe-area-inset-bottom, 0px));
  border-radius: 20px 20px 0 0;
  background: var(--VT-canvas);
  color: var(--VT-text);
  max-height: calc(100% - 12px - env(safe-area-inset-top, 0px));
  overflow-y: auto;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}

.menu-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 4px 6px 12px;
}

.menu-title {
  font-size: 16px;
  font-weight: 700;
}

.menu-detail {
  flex: none;
  min-height: 44px;
  min-width: 44px;
  font-size: 14px;
  font-weight: 600;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--VT-accent-strong);
}

.detail-list, .detail-note {
  padding: 0 12px 14px;
  color: var(--VT-text-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.detail-list {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 6px 14px;
}
.detail-list dd { color: var(--VT-text); user-select: text; }

.menu-item, .menu-cancel {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  border: none;
  background: transparent;
  color: var(--VT-text);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  border-radius: 10px;
}

.menu-item:not(.menu-item--danger):is(button) {
  color: var(--VT-control);
  background: var(--VT-surface);
}

.menu-cancel {
  justify-content: center;
  margin-top: 10px;
  background: var(--VT-surface);
}

.menu-cancel:focus-visible, .menu-item:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: -2px;
}

.menu-item--danger {
  color: var(--VT-danger);
}

.menu-item:disabled {
  color: var(--VT-text-disabled);
  cursor: not-allowed;
}

.menu-item--note {
  color: var(--VT-text-secondary);
  font-weight: 500;
  cursor: default;
}

.menu-divider {
  height: 1px;
  margin: 4px 8px;
  background: var(--VT-border);
}

.menu-reason {
  padding: 8px 12px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--VT-text-secondary);
  border-top: 1px dashed var(--VT-border);
}

@media (hover: hover) and (pointer: fine) {
  .menu-overlay { align-items: center; }
  .menu-sheet { border-radius: 20px; }
}

@media (hover: hover) {
  .session-card:hover {
    background: var(--VT-surface-raised);
    border-color: var(--VT-border-strong);
  }
  .menu-item:hover:not(:disabled) {
    background: var(--VT-surface-raised);
  }
}

@media (prefers-reduced-motion: reduce) {
  .session-card,
  .menu-pop {
    transition: none;
  }
}
</style>
