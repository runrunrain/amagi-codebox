<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWorkspaceStore } from '../stores/workspace';
import { KNOWN_CLI_TYPES } from '../lib/contract';
import { cliLabel } from '../stores/lobby';
import ConfirmDialog from '../components/lobby/ConfirmDialog.vue';
import ControlBar from '../components/workspace/ControlBar.vue';
import ContinuityBanner from '../components/workspace/ContinuityBanner.vue';
import WebPlaneView from '../components/workspace/WebPlaneView.vue';
import { useSessionWebUI } from '../composables/useSessionWebUI';

const route = useRoute();
const router = useRouter();
const store = useWorkspaceStore();

const sessionId = computed(() => String(route.params.sessionId ?? ''));

// 仅 APK 内含独立终端；同源浏览器部署继续使用桌面端提供的会话网页。
const AndroidTerminal = import.meta.env.MODE === 'android'
  ? defineAsyncComponent(() => import('../components/workspace/AndroidTerminal.vue'))
  : null;
const inTerminal = ref(false);

const canProbe = computed(() => store.sessionState !== 'removed' && store.sessionState !== 'unavailable' &&
  KNOWN_CLI_TYPES.some(type => type === store.detail?.cliType));
const running = computed(() => store.sessionState === 'running');
const { state: webuiState, url: webuiUrl, refresh: refreshWebUI } = useSessionWebUI(sessionId, canProbe, running);
const ended = computed(() => webuiState.value === 'ended' || store.sessionState === 'stopped' || store.sessionState === 'exited');
const webplaneControlHintVisible = computed(() =>
  !inTerminal.value && !!webuiUrl.value && !ended.value && store.sessionState === 'running' && store.control.state !== 'you',
);

// 三态副行文案（对齐 store.writeBlockReason 既有风格：desktop/other/none 细分）
const webplaneControlHintDetail = computed<string>(() => {
  if (store.control.state === 'desktop') return '桌面端正在控制';
  if (store.control.state === 'other') return `控制权在 ${store.control.deviceName}`;
  return '当前无人持有控制权';
});

const sheet = ref<HTMLDialogElement | null>(null);

function openMenu(): void {
  sheet.value?.showModal();
}

function closeMenu(): void {
  if (sheet.value?.open) sheet.value.close();
}

function handleBack(event: KeyboardEvent): void {
  if (event.key === 'Escape' && sheet.value?.open) {
    event.preventDefault();
    closeMenu();
  }
}

function showTerminal(value: boolean): void {
  closeMenu();
  inTerminal.value = !!AndroidTerminal && value;
}

const canStop = computed(() => running.value && store.control.state === 'you' && store.wsState === 'attached' && !store.authLost);
const canShowTerminal = computed(() => AndroidTerminal && store.detail && !store.authLost && !store.loadError && store.sessionState !== 'removed');

// --- 停止运行（显式按钮 → PG-06 确认） ---
const stopConfirmOpen = ref(false);

async function confirmStop(): Promise<void> {
  if (!canStop.value) return;
  const id = sessionId.value;
  await store.stopRunning();
  if (sessionId.value === id) stopConfirmOpen.value = false;
}

watch(canStop, enabled => {
  if (!enabled) stopConfirmOpen.value = false;
});

// --- 生命周期 ---
onMounted(() => {
  document.addEventListener('keydown', handleBack);
  void store.open(sessionId.value);
});
onUnmounted(() => {
  document.removeEventListener('keydown', handleBack);
  store.close();
});
watch(sessionId, (id, prev) => {
  closeMenu();
  stopConfirmOpen.value = false;
  inTerminal.value = false;
  if (id && id !== prev) void store.open(id);
});

// --- 授权失效：清态踢回 PG-01（同 M2-B 纪律） ---
watch(
  () => store.authLost,
  async (lost) => {
    if (lost) await router.replace({ name: 'connect', query: { reason: lost } });
  },
);

const title = computed(() => store.detail?.title ?? sessionId.value);

const contextLabel = computed(() => {
  const detail = store.detail;
  if (!detail) return '';
  const folder = detail.workdir?.split(/[\\/]/).filter(Boolean).pop();
  // 默认标题常常就是「引擎 · 目录」。副行优先展示控制与连接状态，避免两行重复。
  const parts = [cliLabel(detail.cliType), folder].filter(part => part && !title.value.includes(part));
  if (inTerminal.value) parts.unshift('终端');
  if (!headerStatus.value) {
    const state = !running.value ? 'session' : store.control.state === 'you' ? 'control' : 'connection';
    parts.unshift(store.statusLayers.find(layer => layer.key === state)?.text);
  }
  return parts.filter(Boolean).join(' · ');
});

const headerStatus = computed(() => {
  const layers = store.statusLayers;
  return layers.find(layer => layer.tone === 'danger')
    ?? layers.find(layer => layer.tone === 'warning')
    ?? layers.find(layer => layer.key === 'connection' && layer.tone !== 'ok');
});

// --- M3-C NoticeStack 优先级（design §7）：P0 fatal > P1 lastError > P2 E-07 > P3 degraded ---
// M3-008：优先级不仅计算还实际控制渲染——P1/P3 横幅按 noticeLevel 互斥，
// P0 隐藏 E-06 notice 与 ContinuityBanner 并禁用 ControlBar；P1 暂压 E-07/P3，
// dismiss 后若状态仍有效则由 v-if 条件自然恢复（store 状态不被压制方改变）。
const noticeLevel = computed(() => store.primaryNotice);

</script>

<template>
  <div class="workspace-page">
    <header class="workspace-header">
      <button type="button" class="back-btn" aria-label="返回会话大厅" @click="router.replace({ name: 'lobby' })">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <div class="heading">
        <h1 class="workspace-title">{{ title }}</h1>
        <div class="session-meta" role="status" aria-live="polite">
          <span v-if="headerStatus" class="state-indicator" :data-tone="headerStatus.tone">{{ headerStatus.text }}</span>
          <span class="session-context">{{ contextLabel }}</span>
        </div>
      </div>
      <ControlBar
        :control="store.control"
        :busy="store.wsState !== 'attached' || noticeLevel === 'fatal' || store.changingControl || (!running && store.control.state !== 'you')"
        :webplane-hint="webplaneControlHintVisible ? webplaneControlHintDetail : null"
        @acquire="store.acquire()" @release="store.release()"
      />
      <button v-if="canShowTerminal || canStop" type="button" class="menu-btn" aria-label="更多操作" aria-haspopup="dialog" @click="openMenu">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
      </button>
    </header>

    <dialog ref="sheet" class="menu-panel" aria-labelledby="options-title" @click.self="closeMenu">
      <div class="sheet-body">
        <div class="sheet-head">
          <h2 id="options-title">会话选项</h2>
          <button type="button" class="sheet-close" aria-label="关闭会话选项" autofocus @click="closeMenu">×</button>
        </div>
        <template v-if="canShowTerminal && store.detail">
          <div class="session-info">
            <strong>{{ title }}</strong>
            <span v-if="store.detail.workdir">{{ store.detail.workdir }}</span>
            <span>{{ store.statusLayers.map(layer => layer.key === 'history' ? '历史' + layer.text : layer.text).join(' · ') }}</span>
          </div>
          <button class="menu-item" type="button" @click="showTerminal(!inTerminal)">
            {{ inTerminal ? '返回会话网页' : '打开远程终端' }}
          </button>
        </template>
        <button v-if="canStop" type="button"
          class="menu-item menu-item--danger" @click="closeMenu(); stopConfirmOpen = true">停止运行</button>
      </div>
    </dialog>

    <div v-if="noticeLevel !== 'fatal' && store.controlNotice" class="banner" :class="store.controlNotice.kind === 'conflict' ? 'banner--danger' : 'banner--warning'" role="status"
      data-testid="control-notice" data-e="e06" :data-kind="store.controlNotice.kind" :data-control-state="store.controlNotice.controlState">
      <span class="banner-body">{{ store.controlNotice.text }}</span>
      <button type="button" class="banner-action" aria-label="关闭提示" @click="store.controlNotice = null">关闭</button>
    </div>

    <!-- E-07 ContinuityBanner（design §7：ControlBar 之后；P0/P1 压制时隐藏） -->
    <ContinuityBanner
      v-if="store.recoveryEpisode && noticeLevel === 'recovery'"
      :episode="store.recoveryEpisode"
      :show-gap="false"
      @dismiss="store.dismissRecovery()"
    />

    <!-- 加载/错误/降级横幅 -->
    <div v-if="store.loading" class="banner banner--neutral" role="status">正在加载会话…</div>
    <div v-else-if="store.loadError" class="banner banner--danger" role="alert">
      <div class="banner-body">
        <strong>{{ store.loadError.title }}</strong>
        <span>{{ store.loadError.guidance }}</span>
        <span class="banner-code">{{ store.loadError.code }}</span>
      </div>
      <button type="button" class="banner-action" @click="store.open(sessionId)">重试</button>
    </div>
    <!-- M3-008：P3/P1 横幅按 noticeLevel 互斥（design §7 冻结优先级）；
         高压级在位时压制，dismiss 后若状态仍有效则自然恢复。 -->
    <div v-if="noticeLevel === 'degraded' && store.degradedNotice" class="banner banner--warning" role="status">
      <div class="banner-body"><span>{{ store.degradedNotice }}</span></div>
      <button type="button" class="banner-action" @click="store.dismissDegraded()">知道了</button>
    </div>
    <div v-if="noticeLevel === 'error' && store.lastError" class="banner banner--danger" role="alert">
      <div class="banner-body">
        <span>{{ store.lastError.message }}</span>
        <span class="banner-code">{{ store.lastError.code }}</span>
      </div>
      <button type="button" class="banner-action" @click="store.dismissError()">关闭</button>
    </div>
    <div v-if="store.sessionState === 'removed'" class="banner banner--danger" role="alert">
      <div class="banner-body"><strong>会话已被移除</strong><span>它不再存在，请返回大厅。</span></div>
      <button type="button" class="banner-action" @click="router.replace({ name: 'lobby' })">返回大厅</button>
    </div>
    <!-- P0 terminal fatal（design §7：terminal 覆盖恢复条，不再显示「已恢复」） -->
    <div v-if="store.wsState === 'closed' && store.terminalReason" class="banner banner--danger" role="alert" data-testid="terminal-banner">
      <div class="banner-body"><strong>连接已终止</strong><span>{{ store.terminalReason }}</span></div>
      <button type="button" class="banner-action" @click="router.replace({ name: 'lobby' })">返回大厅</button>
    </div>

    <template v-if="store.detail && !store.authLost && !store.loadError && store.sessionState !== 'removed'">
      <WebPlaneView
        v-show="!inTerminal"
        v-if="webuiUrl" :key="sessionId" :url="webuiUrl" :session-id="sessionId"
        :ended="ended" :active="!inTerminal" @retry="refreshWebUI"
      >
        <button v-if="AndroidTerminal" type="button" class="fallback-btn" @click="showTerminal(true)">打开远程终端</button>
      </WebPlaneView>
      <AndroidTerminal v-if="inTerminal && AndroidTerminal" :key="'terminal-' + sessionId" @web="showTerminal(false)" />
      <div v-else-if="!webuiUrl && ended" class="webplane-unavailable-card" role="status" data-testid="webplane-ended">
        <strong>会话已结束</strong>
        <button type="button" class="fallback-btn" @click="router.replace({ name: 'lobby' })">返回大厅</button>
        <button v-if="AndroidTerminal" type="button" class="fallback-btn" @click="showTerminal(true)">查看终端输出</button>
      </div>
      <div v-else-if="!webuiUrl && webuiState === 'probing'" class="webplane-probing" role="status" data-testid="webplane-probing">
        <div class="webplane-spinner" aria-hidden="true" />
        <span>正在连接会话网页…</span>
        <button v-if="AndroidTerminal" type="button" class="fallback-btn" @click="showTerminal(true)">打开远程终端</button>
      </div>
      <div v-else-if="!webuiUrl" class="webplane-unavailable-card" role="status" data-testid="webplane-unavailable">
        <strong>会话网页暂不可用</strong>
        <span v-if="store.detail.cliType === 'pi'">请确认桌面端已为此会话加载 amagi-pi 插件。</span>
        <span v-else-if="store.detail.cliType === 'claudecode'">请确认桌面端已为此会话启用 Claude Code Web 视图。</span>
        <button type="button" class="fallback-btn" @click="refreshWebUI">重新连接</button>
        <button v-if="AndroidTerminal" type="button" class="fallback-btn" @click="showTerminal(true)">打开远程终端</button>
      </div>
    </template>

    <!-- 停止运行确认（PG-06 复用 M2-B ConfirmDialog） -->
    <ConfirmDialog
      v-if="stopConfirmOpen"
      title="停止运行"
      verb="停止运行"
      :consequences="['会话进程将被停止', '进行中的输出会中断', '会话保留，可稍后重启']"
      :submitting="store.stopping"
      @confirm="confirmStop"
      @cancel="stopConfirmOpen = false"
    />
  </div>
</template>

<style>
/* 浏览器保留深色工作区。Android 明亮主题下让标题栏与会话网页同步。 */
:root:not([data-android][data-theme="light"]):has(.workspace-page) {
  /* The sandboxed pages supply their own dark palette and transparent canvas.
     Chromium requires matching document color schemes for that transparency. */
  color-scheme: normal;
  --VT-canvas: #0c0d0f;
  --VT-surface: #202124;
  --VT-surface-raised: #2a2c30;
  --VT-border: #373a3e;
  --VT-border-strong: #797d84;
  --VT-text: #f1f2f3;
  --VT-text-secondary: #a6aab1;
  --VT-text-disabled: #858990;
  --VT-secondary: var(--VT-text-secondary);
  --VT-gap: var(--VT-text-secondary);
  --VT-accent: #ffb395;
  --VT-accent-strong: #ffc2a9;
  --VT-on-accent: #231a16;
  --VT-success: #86d2a3;
  --VT-warning: #e8bb7a;
  --VT-danger: #ff9995;
  --VT-control: #8ad8ff;
}
</style>

<style scoped>
.workspace-page {
  display: flex;
  flex-direction: column;
  /* The outer shell owns the visible viewport; the iframe gets only the
     space remaining below the header and notices. */
  height: 100%;
  min-width: 0;
  background: var(--VT-canvas);
  color: var(--VT-text);
}

.workspace-header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: calc(6px + env(safe-area-inset-top, 0px)) calc(12px + env(safe-area-inset-right, 0px)) 6px calc(12px + env(safe-area-inset-left, 0px));
}
.heading { flex: 1; min-width: 0; }
.workspace-title, .session-context, .state-indicator {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.workspace-title { font-size: 16px; font-weight: 650; line-height: 1.4; }
.session-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 18px;
  color: var(--VT-text-secondary);
  font-size: 12px;
}
.session-meta { overflow: hidden; }
.session-meta > span { white-space: nowrap; }
.session-context { flex: 1; min-width: 0; }
.state-indicator { min-width: 0; max-width: 75%; }
.state-indicator[data-tone="warning"] { color: var(--VT-warning); }
.state-indicator[data-tone="danger"] { color: var(--VT-danger); }
.state-indicator + .session-context:not(:empty)::before { content: '· '; }

.back-btn, .menu-btn, .sheet-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--VT-border);
  background: var(--VT-surface);
  color: var(--VT-text);
  cursor: pointer;
}
.menu-panel {
  min-height: 44px;
  position: fixed;
  inset: auto 0 var(--vv-bottom, 0px);
  padding: 0;
  margin: 0 auto;
  width: min(100%, 480px);
  max-width: 100%;
  max-height: min(85vh, calc(var(--vvh, 100vh) - 12px));
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--VT-border);
  border-radius: 24px 24px 0 0;
  color: var(--VT-text);
  background: var(--VT-surface);
}
.menu-panel::backdrop { background: rgb(0 0 0 / 58%); }
.sheet-body {
  padding: 4px max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
}
.sheet-body::before {
  display: block;
  content: '';
  margin: 4px auto;
  width: 36px;
  height: 4px;
  border-radius: 4px;
  background: var(--VT-border-strong);
}
.sheet-head { display: flex; align-items: center; justify-content: space-between; }
:global(html[data-compact-viewport] .workspace-header) {
  padding-block: env(safe-area-inset-top, 0px) 0;
}
:global(html[data-compact-viewport] .workspace-page .banner) {
  max-height: calc(var(--vvh) * 0.24);
  overflow: auto;
  align-items: safe center;
  margin-block: 2px;
  padding-block: 2px;
}
.sheet-head h2 { font-size: 17px; }
.sheet-close { background: transparent; border: 0; font-size: 24px; }
.session-info {
  display: grid;
  gap: 6px;
  margin: 8px 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--VT-canvas);
  color: var(--VT-text-secondary);
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.55;
}
.session-info strong { color: var(--VT-text); font-size: 15px; }
.menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 44px;
  padding: 8px 14px;
  border: 0;
  background: transparent;
  color: var(--VT-text);
  text-align: left;
  cursor: pointer;
}
.menu-item + .menu-item { border-top: 1px solid var(--VT-border); }
.menu-item--danger { color: var(--VT-danger); }
.menu-item::after { content: '›'; color: var(--VT-text-secondary); }
.menu-item:focus-visible { outline-offset: -3px; }
.banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px 12px;
  /* M4-A safe-area：横屏下横幅不贴刘海边 */
  margin-left: calc(12px + env(safe-area-inset-left, 0px));
  margin-right: calc(12px + env(safe-area-inset-right, 0px));
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.5;
}

.banner--neutral {
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  color: var(--VT-text-secondary);
}

.banner--warning {
  background: var(--VT-surface);
  border: 1px solid var(--VT-warning);
  border-left: 4px solid var(--VT-warning);
  color: var(--VT-text);
}

.banner--danger {
  background: var(--VT-surface);
  border: 1px solid var(--VT-danger);
  border-left: 4px solid var(--VT-danger);
  color: var(--VT-text);
}

.banner-body {
  overflow-wrap: anywhere;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.banner-code {
  font-size: 11px;
  color: var(--VT-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.banner-action {
  flex-shrink: 0;
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border: 1px solid var(--VT-border-strong);
  border-radius: 8px;
  background: transparent;
  color: var(--VT-text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.banner-action:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.webplane-probing {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--VT-surface);
  color: var(--VT-text-secondary);
  font-size: 14px;
  padding: 24px 16px;
  text-align: center;
}

.webplane-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--VT-border);
  border-top-color: var(--VT-accent);
  border-radius: 50%;
  animation: plane-spin 0.8s linear infinite;
}

@keyframes plane-spin {
  to {
    transform: rotate(360deg);
  }
}

.webplane-unavailable-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--VT-surface);
  color: var(--VT-text);
  padding: 24px 16px;
  text-align: center;
}

.webplane-unavailable-card > strong {
  font-size: 16px;
  color: var(--VT-text);
}

.webplane-unavailable-card, .webplane-probing {
  overflow-y: auto;
  justify-content: safe center;
}

.webplane-unavailable-card > span {
  font-size: 13px;
  color: var(--VT-text-secondary);
  max-width: 280px;
}

.fallback-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 8px;
  border: 1px solid var(--VT-border-strong);
  background: var(--VT-surface-raised);
  color: var(--VT-text);
  cursor: pointer;
  touch-action: manipulation;
}

.fallback-btn:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

@media (max-width: 260px) {
  .workspace-header { gap: 2px; padding-inline: 2px; }
}
</style>
