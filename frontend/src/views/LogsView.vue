<template>
  <section class="view-logs">
    <!-- Loading state -->
    <LoadingState v-if="loading" message="加载日志中..." />

    <!-- Error state -->
    <ErrorState
      v-else-if="error"
      :message="error"
      :on-retry="handleRetry"
    />

    <!-- Main content -->
    <template v-else>
    <PageHead title="系统日志" description="查看本次运行的操作与异常，点击详情展开完整内容" />

    <!-- RC1-6：远程模式提示条（系统日志为本机功能） -->
    <RemoteScopeBanner subject="系统日志" />

    <!-- Filters Card -->
    <ConfigCard>
      <div class="filter-row">
        <div class="filter-group">
          <label>级别</label>
          <select v-model="filterLevel" class="filter-select">
            <option value="">全部</option>
            <option value="issues">警告和错误</option>
            <option value="ERROR">ERROR</option>
            <option value="WARN">WARN</option>
            <option value="INFO">INFO</option>
            <option value="DEBUG">DEBUG</option>
          </select>
        </div>
        <div class="filter-group">
          <label>来源</label>
          <select v-model="filterSource" class="filter-select">
            <option value="">全部</option>
            <option v-for="s in sources" :key="s" :value="s">{{ sourceLabels[s] || s }}</option>
          </select>
        </div>
        <div class="filter-group flex-1">
          <label>搜索</label>
          <TextInput
            v-model="filterKeyword"
            placeholder="来源、会话 ID、消息或详情"
          />
        </div>
        <div class="filter-group">
          <label>条数</label>
          <select v-model="filterLimit" class="filter-select">
            <option :value="50">50</option>
            <option :value="100">100</option>
            <option :value="200">200</option>
            <option :value="500">500</option>
            <option :value="0">全部</option>
          </select>
        </div>
        <div class="filter-group">
          <label>&nbsp;</label>
          <label class="checkbox-label">
            <input type="checkbox" v-model="autoRefresh" />
            <span>自动刷新</span>
          </label>
        </div>
      </div>
      <div class="log-tools">
        <label class="checkbox-label">
          <input type="checkbox" v-model="hideRoutine" />
          隐藏正常同步与额度探测（{{ routineCount }}）
        </label>
        <AppButton variant="ghost" size="small" @click="resetFilters">重置筛选</AppButton>
        <AppButton variant="ghost" size="small" @click="handleRetry">刷新</AppButton>
      </div>
    </ConfigCard>

    <!-- Logs Table -->
    <ConfigCard>
      <div class="card-head">
        <h2>日志记录</h2>
        <div class="head-actions">
          <span v-if="atBackendCap" class="log-cap-hint" title="后端内存日志上限 2000 条，更早日志请查看下方日志文件">
            已达内存上限 2000 条
          </span>
          <span class="log-count">显示 {{ entries.length }} / 匹配 {{ matches.length }} 条</span>
          <AppButton variant="ghost" size="small" @click="handleExport(false)" :disabled="!matches.length">导出匹配</AppButton>
          <AppButton variant="ghost" size="small" @click="handleExport(true)">导出全部</AppButton>
          <AppButton variant="danger" size="small" @click="handleClear">清除</AppButton>
        </div>
      </div>

      <div v-if="entries.length === 0" class="empty-container">
        <EmptyState icon="" title="暂无日志" description="当前筛选条件下无日志记录" />
      </div>

      <div v-else class="log-table-wrapper">
        <table class="log-table">
          <thead>
            <tr>
              <th class="col-time">时间</th>
              <th class="col-level">级别</th>
              <th class="col-source">来源</th>
              <th class="col-message">消息</th>
              <th class="col-detail">详情</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in keyedEntries"
              :key="item.key"
              :class="['log-row', 'row-' + item.entry.level.toLowerCase()]"
            >
              <td class="col-time mono" :title="item.entry.time">{{ formatTime(item.entry.time) }}</td>
              <td class="col-level">
                <span :class="['level-badge', 'badge-' + item.entry.level.toLowerCase()]">
                  {{ item.entry.level }}
                </span>
              </td>
              <td class="col-source" :title="item.entry.source">{{ sourceLabels[item.entry.source] || item.entry.source }}</td>
              <td class="col-message">{{ item.entry.message }}</td>
              <td class="col-detail mono">
                <details v-if="item.entry.detail">
                  <summary>{{ item.entry.detail }}</summary>
                  <div class="detail-body">{{ item.entry.time }} · {{ item.entry.source }}
{{ item.entry.detail }}</div>
                </details>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </ConfigCard>

    <!-- Log Files -->
    <ConfigCard>
      <div class="card-head">
        <h2>日志文件</h2>
      </div>

      <div v-if="logFiles.length === 0" class="empty-container">
        <EmptyState icon="" title="无日志文件" description="当前无持久化日志文件" />
      </div>

      <div v-else>
        <div class="file-list">
          <div
            v-for="f in logFiles"
            :key="f"
            class="file-item"
            :class="{ active: selectedFile === f }"
            @click="loadFileContent(f)"
          >
            <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
  <polyline points="14 2 14 8 20 8"/>
  <line x1="12" y1="18" x2="12" y2="12"/>
  <line x1="9" y1="15" x2="15" y2="15"/>
</svg>
            <span class="file-name">{{ f }}</span>
          </div>
        </div>

        <div v-if="fileContent" class="file-preview">
          <div class="file-preview-header">
            <span>{{ selectedFile }}</span>
            <AppButton variant="ghost" size="small" @click="fileContent = ''; selectedFile = ''">
              关闭
            </AppButton>
          </div>
          <pre class="file-content">{{ fileContent }}</pre>
        </div>
      </div>
    </ConfigCard>
    </template>

    <ConfirmDialog
      v-model:open="clearDialogOpen"
      title="清除内存日志"
      message="确定要清除内存中的日志吗？"
      danger
      confirm-text="清除"
      cancel-text="取消"
      @confirm="confirmClear"
      @cancel="clearDialogOpen = false"
    />
  </section>
</template>

<script setup lang="ts">
import { shallowRef, ref, onMounted, onUnmounted, watch, computed } from 'vue'
import PageHead from '../components/ui/PageHead.vue'
import RemoteScopeBanner from '../components/remote/RemoteScopeBanner.vue'
import ConfigCard from '../components/ui/ConfigCard.vue'
import TextInput from '../components/ui/TextInput.vue'
import AppButton from '../components/ui/AppButton.vue'
import EmptyState from '../components/ui/EmptyState.vue'
import LoadingState from '../components/ui/LoadingState.vue'
import ErrorState from '../components/ui/ErrorState.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { useToast } from '../composables/useToast'
import {
  GetLogs,
  GetLogFiles,
  GetLogFileContent,
  ClearLogs,
  ExportLogs,
} from '../../wailsjs/go/main/App'

import { filterLogs, isRoutineLog, sourceLabels, type LogEntry } from '../utils/logFilters'

const snapshot = shallowRef<LogEntry[]>([])
const sources = computed(() => [...new Set(snapshot.value.map(e => e.source))].sort())
const hideRoutine = ref(true)
const routineCount = computed(() => snapshot.value.filter(isRoutineLog).length)
const matches = computed(() => filterLogs(snapshot.value, filterLevel.value, filterSource.value, filterKeyword.value, hideRoutine.value))
const entries = computed(() => filterLimit.value ? matches.value.slice(0, filterLimit.value) : matches.value)
const logFiles = ref<string[]>([])
const fileContent = ref('')
const selectedFile = ref('')

// Loading and error states
const loading = ref(true)
const error = ref('')

const filterLevel = ref('')
const filterSource = ref('')
const filterKeyword = ref('')
const filterLimit = ref(100)
const autoRefresh = ref(true)

const { showSuccess, showError } = useToast()

let requestId = 0

// Retry function for ErrorState
const handleRetry = async () => {
  loading.value = true
  error.value = ''
  try {
    await Promise.all([refreshLogs(), refreshFiles()])
  } catch (err) {
    error.value = String(err)
  } finally {
    loading.value = false
  }
}

const refreshLogs = async () => {
  const id = ++requestId
  try {
    // 内存最多 2000 条。先筛选再截取，避免后台同步挤掉较早的错误。
    const rows = await GetLogs('', '', '', 0)
    if (id === requestId) snapshot.value = rows || []
  } catch (err) {
    if (id === requestId) error.value = String(err)
  }
}

function resetFilters() {
  filterLevel.value = filterSource.value = filterKeyword.value = ''
  hideRoutine.value = true
  filterLimit.value = 100
}

const refreshFiles = async () => {
  try {
    logFiles.value = await GetLogFiles()
  } catch (err) {
    error.value = String(err)
  }
}

// 稳定合成 key：time+level+source+message 为主体；同批内完全相同的重复条目
// 追加确定性出现序号，避免 key 冲突。相比位置下标，条目内容不变时 key 不变，
// 2s 自动刷新替换数组时未变化的行可复用 DOM。
const keyedEntries = computed(() => {
  const seen = new Map<string, number>()
  return entries.value.map((entry) => {
    const base = `${entry.time}|${entry.level}|${entry.source}|${entry.message}|${entry.detail || ''}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return { entry, key: n > 1 ? `${base}#${n}` : base }
  })
})

// “全部”档（limit=0）：后端内存日志硬上限 2000 条（internal/logging maxMem），
// 达到上限时给出提示，引导到日志文件查看更早记录；表格保留原生滚动，不做虚拟化。
const BACKEND_LOG_CAP = 2000
const atBackendCap = computed(
  () => snapshot.value.length >= BACKEND_LOG_CAP
)

const loadFileContent = async (filename: string) => {
  try {
    selectedFile.value = filename
    fileContent.value = ''
    const content = await GetLogFileContent(filename)
    if (selectedFile.value === filename) fileContent.value = content
  } catch (err) {
    showError('加载文件失败: ' + err)
  }
}

const clearDialogOpen = ref(false)
const clearingLogs = ref(false)

const handleClear = () => {
  if (clearingLogs.value) return
  clearDialogOpen.value = true
}

const confirmClear = async () => {
  if (clearingLogs.value) return
  clearingLogs.value = true
  try {
    await ClearLogs()
    await refreshLogs()
    showSuccess('日志已清除')
  } catch (err) {
    showError('清除失败: ' + err)
  } finally {
    clearingLogs.value = false
  }
}

const handleExport = async (all: boolean) => {
  try {
    const json = all ? await ExportLogs() : JSON.stringify(matches.value, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `amagi-codebox-logs-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    showSuccess('日志已导出')
  } catch (err) {
    showError('导出失败: ' + err)
  }
}

function formatTime(t: string): string {
  const parts = t.split(' ')
  return parts.length > 1 ? parts[1] : t
}

// 等上一次查询结束再轮询，避免慢查询堆积或页面卸载后重建定时器。
watch(autoRefresh, (enabled, _, onCleanup) => {
  if (!enabled) return
  let stopped = false
  let timer: number
  async function poll() {
    if (!loading.value && !error.value && !document.hidden) await refreshLogs()
    if (!stopped) timer = window.setTimeout(poll, 2000)
  }
  timer = window.setTimeout(poll, 2000)
  onCleanup(() => {
    stopped = true
    clearTimeout(timer)
  })
}, { immediate: true })

onMounted(handleRetry)
onUnmounted(() => { requestId++ })
</script>

<style scoped>
.view-logs {
  padding: 32px 36px;
  gap: 22px;
  overflow: auto;
  display: flex;
  flex-direction: column;
}

.log-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.log-tools label { margin-right: auto; }
.col-detail summary { cursor: pointer; overflow: hidden; text-overflow: ellipsis; }
.col-detail details[open] summary { font-size: 0; }
.col-detail details[open] summary::after { content: '收起详情'; font-size: 12px; color: var(--accent); }
.detail-body { white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; margin-top: 6px; }
.filter-row {
  display: flex;
  gap: 12px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filter-group label {
  font-size: 12px;
  color: var(--secondary);
  font-weight: 500;
}

.flex-1 {
  flex: 1;
  min-width: 150px;
}

.filter-select {
  appearance: none;
  -webkit-appearance: none;
  background: var(--control);
  border: 1px solid transparent;
  border-radius: 7px;
  padding: 6px 28px 6px 10px;
  font-size: 13px;
  color: var(--label);
  font-family: inherit;
  cursor: pointer;
  min-width: 100px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%238E8E93' stroke-width='2.5' stroke-linecap='round'><polyline points='6 9 12 15 18 9'/></svg>");
  background-repeat: no-repeat;
  background-position: right 9px center;
  transition: background-color 0.12s;
}

.filter-select:hover {
  background-color: var(--controlHover);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 13px;
  color: var(--label);
  user-select: none;
}

.checkbox-label input[type="checkbox"] {
  width: 14px;
  height: 14px;
  accent-color: var(--accent);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.card-head h2 {
  font-size: 17px;
  font-weight: 600;
}

.head-actions {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 10px;
}

.log-count {
  font-size: 12px;
  color: var(--tertiary);
  margin-right: 4px;
}

.log-cap-hint {
  font-size: 12px;
  color: var(--warning);
}

.empty-container {
  padding: 20px 0;
}

.log-table-wrapper {
  max-height: 500px;
  overflow-y: auto;
  border: 1px solid var(--separator);
  border-radius: 10px;
}

.log-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.log-table thead {
  position: sticky;
  top: 0;
  z-index: 1;
}

.log-table th {
  background: var(--sidebar);
  color: var(--secondary);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 10px 14px;
  text-align: left;
  border-bottom: 1px solid var(--separator);
}

.log-table td {
  padding: 8px 14px;
  border-bottom: 1px solid var(--separator);
  color: var(--label);
  vertical-align: top;
}

.log-table tr:last-child td {
  border-bottom: none;
}

.col-time {
  width: 90px;
}

.col-level {
  width: 70px;
}

.col-source {
  width: 90px;
}

.col-message {
  min-width: 200px;
}

.col-detail {
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mono {
  font-family: var(--mono);
  font-size: 12px;
}

.level-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.badge-error {
  background: rgba(255, 59, 48, 0.12);
  color: var(--danger);
}

.badge-warn {
  background: rgba(255, 149, 0, 0.12);
  color: var(--warning);
}

.badge-info {
  background: rgba(0, 122, 255, 0.12);
  color: var(--accent);
}

.badge-debug {
  background: var(--control);
  color: var(--tertiary);
}

.log-row.row-error {
  background: rgba(255, 59, 48, 0.04);
}

.log-row.row-warn {
  background: rgba(255, 149, 0, 0.03);
}

.file-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.file-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: var(--control);
  border: 1px solid var(--separator);
  border-radius: 8px;
  color: var(--secondary);
  cursor: pointer;
  font-size: 13px;
  transition: all 0.15s;
}

.file-item:hover {
  border-color: var(--accent);
  color: var(--label);
}

.file-item.active {
  border-color: var(--accent);
  color: var(--accent);
  background: rgba(0, 122, 255, 0.06);
}

.file-icon {
  width: 14px;
  height: 14px;
  stroke: var(--secondary);
}

.file-preview {
  margin-top: 12px;
}

.file-preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  color: var(--secondary);
  font-size: 13px;
}

.file-content {
  background: var(--sidebar);
  border: 1px solid var(--separator);
  border-radius: 8px;
  padding: 12px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--label);
  max-height: 400px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
}
</style>
