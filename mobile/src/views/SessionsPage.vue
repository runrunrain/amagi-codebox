<script setup lang="ts">
/**
 * SessionsPage — PG-02 会话大厅（#/lobby，M2-B）
 * ---------------------------------------------------------------------------
 * 权威依据：Task Contract M2-B；P5 §PG-02/§PG-06（经 Task Contract 内联条款
 * 与同系报告转述）；design §5.2 端点语义 / §8.1-§8.3 错误分类。
 *
 * 组成：
 *   · StatusBar 五层芯片（连接/授权/会话/控制/历史；全正常可折叠，异常自动展开）；
 *   · CLI 启动器（五类 CLI；available=false 禁用+原因；失败 AC-25 分类）；
 *   · 会话卡片列表（名称/CLI/状态/控制者投影/最后活动；overflow 危险菜单）；
 *   · 空态 / 错误态（分类+重试）/ 冲突态（控制权反馈，不静默覆盖）；
 *   · PG-06 危险操作确认流（ConfirmDialog：动词化按钮/后果/不可逆/焦点圈闭/
 *     Esc/提交态防连点）；成功后回执；
 *   · 观察者语义：无控制权写操作禁用并说明原因；
 *   · 点卡片进入相应工作区。
 * 凭据：Cookie 唯一凭据载体；本页不展示、不存储任何凭据材料。
 * ---------------------------------------------------------------------------
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { client } from '../lib/android';
import { type CreateSessionRequest, type SessionSummary } from '../lib/contract';
import { useAuthStore } from '../stores/auth';
import { cliLabel, useLobbyStore, type DangerousOperation } from '../stores/lobby';
import StatusBar, { type StatusLayer } from '../components/lobby/StatusBar.vue';
import CliLauncher from '../components/lobby/CliLauncher.vue';
import SessionCard from '../components/lobby/SessionCard.vue';
import ConfirmDialog from '../components/lobby/ConfirmDialog.vue';

const router = useRouter();
const auth = useAuthStore();
const lobby = useLobbyStore();
const serverAddress = window.location.host;
const launcher = ref<InstanceType<typeof CliLauncher> | null>(null);
const statusBar = ref<InstanceType<typeof StatusBar> | null>(null);
const feedback = ref<HTMLElement | null>(null);
const launchFeedback = ref<HTMLElement | null>(null);
const busySession = ref<string | null>(null);
const query = ref('');
const searchOpen = ref(false);
const searchInput = ref<HTMLInputElement | null>(null);
const searchButton = ref<HTMLButtonElement | null>(null);
const filter = ref<'all' | 'running' | 'inactive' | 'mine' | 'free' | 'occupied'>('all');
// The host may return multiple same-tool sessions for one project. Keep their
// local numbers stable when a newer session appears above them or a filter changes.
const ordinals = ref(new Map<string, number>());
watch(() => lobby.sessions, (sessions) => {
  const groups = new Map<string, SessionSummary[]>();
  for (const session of sessions) {
    const group = groups.get(session.title) ?? [];
    group.push(session);
    groups.set(session.title, group);
  }
  const next = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    let max = 0;
    for (const item of group) max = Math.max(max, ordinals.value.get(item.id) ?? 0);
    for (const item of group.reverse()) next.set(item.id, ordinals.value.get(item.id) ?? ++max);
  }
  ordinals.value = next;
  if (!sessions.length) clearFilters();
  if (!sessions.some(({ id }) => id === lobby.createdSessionId)) lobby.createdSessionId = null;
});
const visibleSessions = computed(() => {
  const words = query.value.toLowerCase().trim().split(/\s+/);
  return lobby.sessions.filter((session) => {
    const { control, state, title, cliType } = session;
    if (filter.value === 'running' && state !== 'running') return false;
    if (filter.value === 'inactive' && state === 'running') return false;
    if (filter.value === 'mine' && control.state !== 'you') return false;
    if (filter.value === 'free' && control.state !== 'none') return false;
    if (filter.value === 'occupied' && control.state !== 'other' && control.state !== 'desktop') return false;
    const label = [title, cliLabel(cliType), cliType, control.deviceName].join(' ').toLowerCase();
    return words.every((word) => label.includes(word));
  });
});

function clearFilters() {
  query.value = '';
  searchOpen.value = false;
  filter.value = 'all';
}

async function toggleSearch() {
  searchOpen.value = !searchOpen.value;
  if (!searchOpen.value) query.value = '';
  await nextTick();
  (searchOpen.value ? searchInput.value : searchButton.value)?.focus();
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  if (launcher.value?.closeSettings()) {
    event.preventDefault();
  } else if (searchOpen.value) {
    event.preventDefault();
    void toggleSearch();
  } else if (statusBar.value?.closeDetails()) {
    event.preventDefault();
  }
}

function onVisibilityChange() {
  if (!document.hidden && !lobby.loading && lobby.launching === null) {
    if (lobby.host) void lobby.refreshHostSummary();
    else void lobby.load();
  }
}

// 整页重开会丢失 Pinia 内存态。复用大厅首个受保护的摘要请求验证 Cookie，
// 未验证前不显示已配对，也不依赖 localStorage 中的设备名称。
watch(() => lobby.host, host => {
  if (host && !lobby.authLost) auth.applyAuthorized(host);
});
onMounted(async () => {
  if (auth.status !== 'paired' && auth.status !== 'unknown') {
    await router.replace({ name: 'connect' });
    return;
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onVisibilityChange);
  document.addEventListener('keydown', onEscape);
  await lobby.load();
  if (disposed) return;
  const tick = async () => {
    if (disposed) return;
    if (!document.hidden && !lobby.loading && lobby.launching === null && !busySession.value) {
      // A failed first summary needs a full retry, otherwise the launcher
      // stays missing even after the session list starts loading again.
      if (lobby.host) await lobby.refreshSessions();
      else await lobby.load();
    }
    if (!disposed) refreshTimer = window.setTimeout(tick, 3000);
  };
  refreshTimer = window.setTimeout(tick, 3000);
});

let disposed = false;
let refreshTimer: number | null = null;
onBeforeUnmount(() => {
  disposed = true;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('online', onVisibilityChange);
  document.removeEventListener('keydown', onEscape);
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  lobby.leave();
});

// 授权失效（auth.* 401 于任何大厅请求）：清态踢回 PG-01。
watch(
  () => lobby.authLost,
  async (lost) => {
    if (lost === null) return;
    if (lost === 'expired' && auth.status === 'unknown' && !auth.hasDeviceProjection) {
      await router.replace({ name: 'connect' });
      return;
    }
    auth.invalidateAuthorization(lost === 'revoked' ? 'revoked' : 'expired');
    await router.replace({ name: 'connect', query: { reason: lost } });
  },
);

// M3-006 T1（design §6：T1=列表成功/空态/可操作错误态完成渲染）：
// loading true→false 后下一渲染 tick 打 T1——此时成功列表/空态/分类错误+重试
// 三分支之一已进 DOM。auth 失效踢回 PG-01 不是列表可交互终态，不打 T1
// （该导航无 T 样本，recorder 随下次 load 丢弃，fail-closed）。
watch(
  () => lobby.loading,
  async (loading, prev) => {
    if (prev !== true || loading !== false) return;
    await nextTick();
    if (lobby.authLost !== null) return;
    lobby.markListTimingT1();
  },
);

// --- 五层状态投影 ---
const layers = computed<StatusLayer[]>(() => {
  const err = lobby.loadError;
  const connectionLayer: StatusLayer =
    lobby.loading || !lobby.loaded
      ? { key: 'connection', label: '连接', text: '检查中', tone: 'neutral' }
      : err?.kind === 'connection'
      ? { key: 'connection', label: '连接', text: '异常', tone: 'danger', detail: err.guidance }
      : { key: 'connection', label: '连接', text: '正常', tone: 'ok' };
  const authLayer: StatusLayer = auth.isPaired
    ? { key: 'auth', label: '授权', text: '已配对', tone: 'ok' }
    : { key: 'auth', label: '授权', text: lobby.loading ? '验证中' : '待验证', tone: 'neutral' };
  const sessionLayer: StatusLayer =
    err !== null && err.kind !== 'connection'
      ? { key: 'session', label: '会话', text: '列表不可用', tone: 'warning', detail: err.guidance }
      : lobby.sessions.length === 0
        ? { key: 'session', label: '会话', text: '无会话', tone: 'neutral' }
        : {
            key: 'session',
            label: '会话',
            text: `${lobby.sessions.length} 个（${lobby.runningCount} 运行中）`,
            tone: lobby.runningCount > 0 ? 'ok' : 'neutral',
          };
  const controlLayer: StatusLayer =
    lobby.controlledCount > 0
      ? { key: 'control', label: '控制', text: `你控制 ${lobby.controlledCount} 个`, tone: 'ok' }
      : { key: 'control', label: '控制', text: '观察中', tone: 'neutral' };
  const historyLayer: StatusLayer = {
    key: 'history',
    label: '历史',
    text: '附着后可见',
    tone: 'neutral',
    detail: '打开会话后可查看桌面端提供的历史记录。',
  };
  return [connectionLayer, authLayer, sessionLayer, controlLayer, historyLayer];
});

// --- 启动器 ---
async function onLaunch(req: CreateSessionRequest) {
  const launched = await lobby.launch(req);
  if (disposed) return;
  if (launched) {
    clearFilters();
    launcher.value?.closeSettings();
  }
  await nextTick();
  launchFeedback.value?.scrollIntoView?.({ block: 'nearest' });
}

// --- PG-06 危险操作确认流 ---
interface PendingOperation {
  operation: DangerousOperation;
  session: SessionSummary;
}

const pendingOperation = ref<PendingOperation | null>(null);
const operationSubmitting = ref(false);

const OPERATION_COPY: Record<
  DangerousOperation,
  { title: (t: string) => string; verb: string; consequences: string[]; irreversible: boolean }
> = {
  stop: {
    title: (t) => `停止会话「${t}」？`,
    verb: '停止会话',
    consequences: ['会话进程将被终止，未完成的交互会被中断。', '停止后该会话卡片会自动从大厅清理。'],
    irreversible: false,
  },
  restart: {
    title: (t) => `重启会话「${t}」？`,
    verb: '重启会话',
    consequences: ['当前运行状态会被中断，随后在相同配置下重新启动。', '会话标识保持不变，此前的终端记录保留在回放窗口内。'],
    irreversible: false,
  },
  remove: {
    title: (t) => `移除会话「${t}」？`,
    verb: '移除会话',
    consequences: ['会话会被终止并从列表中删除。', '该会话的终端输出记录将一并删除。'],
    irreversible: true,
  },
};

const pendingCopy = computed(() => (pendingOperation.value ? OPERATION_COPY[pendingOperation.value.operation] : null));

function requestOperation(operation: DangerousOperation, session: SessionSummary) {
  const ordinal = ordinals.value.get(session.id);
  pendingOperation.value = {
    operation,
    session: ordinal ? { ...session, title: session.title + ' #' + ordinal } : session,
  };
}

function cancelOperation() {
  if (operationSubmitting.value) return;
  pendingOperation.value = null;
}

async function confirmOperation() {
  const pending = pendingOperation.value;
  if (pending === null || operationSubmitting.value) return; // 防连点
  operationSubmitting.value = true;
  busySession.value = pending.session.id;
  try {
    await lobby.runDangerousOperation(pending.operation, pending.session);
  } finally {
    operationSubmitting.value = false;
    busySession.value = null;
    pendingOperation.value = null;
    await nextTick();
    feedback.value?.scrollIntoView?.({ block: 'nearest' });
  }
}

// --- 控制权操作 ---
async function changeControl(session: SessionSummary, action: 'acquire' | 'release') {
  if (busySession.value !== null) return;
  busySession.value = session.id;
  try {
    const success = await lobby[action](session);
    if (!success) {
      await nextTick();
      feedback.value?.scrollIntoView?.({ block: 'nearest' });
    }
  } finally {
    busySession.value = null;
  }
}

// --- 导航：大厅 → 工作区 ---
function openWorkspace(session: SessionSummary) {
  router.push({ name: 'workspace', params: { sessionId: session.id } });
}
</script>

<template>
  <div class="lobby-page">
    <header class="lobby-header">
      <div class="lobby-heading">
        <h1 class="lobby-title">会话大厅</h1>
        <p class="lobby-host-line" :title="serverAddress">
          <template v-if="client.label">{{ client.label }} · </template>
          {{ serverAddress }}
          <template v-if="auth.device"> · {{ auth.device.name }}</template>
          <template v-if="lobby.host"> · {{ lobby.host.serverVersion }}</template>
        </p>
      </div>
      <button
        type="button"
        class="refresh-btn"
        :disabled="lobby.loading || lobby.launching !== null"
        aria-label="刷新会话列表"
        @click="lobby.load()"
      >
        <svg width="20" height="20" :class="{ spinning: lobby.loading }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
      </button>
      <button type="button" class="settings-btn" aria-label="设置" @click="router.push('/settings')">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m9.5 2-.6 2.5-1.6.9-2.5-.7-2.6 4.5 1.9 1.7v2.2l-1.9 1.7 2.6 4.5 2.5-.7 1.6.9.6 2.5h5l.6-2.5 1.6-.9 2.5.7 2.6-4.5-1.9-1.7v-2.2l1.9-1.7-2.6-4.5-2.5.7-1.6-.9-.6-2.5z"/>
          <circle cx="12" cy="12" r="3.4"/>
        </svg>
      </button>
    </header>

    <StatusBar ref="statusBar" :layers="layers" compact />

    <div class="lobby-main">
      <div ref="feedback" class="feedback">
        <div v-if="lobby.lastReceipt" class="receipt" role="status">
          <div>
            <p class="receipt-text">{{ lobby.lastReceipt.resultText }}会话「{{ lobby.lastReceipt.sessionTitle }}」。</p>
            <p class="receipt-note">可返回会话列表查看最新状态。</p>
          </div>
          <button type="button" class="receipt-dismiss" aria-label="关闭回执" @click="lobby.dismissReceipt()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div v-if="lobby.operationError" class="launch-error" role="alert">
          <div class="launch-error-main">
            <p class="launch-error-title">{{ lobby.operationError.title }}</p>
            <p class="launch-error-detail">{{ lobby.operationError.detail }}</p>
            <p class="launch-error-guidance">{{ lobby.operationError.guidance }}</p>
          </div>
          <button type="button" class="receipt-dismiss" aria-label="关闭操作错误" @click="lobby.dismissOperationError()">×</button>
        </div>
        <div v-if="lobby.loadError && lobby.sessions.length > 0" class="lobby-error-card" role="alert">
          <p class="error-title">列表更新失败，当前显示上次成功的数据</p><p class="error-guidance">{{ lobby.loadError.guidance }}</p>
          <button class="btn-secondary" :disabled="lobby.loading" @click="lobby.load()">重试</button>
        </div>

        <!-- 控制权冲突反馈（不静默覆盖） -->
        <div v-if="lobby.controlConflict" class="conflict-banner" role="alert">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <p class="conflict-text">{{ lobby.controlConflict.message }}</p>
          <button type="button" class="receipt-dismiss" aria-label="关闭提示" @click="lobby.dismissConflict()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <!-- CLI 启动器 -->
      <CliLauncher
        v-if="lobby.loaded && lobby.host"
        ref="launcher"
        :availability="lobby.cliAvailability"
        :settings="lobby.host.launchSettings"
        :launching="lobby.launching"
        :refreshing-settings="lobby.refreshingHost"
        :sync-error="lobby.hostSyncError"
        @launch="onLaunch"
        @refresh-settings="lobby.refreshHostSummary()"
      />

      <!-- 启动失败分类（AC-25：四类文案，不笼统失败） -->
      <div v-if="lobby.launchError" ref="launchFeedback" class="launch-error" role="alert">
        <div class="launch-error-main">
          <p class="launch-error-title">{{ lobby.launchError.title }}</p>
          <p class="launch-error-detail">{{ lobby.launchError.detail }}</p>
          <p class="launch-error-guidance">{{ lobby.launchError.guidance }}</p>
          <p class="launch-error-code">错误码 {{ lobby.launchError.code }}</p>
        </div>
        <button type="button" class="receipt-dismiss" aria-label="关闭错误提示" @click="lobby.dismissLaunchError()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
      <div v-else-if="lobby.createdSessionId" ref="launchFeedback" class="launch-success" role="status">
        <span>新会话已启动</span>
        <button
          type="button"
          class="open-created"
          @click="router.push({ name: 'workspace', params: { sessionId: lobby.createdSessionId } })"
        >
          打开会话
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 12h16m-6-6 6 6-6 6"/>
          </svg>
        </button>
        <button type="button" class="receipt-dismiss" aria-label="关闭启动提示" @click="lobby.createdSessionId = null">×</button>
      </div>

      <!-- 加载骨架（初次） -->
      <div v-if="!lobby.loaded" class="loading-skeleton" role="status" aria-label="正在加载会话列表">
        <div v-for="i in 3" :key="i" class="skeleton-card">
          <div class="skeleton-line skeleton-line--title"></div>
          <div class="skeleton-line skeleton-line--meta"></div>
          <div class="skeleton-line skeleton-line--short"></div>
        </div>
      </div>

      <template v-else>
        <!-- 错误态：分类 + 重试（列表不可用但页面保留可操作面） -->
        <div v-if="lobby.loadError && lobby.sessions.length === 0" class="lobby-error-card" role="alert">
          <p class="error-title">{{ lobby.loadError.title }}</p>
          <p class="error-guidance">{{ lobby.loadError.guidance }}</p>
          <p class="error-code">错误码 {{ lobby.loadError.code }}</p>
          <button type="button" class="btn-secondary" :disabled="lobby.loading" @click="lobby.load()">
            重试
          </button>
        </div>

        <!-- 空态：图标 + 说明 + 主操作 -->
        <div v-else-if="lobby.sessions.length === 0" class="empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
              <path d="M7 8l3 3-3 3" />
              <line x1="13" y1="14" x2="17" y2="14" />
            </svg>
          </div>
          <p class="empty-title">当前没有打开的会话</p>
          <p class="empty-desc">从上方选择工具启动会话，或在电脑上打开会话。列表会自动更新。</p>
        </div>

        <!-- 会话卡片列表 -->
        <section v-else class="session-list" aria-label="会话列表">
          <div class="list-tools">
            <h2>当前会话 <span aria-live="polite">{{ visibleSessions.length }}<template v-if="filter !== 'all' || query.trim()"> / {{ lobby.sessions.length }}</template></span></h2>
            <select v-model="filter" class="list-filter" aria-label="筛选会话状态" :class="{ filtered: filter !== 'all' }">
              <option value="all">全部状态</option>
              <option value="running">运行中</option>
              <option value="inactive">未运行</option>
              <option value="mine">我在控制</option>
              <option value="free">无人控制</option>
              <option value="occupied">他人控制</option>
            </select>
            <button
              ref="searchButton"
              type="button"
              class="search-btn"
              :aria-expanded="searchOpen"
              :aria-label="searchOpen ? '关闭搜索' : '搜索会话'"
              @click="toggleSearch"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path v-if="searchOpen" d="M5 5l14 14M19 5 5 19" />
                <template v-else><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" /></template>
              </svg>
            </button>
          </div>
          <input
            v-if="searchOpen"
            ref="searchInput"
            v-model="query"
            class="session-search"
            type="search"
            aria-label="搜索会话"
            placeholder="搜索名称、工具或控制设备"
            autocomplete="off"
            enterkeyhint="search"
            @keydown.enter="searchInput?.blur()"
          />
          <div v-if="!visibleSessions.length" class="no-match" role="status">
            <span>没有符合条件的会话</span>
            <button type="button" class="btn-secondary" @click="clearFilters">清除筛选</button>
          </div>
          <div v-else class="session-grid">
            <SessionCard
              v-for="session in visibleSessions"
              :key="session.id"
              :session="session"
              :ordinal="ordinals.get(session.id)"
              :busy="busySession === session.id"
              :disabled="busySession !== null"
              :class="{ 'session-card--new': session.id === lobby.createdSessionId }"
              @open="openWorkspace"
              @acquire="changeControl(session, 'acquire')"
              @release="changeControl(session, 'release')"
              @stop="requestOperation('stop', session)"
              @restart="requestOperation('restart', session)"
              @remove="requestOperation('remove', session)"
            />
          </div>
        </section>
      </template>
    </div>

    <!-- PG-06 危险操作确认对话 -->
    <ConfirmDialog
      v-if="pendingOperation && pendingCopy"
      :title="pendingCopy.title(pendingOperation.session.title)"
      :verb="pendingCopy.verb"
      :consequences="pendingCopy.consequences"
      :irreversible="pendingCopy.irreversible"
      :submitting="operationSubmitting"
      @confirm="confirmOperation"
      @cancel="cancelOperation"
    />
  </div>
</template>

<style scoped>
.lobby-page {
  min-height: 100%;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  background: var(--VT-canvas);
  color: var(--VT-text);
  --page-gutter: clamp(14px, 4.5vw, 30px);
  /* M4-A safe-area：顶部刘海 + 横屏左右 + 底部 home 指示条 */
  padding-top: calc(16px + env(safe-area-inset-top, 0px));
  padding-left: calc(var(--page-gutter) + env(safe-area-inset-left, 0px));
  padding-right: calc(var(--page-gutter) + env(safe-area-inset-right, 0px));
  padding-bottom: calc(40px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-wrap: anywhere;
}

/* M4-A 横屏紧凑模式：矮视口压缩页头与间距，列表/启动器优先。 */
@media (orientation: landscape) and (max-height: 500px) {
  .lobby-page {
    gap: 10px;
    padding-top: calc(8px + env(safe-area-inset-top, 0px));
    padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  }
  .lobby-main {
    gap: 10px;
  }
  .lobby-title {
    font-size: 17px;
  }
  .empty-state {
    padding: 16px 24px 12px;
  }
}

.lobby-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.lobby-heading {
  min-width: 0;
  flex: 1;
}

.lobby-title {
  margin: 0;
  font-size: 25px;
  letter-spacing: -.5px;
  font-weight: 700;
}

.lobby-host-line {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--VT-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.refresh-btn, .settings-btn, .search-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid var(--VT-border);
  border-radius: 14px;
  background: var(--paper, var(--VT-surface));
  box-shadow: var(--shadow, none);
  color: var(--VT-text);
  cursor: pointer;
  flex-shrink: 0;
}

.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(1turn); } }

.refresh-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.refresh-btn:focus-visible, .settings-btn:focus-visible, .search-btn:focus-visible,
.session-search:focus-visible, .list-filter:focus-visible, .open-created:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.lobby-main, .feedback {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.feedback:empty { display: none; }

.launch-success {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 4px 4px 4px 14px;
  font-size: 14px;
  font-weight: 600;
  color: var(--VT-success);
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-radius: 12px;
}

.launch-success .receipt-dismiss { margin: 0; font-size: 20px; }

.open-created {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  padding: 0 10px;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--VT-accent-strong);
  font: inherit;
  cursor: pointer;
}

/* 回执 */
.receipt {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-left: 4px solid var(--VT-success);
  border-radius: 10px;
}

.receipt-text {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--VT-text);
}

.receipt-note {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--VT-text-secondary);
  line-height: 1.5;
}

.receipt-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin: -12px -10px 0 auto;
  border: none;
  background: transparent;
  color: var(--VT-text-secondary);
  cursor: pointer;
  flex-shrink: 0;
  border-radius: 8px;
}

.receipt-dismiss:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

/* 冲突反馈 */
.conflict-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-left: 4px solid var(--VT-warning);
  border-radius: 10px;
  color: var(--VT-warning);
}

.conflict-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--VT-text);
}

/* 启动失败分类 */
.launch-error {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-left: 4px solid var(--VT-danger);
  border-radius: 10px;
}

.launch-error-main {
  flex: 1;
  min-width: 0;
}

.launch-error-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--VT-text);
}

.launch-error-detail {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--VT-text);
  line-height: 1.5;
}

.launch-error-guidance {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--VT-text-secondary);
  line-height: 1.5;
}

.launch-error-code,
.error-code {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--VT-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* 骨架 */
.loading-skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skeleton-card {
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skeleton-line {
  height: 14px;
  border-radius: 4px;
  background: var(--VT-surface-raised);
}

.skeleton-line--title { width: 40%; height: 18px; }
.skeleton-line--meta { width: 65%; }
.skeleton-line--short { width: 35%; }

/* 错误态 */
.lobby-error-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-left: 4px solid var(--VT-danger);
  border-radius: 10px;
}

.error-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--VT-text);
}

.error-guidance {
  margin: 0;
  font-size: 13px;
  color: var(--VT-text-secondary);
  line-height: 1.5;
}

/* 空态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 40px 24px 32px;
  text-align: center;
}

.empty-icon {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--VT-surface);
  border: 1px solid var(--VT-border);
  border-radius: 16px;
  color: var(--VT-accent-strong);
}

.empty-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--VT-text);
}

.empty-desc {
  margin: 0;
  font-size: 13px;
  color: var(--VT-text-secondary);
  line-height: 1.6;
  max-width: 280px;
}

.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid var(--VT-border-strong);
  border-radius: 8px;
  background: transparent;
  color: var(--VT-text);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  align-self: flex-start;
}

.btn-secondary:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

/* 会话列表 */
.session-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.session-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
}

.session-card--new {
  border-color: var(--VT-accent);
}

.list-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.list-tools h2 {
  flex: 1;
  font-size: 16px;
  font-weight: 700;
}

.list-tools h2 span {
  margin-left: 4px;
  font-size: 14px;
  color: var(--VT-text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.list-filter {
  min-height: 44px;
  min-width: 92px;
  max-width: 44%;
  padding: 0 6px;
  border: 0;
  background: transparent;
  font-size: 14px;
  font-weight: 600;
  color: var(--VT-text-secondary);
  cursor: pointer;
}
.list-filter option { background: var(--VT-canvas); color: var(--VT-text); }

.list-filter.filtered,
.search-btn[aria-expanded='true'] {
  color: var(--VT-accent-strong);
}

.session-search {
  width: 100%;
  min-height: 46px;
  padding: 0 12px;
  color: var(--VT-text);
  background: var(--VT-canvas);
  border: 1px solid var(--VT-border-strong);
  border-radius: 12px;
  font-size: 16px;
}

.session-search::placeholder { color: var(--VT-text-secondary); }
.no-match {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 26px 0;
  font-size: 14px;
  color: var(--VT-text-secondary);
}
.no-match .btn-secondary { flex: none; padding: 0 12px; }

@media (hover: hover) {
  .refresh-btn:hover:not(:disabled), .search-btn:hover, .settings-btn:hover {
    background: var(--VT-surface-raised);
  }
  .btn-secondary:hover {
    background: var(--VT-surface-raised);
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-line {
    animation: none;
  }
}
</style>
