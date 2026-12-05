<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useBenchmarkDraft } from '../composables/useBenchmarkDraft'
import { rememberCatalogSync } from '../composables/useBenchmarkSync'
import { useRoute, useRouter } from 'vue-router'
import { formatCost } from '../utils/usage-format'
import * as bench from '../api/benchmark'
import { getMergedTerminalPresets } from '../api/provider'
import { BrowseDirectory } from '../../wailsjs/go/main/App'
import { useRemoteClientStore } from '../stores/remoteClient'

const route = useRoute(),
  router = useRouter(),
  host = useRemoteClientStore()
const home = '/benchmarks/terminal'
const modes = {
  oracle: 'Oracle 参考解',
  pi: '原生 pi',
  amagi: 'amagi-pi',
  compare: '多 Harness 对照',
}
const states: Record<string, string> = {
  starting: '准备中',
  running: '运行中',
  stopping: '停止中',
  stopped: '已停止',
  completed: '已结束',
  failed: '运行异常',
  partial: '部分试跑异常',
  interrupted: '已中断',
}
const info = ref<bench.Overview>(),
  run = ref<bench.Detail>()
const presets = ref<{ key: string; label: string; model: string }[]>([])
const networkFields = [
  {
    key: 'registryProxy',
    label: 'WSL 镜像下载代理',
    placeholder: '留空使用 WSL 网络',
    save: bench.setRegistryProxy,
  },
  {
    key: 'registryMirror',
    label: 'Docker Hub 下载缓存',
    placeholder: '缓存主机名',
    save: bench.setRegistryMirror,
  },
  {
    key: 'containerProxy',
    label: '容器依赖代理',
    placeholder: '容器可访问的 HTTP(S) 地址',
    save: bench.setContainerProxy,
  },
] as const
type NetworkField = (typeof networkFields)[number]
const networkDraft = ref<Partial<Record<NetworkField['key'], string>>>({})
const harnessNames: Record<string, string> = {
  pi: '原生 pi',
  amagi: 'amagi-pi',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  'antigravity-cli': 'agy',
}
const {
  mode,
  tasks,
  preset,
  attempts,
  parallel,
  selectedAgents,
  agentPresets,
  chosenSource,
  dataset,
  catalogs,
  catalog,
  storageError,
} = useBenchmarkDraft(() => info.value?.catalog, harnessNames)
const launchTab = ref<'config' | 'history' | 'environment'>('config')
const detailTab = ref<'scores' | 'trials' | 'logs'>('scores')
const search = ref('')
const scoreSearch = ref('')
const visibleTasks = computed(
  () =>
    catalog.value?.tasks.filter((t) =>
      t.includes(search.value.trim().toLowerCase()),
    ) || [],
)
function selectDataset(label: string) {
  dataset.value = label
  search.value = ''
}
function toggleVisible(select: boolean) {
  const shown = visibleTasks.value
  tasks.value = select
    ? [...new Set([...tasks.value, ...shown])]
    : tasks.value.filter((t) => !shown.includes(t))
}
const presetExists = (key: string) => presets.value.some((p) => p.key === key)
const unavailable = computed(
  () =>
    mode.value !== 'oracle' &&
    (!presetExists(preset.value) ||
      (mode.value === 'compare' &&
        selectedAgents.value.some(
          (a) => agentPresets.value[a] && !presetExists(agentPresets.value[a]),
        ))),
)
const launchIssue = computed(() => {
  if (!info.value?.installed) return '请先在环境设置中安装 Harbor'
  if (!catalog.value) return '请先同步官方题库'
  if (dataset.value && catalog.value.label !== dataset.value) return '已保存的题集版本已变更，请重新选择题集'
  if (!tasks.value.length) return '请至少选择一道题目'
  if (mode.value === 'compare' && selectedAgents.value.length < 2)
    return '请至少选择两个 Harness'
  if (unavailable.value) return '请选择可用的模型预设'
  if (needsAmagi.value && !source.value) return '请选择 amagi-pi 目录'
  if (
    !Number.isInteger(attempts.value) ||
    attempts.value < 1 ||
    attempts.value > 10
  )
    return '每题重复次数应为 1 至 10'
  if (
    !Number.isInteger(parallel.value) ||
    parallel.value < 1 ||
    parallel.value > 8
  )
    return '并行题目数应为 1 至 8'
  return ''
})
const comparedAgents = computed(() => run.value?.plan.agents || ['pi', 'amagi'])
const needsAmagi = computed(
  () =>
    mode.value === 'amagi' ||
    (mode.value === 'compare' && selectedAgents.value.includes('amagi')),
)
const source = computed(
  () => chosenSource.value || info.value?.amagi?.source || '',
)
const commit = computed(() =>
  chosenSource.value ? '' : info.value?.amagi?.commit || '',
)
const busy = ref(''),
  error = ref('')
let pendingStart: { signature: string; id: string } | undefined
const count = computed(
  () =>
    tasks.value.length *
    attempts.value *
    (mode.value === 'compare' ? selectedAgents.value.length : 1),
)
const active = computed(() =>
  ['starting', 'running', 'stopping'].includes(run.value?.state.status || ''),
)
const ordered = computed(() =>
  [...(run.value?.rows || [])].sort(
    (a, b) =>
      a.task.localeCompare(b.task) ||
      Number(a.attempt) - Number(b.attempt) ||
      a.agent.localeCompare(b.agent),
  ),
)
watch(
  () => info.value?.catalog?.synced,
  (value) => {
    if (value) rememberCatalogSync(value)
  },
)
const finished = computed(() => ordered.value.filter((t) => t.finished).length)
const preview = ref('')
const scoreGroups = computed(() => {
  const r = run.value
  if (!r) return []
  const agents =
    r.plan.agents ||
    (r.plan.mode === 'compare' ? ['pi', 'amagi'] : [r.plan.mode])
  const index = new Map(
    r.rows.map((t) => [
      JSON.stringify([t.task, Number(t.attempt), t.agent]),
      t,
    ]),
  )
  return r.plan.tasks.flatMap((task) =>
    Array.from({ length: r.plan.attempts }, (_, i) => ({
      task,
      attempt: i + 1,
      entries: agents.map((agent) => ({
        agent,
        trial: index.get(JSON.stringify([task, i + 1, agent])),
      })),
    })),
  )
})
const visibleScores = computed(() =>
  scoreGroups.value.filter((g) =>
    g.task.toLowerCase().includes(scoreSearch.value.trim().toLowerCase()),
  ),
)
const number = new Intl.NumberFormat('zh-CN')
const percent = new Intl.NumberFormat('zh-CN', {
  style: 'percent',
  maximumFractionDigits: 2,
})
const tokens = (value?: number | null) =>
  value == null ? '—' : number.format(value)
const duration = (s?: number | null) =>
  s == null
    ? '—'
    : s < 60
      ? s + ' 秒'
      : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒'
function costAmounts(amounts?: Record<string, number>) {
  return Object.entries(amounts || {}).sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, micro]) => formatCost(micro, currency)).join(' + ')
}
function costSource(b?: bench.Trial['billing']) {
  if (b?.source === 'harbor') return 'Harbor 记录'
  if (b?.source === 'mixed') return '含 CodeBox 估算'
  if (b?.source === 'pricing') return 'CodeBox 估算'
  return ''
}
function trialCost(t?: bench.Trial) {
  const b = t?.billing
  return costAmounts(b?.amounts) || (b?.reason === 'pricing' ? '缺少单价' : b?.reason === 'oracle' ? '无需模型' : '—')
}
const runSpend = computed(() => {
  const amounts: Record<string, number> = {}
  let priced = 0, estimated = false, missingPrice = false
  for (const t of run.value?.rows || []) {
    const b = t.billing
    if (b?.reason === 'pricing') missingPrice = true
    if (!b?.amounts || !Object.keys(b.amounts).length) continue
    priced++
    if (b.source !== 'harbor') estimated = true
    for (const [currency, micro] of Object.entries(b.amounts)) {
      amounts[currency] = (amounts[currency] ?? 0) + micro
    }
  }
  return { text: costAmounts(amounts), priced, estimated, missingPrice }
})
function trialScore(trial?: bench.Trial) {
  const scores = Object.entries(trial?.reward ?? {}).filter(([, value]) =>
    Number.isFinite(value),
  )
  if (!scores.length)
    return active.value && !trial?.finished && !trial?.error
      ? '待判分'
      : '无评分'
  const score =
    scores.length === 1 && scores[0][0] === 'reward'
      ? String(scores[0][1])
      : scores.map(([metric, value]) => metric + ' ' + value).join(' · ')
  return trial?.error ? '官方原始分 ' + score : score
}
const fmt = (v: string) => new Date(v).toLocaleString()
function elapsed(start: string, end?: string) {
  const seconds = Math.max(
    0,
    Math.floor(
      ((end ? Date.parse(end) : Date.now()) - Date.parse(start)) / 1000,
    ),
  )
  return seconds < 60
    ? seconds + ' 秒'
    : Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'
}
let epoch = 0,
  timer: ReturnType<typeof setTimeout> | undefined
function current(n: number) {
  return epoch === n && !host.isRemoteMode
}
async function action(label: string, work: () => Promise<void>) {
  if (busy.value || host.isRemoteMode) return
  busy.value = label
  error.value = ''
  try {
    await work()
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = ''
  }
}
async function refresh(n: number) {
  if (!current(n)) return
  try {
    const id = String(route.params.runId || '')
    if (id) {
      const value = await bench.detail(id)
      if (!current(n)) return
      run.value = value
    } else {
      const [value, shared, anthropic] = await Promise.all([
        bench.overview(),
        getMergedTerminalPresets('openai'),
        getMergedTerminalPresets('anthropic'),
      ])
      const items = [
        ...(shared || []).map((p) => ({
          ...p,
          key: 'openai::' + p.key,
          label: p.label + '（OpenAI）',
        })),
        ...(anthropic || []).map((p) => ({
          ...p,
          key: 'anthropic::' + p.key,
          label: p.label + '（Anthropic）',
        })),
      ]
      if (!current(n)) return
      info.value = value
      presets.value = items || []
      if (!preset.value) preset.value = items?.[0]?.key || ''
      if (
        !value.catalog ||
        Date.now() - Date.parse(value.catalog.synced) > 86400000
      ) {
        const catalog = await bench.syncCatalog()
        if (current(n)) info.value = { ...value, catalog }
      }
    }
  } catch (e) {
    if (current(n)) error.value = String(e)
  }
  if (current(n) && (route.params.runId ? !run.value || active.value : true))
    timer = setTimeout(() => refresh(n), route.params.runId ? 1800 : 60000)
}
watch(
  () => [route.params.runId, host.isRemoteMode],
  () => {
    clearTimeout(timer)
    epoch++
    detailTab.value = 'scores'
    scoreSearch.value = ''
    run.value = undefined
    preview.value = ''
    error.value = ''
    if (!host.isRemoteMode) void refresh(epoch)
  },
  { immediate: true },
)
onUnmounted(() => {
  epoch++
  clearTimeout(timer)
})
async function launch(original?: bench.Plan, useCurrentRuntime = false) {
  if (!original && launchIssue.value) return
  await action('启动中', async () => {
    const plan = original || {
      mode: mode.value,
      agentPresets:
        mode.value === 'compare'
          ? Object.fromEntries(
              selectedAgents.value
                .filter((a) => agentPresets.value[a])
                .map((a) => [a, agentPresets.value[a]]),
            )
          : undefined,
      agents: mode.value === 'compare' ? selectedAgents.value : undefined,
      revision: catalog.value!.revision,
      tasks: tasks.value,
      attempts: attempts.value,
      parallel: parallel.value,
      preset: preset.value,
      source: needsAmagi.value ? source.value : '',
      commit: needsAmagi.value ? commit.value : '',
    }
    const replay = useCurrentRuntime ? undefined : original?.id
    const signature = JSON.stringify([plan, replay])
    if (pendingStart?.signature !== signature)
      pendingStart = { signature, id: crypto.randomUUID() }
    const id = await bench.start({ ...plan, replay, id: pendingStart.id })
    pendingStart = undefined
    await router.push(home + '/runs/' + id)
  })
}
async function chooseSource() {
  await action('选择目录', async () => {
    const path = await BrowseDirectory()
    if (path) chosenSource.value = path
  })
}
function useDetectedSource() {
  chosenSource.value = ''
}
async function synchronize() {
  await action('同步中', async () => {
    const catalog = await bench.syncCatalog()
    info.value = { ...(info.value || (await bench.overview())), catalog }
  })
}
async function updateRuntime() {
  await action('检查更新', async () => {
    await bench.updateRuntime()
    info.value = await bench.overview()
  })
}
async function saveNetwork(field: NetworkField) {
  await action('保存网络设置', async () => {
    const submitted = networkDraft.value[field.key]
    if (submitted === undefined) return
    const saved = await field.save(submitted.trim())
    if (info.value) Object.assign(info.value, saved)
    if (networkDraft.value[field.key] === submitted) {
      delete networkDraft.value[field.key]
    }
  })
}
async function install() {
  await action('安装中', async () => {
    await bench.installRuntime()
    info.value = await bench.overview()
  })
}
</script>
<template>
  <main class="bench">
    <div class="workspace">
      <header class="mast">
        <div class="identity">
          <span class="bench-mark" aria-hidden="true">›_</span>
          <h1>Terminal-Bench</h1>
          <span class="page-name">{{
            route.params.runId ? '运行详情' : '评测工作台'
          }}</span>
        </div>
        <button v-if="route.params.runId" @click="router.push(home)">
          返回工作台
        </button>
        <button
          v-else-if="!host.isRemoteMode"
          :disabled="!!busy"
          @click="synchronize"
        >
          同步官方题库
        </button>
      </header>
      <p v-if="host.isRemoteMode" class="notice">
        请切换到本机，使用 WSL2 运行 Terminal-Bench。
      </p>
      <template v-else>
        <p v-if="error" class="notice" role="alert">{{ error }}</p>
        <p v-if="busy" class="activity" role="status">{{ busy }}…</p>
        <template v-if="!route.params.runId && info">
          <nav class="tabs" aria-label="评测工作台">
            <button
              :aria-pressed="launchTab === 'config'"
              @click="launchTab = 'config'"
            >
              评测配置
            </button>
            <button
              :aria-pressed="launchTab === 'history'"
              @click="launchTab = 'history'"
            >
              运行记录 <em>{{ info.history.length }}</em>
            </button>
            <button
              :aria-pressed="launchTab === 'environment'"
              @click="launchTab = 'environment'"
            >
              环境设置
            </button>
          </nav>
          <div v-if="launchTab === 'config'" class="compose">
            <div class="editor panel">
              <section class="chapter" v-if="catalog">
                <div class="section-title">
                  <h2>评测题集</h2>
                  <select
                    aria-label="题集版本"
                    :value="dataset || catalog.label"
                    @change="selectDataset(($event.target as HTMLSelectElement).value)"
                  >
                    <option v-if="dataset && dataset !== catalog.label" :value="dataset" disabled>{{ dataset }}（已下架）</option>
                    <option
                      v-for="v in catalogs"
                      :key="v.revision"
                      :value="v.label"
                    >
                      {{ v.label }}
                    </option>
                  </select>
                </div>
                <div class="catalog-meta">
                  <span>官方 {{ catalog.total }} 题</span
                  ><span>本机可跑 {{ catalog.tasks.length }} 题</span
                  ><code :title="fmt(catalog.synced) + ' 同步'">{{
                    catalog.revision.slice(0, 10)
                  }}</code>
                </div>
                <p v-if="info.catalog?.warning" class="notice">
                  {{ info.catalog.warning }}
                </p>
                <div class="task-toolbar">
                  <input
                    type="search"
                    v-model="search"
                    aria-label="搜索可跑题目"
                    placeholder="搜索可跑题目…"
                  />
                  <button
                    class="link"
                    :disabled="!visibleTasks.some((t) => !tasks.includes(t))"
                    @click="toggleVisible(true)"
                  >
                    {{ search ? '选中匹配项' : '全选' }}
                  </button>
                  <button
                    class="link"
                    :disabled="!visibleTasks.some((t) => tasks.includes(t))"
                    @click="toggleVisible(false)"
                  >
                    {{ search ? '清除匹配项' : '清空' }}
                  </button>
                </div>
                <div class="task-grid">
                  <label
                    v-for="t in visibleTasks"
                    :key="t"
                    :class="{ picked: tasks.includes(t) }"
                    ><input type="checkbox" v-model="tasks" :value="t" />{{
                      t
                    }}</label
                  >
                </div>
                <p v-if="!visibleTasks.length">没有匹配的可跑题目</p>
                <details v-if="catalog.allTasks" class="catalog-details">
                  <summary>官方完整目录（{{ catalog.total }} 题）</summary>
                  <p>{{ catalog.allTasks.join(' · ') }}</p>
                  <p>同步于 {{ fmt(catalog.synced) }}</p>
                </details>
              </section>
              <section v-else class="chapter">
                <h2>评测题集</h2>
                <p>同步官方题库后即可选题。</p>
              </section>
              <section class="chapter">
                <h2>运行参数</h2>
                <div class="grid" :class="{ paired: mode !== 'oracle' }">
                  <label
                    >运行方式<select aria-label="运行方式" v-model="mode">
                      <option
                        v-for="(label, id) in modes"
                        :key="id"
                        :value="id"
                      >
                        {{ label }}
                      </option>
                    </select></label
                  >
                  <label v-if="mode !== 'oracle'"
                    >模型预设<select aria-label="模型预设" v-model="preset">
                      <option
                        v-if="preset && !presetExists(preset)"
                        :value="preset"
                        disabled
                      >
                        不可用 · {{ preset }}
                      </option>
                      <option value="" disabled>
                        选择 Provider Center 预设
                      </option>
                      <option v-for="p in presets" :key="p.key" :value="p.key">
                        {{ p.label }} · {{ p.model }}
                      </option>
                    </select></label
                  >
                  <label
                    >每题重复次数<input
                      v-model.number="attempts"
                      type="number"
                      min="1"
                      max="10"
                  /></label>
                  <label
                    >并行题目数<input
                      v-model.number="parallel"
                      type="number"
                      min="1"
                      max="8"
                  /></label>
                </div>
                <fieldset v-if="mode === 'compare'">
                  <legend>对照 Harness（至少选择两个）</legend>
                  <div class="checks">
                    <label v-for="(label, key) in harnessNames" :key="key"
                      ><input
                        type="checkbox"
                        v-model="selectedAgents"
                        :value="key"
                      />{{ label }}</label
                    >
                  </div>
                  <div class="grid">
                    <label v-for="agent in selectedAgents" :key="agent">
                      {{ harnessNames[agent] }} 模型预设
                      <select
                        :aria-label="harnessNames[agent] + ' 模型预设'"
                        v-model="agentPresets[agent]"
                      >
                        <option :value="undefined">沿用共用预设</option>
                        <option
                          v-if="
                            agentPresets[agent] &&
                            !presetExists(agentPresets[agent])
                          "
                          :value="agentPresets[agent]"
                          disabled
                        >
                          不可用 · {{ agentPresets[agent] }}
                        </option>
                        <option
                          v-for="p in presets"
                          :key="p.key"
                          :value="p.key"
                        >
                          {{ p.label }} · {{ p.model }}
                        </option>
                      </select>
                    </label>
                  </div>
                </fieldset>
                <div v-if="needsAmagi">
                  <p v-if="chosenSource">
                    待测 amagi-pi · {{ chosenSource }} · 启动时读取当前 Git 版本
                  </p>
                  <p v-else-if="info.amagi" :title="info.amagi.source">
                    已识别 amagi-pi {{ info.amagi.version }} ·
                    {{ info.amagi.commit.slice(0, 10) }}
                  </p>
                  <p v-else>
                    未找到已安装的 amagi-pi，可选择本机已有的 Git 仓库。
                  </p>
                  <div class="line">
                    <button :disabled="!!busy" @click="chooseSource">
                      {{ source ? '更换目录' : '选择目录' }}
                    </button>
                    <button
                      v-if="chosenSource"
                      :disabled="!!busy"
                      @click="useDetectedSource"
                    >
                      恢复自动识别
                    </button>
                  </div>
                </div>
              </section>
            </div>
            <aside class="sheet" aria-label="本次评测摘要">
              <div class="sheet-head">
                <h2>运行摘要</h2>
                <span class="local">本机</span>
              </div>
              <div class="estimate">
                <strong>{{ count || 0 }}</strong
                ><span>次试跑</span>
              </div>
              <div class="equation">
                {{ tasks.length }} 道题 × {{ attempts || 0 }} 轮 ×
                {{ mode === 'compare' ? selectedAgents.length : 1 }} 个 Harness
              </div>
              <dl>
                <dt>运行方式</dt>
                <dd>{{ modes[mode] }}</dd>
                <dt>并行题目</dt>
                <dd>{{ parallel || '—' }}</dd>
                <dt>执行器</dt>
                <dd>Harbor {{ info.version }}</dd>
              </dl>
              <p v-if="launchIssue" class="hint">{{ launchIssue }}</p>
              <button
                class="primary"
                :disabled="!!busy || !!launchIssue"
                @click="launch()"
              >
                开始评测
              </button>
              <p class="saved" role="status">
                {{
                  storageError
                    ? '本机保存失败，请检查存储空间'
                    : '配置自动保存在本机'
                }}
              </p>
            </aside>
          </div>
          <section v-else-if="launchTab === 'history'" class="panel listing">
            <h2>运行记录</h2>
            <p v-if="!info.history.length">暂无评测记录</p>
            <router-link
              v-for="r in info.history"
              :key="r.id"
              class="history"
              :to="home + '/runs/' + r.id"
              ><b>{{ modes[r.mode] }}</b
              ><span>{{ fmt(r.created) }}</span
              ><span
                ><i class="signal" :data-state="r.status"></i
                >{{ states[r.status] }}</span
              ></router-link
            >
          </section>
          <section v-else class="panel environment">
            <h2>运行环境</h2>
            <div class="line">
              <span
                >{{ info.distro }} · Docker {{ info.docker || '未连接' }} ·
                Harbor {{ info.version }}</span
              >
              <button
                v-if="!info.installed"
                :disabled="!!busy"
                @click="install"
              >
                安装 Harbor
              </button>
              <button v-else :disabled="!!busy" @click="updateRuntime">
                检查执行器更新</button
              ><span v-if="info.candidate"
                >候选版 {{ info.candidate }}，运行 Oracle 通过后启用</span
              >
              <router-link to="/envcheck">环境检测</router-link>
            </div>
            <details>
              <summary>评测网络设置</summary>
              <div v-for="field in networkFields" :key="field.key" class="line">
                <label
                  >{{ field.label }}
                  <input
                    :value="networkDraft[field.key] ?? info[field.key] ?? ''"
                    :placeholder="field.placeholder"
                    @input="
                      networkDraft[field.key] = (
                        $event.target as HTMLInputElement
                      ).value
                    "
                  />
                </label>
                <button
                  :disabled="!!busy || networkDraft[field.key] === undefined"
                  @click="saveNetwork(field)"
                >
                  保存
                </button>
              </div>
            </details>
          </section>
        </template>
        <template v-else-if="route.params.runId && run">
          <section class="run-head panel">
            <div class="line">
              <h2>{{ modes[run.plan.mode] }}</h2>
              <span class="status"
                ><i class="signal" :data-state="run.state.status"></i
                >{{ states[run.state.status] }}</span
              >
              <button
                v-if="active"
                :disabled="!!busy || run.state.status === 'stopping'"
                @click="
                  action('停止中', async () => {
                    await bench.stop(run!.plan.id)
                  })
                "
              >
                停止评测
              </button>
              <template v-else>
                <button :disabled="!!busy" @click="launch(run.plan, true)">
                  用当前环境重测
                </button>
                <button :disabled="!!busy" @click="launch(run.plan)">
                  按锁定版本重跑
                </button>
              </template>
            </div>
            <p>
              {{ fmt(run.plan.created) }} · {{ run.plan.model || '参考解' }} ·
              Harbor {{ run.plan.harbor }} · 题库
              {{ run.plan.revision.slice(0, 10) }}
            </p>
            <p v-if="run.plan.commit">
              amagi-pi 运行版本 · {{ run.plan.commit }}
            </p>
            <div class="spend-summary">
              <strong>已知模型费用</strong>
              <b>{{ runSpend.text || (run.plan.mode === 'oracle' ? '无需模型' : '暂无费用') }}</b>
              <span v-if="run.plan.mode !== 'oracle'">已计 {{ runSpend.priced }} / {{ run.plan.total }} 次试跑{{ runSpend.estimated ? '，含估算' : '' }}</span>
              <router-link v-if="runSpend.missingPrice" to="/usage/stats">查看模型价格表</router-link>
            </div>
            <progress :max="run.plan.total" :value="finished"></progress>
            <p>
              已结束 {{ finished }} / {{ run.plan.total }} 次 · 异常
              {{ ordered.filter((t) => t.error).length }} 次 ·
              {{
                active
                  ? '运行中 ' +
                    ordered.filter((t) => !t.finished).length +
                    ' 次 · '
                  : ''
              }}
              {{
                run.state.status === 'interrupted'
                  ? '结束时间未知'
                  : '耗时 ' + elapsed(run.plan.created, run.state.ended)
              }}
            </p>
            <p v-if="run.state.message">{{ run.state.message }}</p>
            <p v-if="run.state.error" class="notice">{{ run.state.error }}</p>
          </section>
          <nav class="tabs" aria-label="运行信息">
            <button
              :aria-pressed="detailTab === 'scores'"
              @click="detailTab = 'scores'"
            >
              逐题成绩
            </button>
            <button
              :aria-pressed="detailTab === 'trials'"
              @click="detailTab = 'trials'"
            >
              试跑明细 <em>{{ ordered.length }}</em>
            </button>
            <button
              :aria-pressed="detailTab === 'logs'"
              @click="detailTab = 'logs'"
            >
              日志与汇总
            </button>
          </nav>
          <section v-if="detailTab === 'scores'" class="panel results">
            <div class="section-title">
              <h2>成绩对照</h2>
              <input
                type="search"
                v-model="scoreSearch"
                placeholder="筛选题目…"
                aria-label="筛选成绩题目"
              />
            </div>
            <p v-if="!visibleScores.length">没有匹配的题目</p>
            <div
              v-for="group in visibleScores"
              :key="group.task + '/' + group.attempt"
              class="score-group"
            >
              <h3>
                {{ group.task }} <small>第 {{ group.attempt }} 轮</small>
              </h3>
              <div class="score-scroll">
                <table
                  class="score-table"
                  :aria-label="group.task + ' 第 ' + group.attempt + ' 轮'"
                >
                  <thead>
                    <tr>
                      <th>Harness / 模型</th>
                      <th>阶段</th>
                      <th>官方得分</th>
                      <th>测试通过</th>
                      <th>答题耗时</th>
                      <th>输入 tokens</th>
                      <th>输出 tokens</th>
                      <th>模型费用</th>
                      <th>总 tokens</th>
                      <th>缓存命中 tokens</th>
                      <th>缓存命中率</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="{ agent, trial } in group.entries" :key="agent">
                      <th scope="row">
                        {{
                          harnessNames[agent] ||
                          (agent === 'oracle' ? 'Oracle 参考解' : agent)
                        }}
                        <small>{{
                          run.plan.connections?.[agent]?.model ||
                          (agent === 'oracle' ? '' : run.plan.model)
                        }}</small>
                      </th>
                      <td>
                        {{
                          trial?.error ||
                          (trial?.finished
                            ? trial.phase
                            : active
                              ? trial?.phase || '等待'
                              : trial
                                ? states[run.state.status]
                                : '无试跑记录')
                        }}
                        <small v-if="trial?.usageSource === 'observed'"
                          >已观测用量</small
                        >
                      </td>
                      <td>{{ trialScore(trial) }}</td>
                      <td>
                        {{
                          trial?.checks?.length
                            ? trial.checks.filter((c) => c.status === 'passed')
                                .length +
                              ' / ' +
                              trial.checks.length
                            : '—'
                        }}
                      </td>
                      <td>{{ duration(trial?.answerSeconds) }}</td>
                      <td>{{ tokens(trial?.input) }}</td>
                      <td>{{ tokens(trial?.output) }}</td>
                      <td>
                        {{ trialCost(trial) }}
                        <small>{{ costSource(trial?.billing) }}{{ trial?.billing?.cacheEstimated ? '（缓存明细不全）' : '' }}</small>
                      </td>
                      <td>{{ tokens(trial?.totalTokens) }}</td>
                      <td>{{ tokens(trial?.cached) }}</td>
                      <td>
                        {{
                          trial?.cacheHitRate == null
                            ? '—'
                            : percent.format(trial.cacheHitRate)
                        }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <p>
              费用优先采用 Harbor 记录，缺失时按「使用统计」当前模型单价和已记录用量估算。缓存明细不全时，估算采用可识别的缓存用量。答题耗时仅统计 Agent 执行阶段。缓存命中率按命中的输入 tokens
              占全部输入 tokens 的比例计算。— 表示暂无数据。
            </p>
          </section>
          <section v-if="detailTab === 'trials'" class="panel">
            <h2>试跑明细</h2>
            <p v-if="!ordered.length">
              {{
                active ? '等待 Harbor 创建试跑记录' : '本次运行未生成试跑记录'
              }}
            </p>
            <details v-for="t in ordered" :key="t.artifact">
              <summary>
                <strong>{{ t.task }}</strong
                ><span>{{ t.agent }} · 第 {{ t.attempt }} 次</span
                ><span>{{ t.phase }}</span
                ><b>{{ trialScore(t) }}</b>
              </summary>
              <p>
                {{ t.error || '' }} {{ t.diagnostic || '' }}
                {{ t.started ? fmt(t.started) : '' }}
                {{ t.finished ? ' → ' + fmt(t.finished) : '' }}
              </p>
              <p>
                模型费用 {{ trialCost(t) }} {{ costSource(t.billing) }} ·
                轨迹{{
                  t.trajectory
                    ? '已生成'
                    : t.finished || !active
                      ? '无记录'
                      : '待生成'
                }}
              </p>
              <ul v-if="t.checks?.length">
                <li v-for="(check, i) in t.checks" :key="i">
                  {{ check.name }} · {{ check.status }}
                </li>
              </ul>
              <p>
                输入 {{ t.input ?? '—' }} tokens · 输出
                {{ t.output ?? '—' }} tokens
              </p>
              <button
                v-if="t.trajectory"
                @click="
                  action('读取轨迹', async () => {
                    preview = await bench.artifact(
                      run!.plan.id,
                      t.agent + '-' + t.attempt,
                      t.trial,
                      'trajectory',
                    )
                  })
                "
              >
                预览轨迹末尾
              </button>
              <pre v-if="t.log">{{ t.log }}</pre>
              <pre v-if="t.verifier">{{ t.verifier }}</pre>
              <code>{{ t.artifact }}</code>
            </details>
          </section>
          <section v-if="detailTab === 'logs'" class="panel">
            <h2>Harbor 汇总</h2>
            <div v-for="j in run.jobs" :key="j.agent + j.attempt">
              <b>{{ j.agent }} · 第 {{ j.attempt }} 次</b>
              <p v-for="(s, k) in j.stats.evals" :key="k">
                {{ s.metrics?.length ? s.metrics : '无评分指标' }} · 记录费用
                {{
                  j.stats.cost_usd == null ? '未提供' : '$' + j.stats.cost_usd
                }}
              </p>
            </div>
            <p
              v-if="
                run.plan.mode === 'amagi' ||
                (run.plan.mode === 'compare' &&
                  comparedAgents.includes('amagi'))
              "
            >
              Amagi 用量按 Harbor 已记录部分展示，子进程用量可能未计入。
            </p>
          </section>
          <section v-if="preview && detailTab === 'trials'" class="panel">
            <div class="line">
              <h2>轨迹末尾</h2>
              <button @click="preview = ''">关闭预览</button>
            </div>
            <pre>{{ preview }}</pre>
          </section>
          <section v-if="detailTab === 'logs'" class="panel">
            <h2>最近输出</h2>
            <pre>{{
              run.log || (active ? '等待运行输出' : '本次运行无日志输出')
            }}</pre>
            <code>{{ run.directory }}</code>
          </section>
        </template>
        <p v-else-if="!error">正在读取本机评测环境…</p>
      </template>
    </div>
  </main>
</template>

<style scoped src="./terminal-bench.css"></style>
