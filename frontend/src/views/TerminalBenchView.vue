<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { rememberCatalogSync } from '../composables/useBenchmarkSync'
import { useRoute, useRouter } from 'vue-router'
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
const mode = ref<bench.Mode>('oracle'),
  tasks = ref<string[]>(['fix-git']),
  preset = ref('')
const attempts = ref(1),
  parallel = ref(1)
const harnessNames: Record<string, string> = { pi: '原生 pi', amagi: 'amagi-pi', 'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode', 'antigravity-cli': 'agy' }
const selectedAgents = ref(['pi', 'amagi'])
const agentPresets = ref<Record<string, string>>({})
const comparedAgents = computed(() => run.value?.plan.agents || ['pi', 'amagi'])
const needsAmagi = computed(() => mode.value === 'amagi' || (mode.value === 'compare' && selectedAgents.value.includes('amagi')))
const sourceKey = 'codebox.terminalBench.amagiDirectory'
const chosenSource = ref(localStorage.getItem(sourceKey) || '')
const source = computed(() => chosenSource.value || info.value?.amagi?.source || '')
const commit = computed(() => chosenSource.value ? '' : info.value?.amagi?.commit || '')
const busy = ref(''),
  error = ref(''),
  requestId = ref('')
const selectedRevision = ref('')
const catalog = computed(
  () =>
    info.value?.catalog?.versions?.find(
      (v) => v.revision === selectedRevision.value,
    ) || info.value?.catalog,
)
function selectDataset(revision: string) {
  selectedRevision.value = revision
  tasks.value = catalog.value?.tasks.slice(0, 1) || []
}
const count = computed(
  () =>
    tasks.value.length * attempts.value * (mode.value === 'compare' ? selectedAgents.value.length : 1),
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
const comparison = computed(() => {
  const r = run.value
  if (!r || r.plan.mode !== 'compare') return []
  const index = new Map(
    r.rows.map((t) => [[t.task, t.attempt, t.agent].join('/'), t]),
  )
  const cell = (task: string, attempt: number, agent: string) => {
    const t = index.get([task, attempt, agent].join('/'))
    return (
      t?.error ||
      (t?.reward?.reward != null ? String(t.reward.reward) : active.value ? (t?.phase || '等待') : (t ? '无评分' : '无试跑记录'))
    )
  }
  return r.plan.tasks.flatMap((task) =>
    Array.from({ length: r.plan.attempts }, (_, i) => ({
      task,
      attempt: i + 1,
      scores: comparedAgents.value.map(agent => cell(task, i + 1, agent)),
    })),
  )
})
const caption = computed(() => (route.params.runId ? '运行详情' : '启动评测'))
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
        ...(shared || []).map(p => ({ ...p, key: 'openai::' + p.key, label: p.label + '（OpenAI）' })),
        ...(anthropic || []).map(p => ({ ...p, key: 'anthropic::' + p.key, label: p.label + '（Anthropic）' })),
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
watch(
  [mode, selectedAgents, agentPresets, tasks, preset, attempts, parallel, source, commit],
  () => {
    requestId.value = ''
  },
  { deep: true },
)
async function launch(original?: bench.Plan) {
  await action('启动中', async () => {
    const plan = original || {
      mode: mode.value,
      agentPresets: mode.value === 'compare' ? Object.fromEntries(selectedAgents.value.filter(a => agentPresets.value[a]).map(a => [a, agentPresets.value[a]])) : undefined,
      agents: mode.value === 'compare' ? selectedAgents.value : undefined,
      revision: catalog.value!.revision,
      tasks: tasks.value,
      attempts: attempts.value,
      parallel: parallel.value,
      preset: preset.value,
      source: needsAmagi.value ? source.value : '',
      commit: needsAmagi.value ? commit.value : '',
    }
    requestId.value ||= crypto.randomUUID()
    const id = await bench.start({
      ...plan,
      replay: original?.id,
      id: requestId.value,
    })
    if (!original && needsAmagi.value && chosenSource.value)
      localStorage.setItem(sourceKey, chosenSource.value)
    requestId.value = ''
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
  localStorage.removeItem(sourceKey)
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
async function install() {
  await action('安装中', async () => {
    await bench.installRuntime()
    info.value = await bench.overview()
  })
}
</script>

<template>
  <main class="bench">
    <header>
      <div>
        <small>Terminal-Bench</small>
        <h1>{{ caption }}</h1>
      </div>
      <button v-if="route.params.runId" @click="router.push(home)">
        返回启动页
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
      <p v-if="busy" role="status">{{ busy }}…</p>
      <template v-if="!route.params.runId && info">
        <section>
          <h2>运行环境</h2>
          <div class="line">
            <span
              >{{ info.distro }} · Docker {{ info.docker || '未连接' }} · Harbor
              {{ info.version }}</span
            >
            <button v-if="!info.installed" :disabled="!!busy" @click="install">
              安装 Harbor
            </button>
            <button v-else :disabled="!!busy" @click="updateRuntime">
              检查执行器更新</button
            ><span v-if="info.candidate"
              >候选版 {{ info.candidate }}，运行 Oracle 通过后启用</span
            >
            <router-link to="/envcheck">环境检测</router-link>
          </div>
        </section>
        <section v-if="catalog">
          <h2>官方题集</h2>
          <select
            aria-label="题集版本"
            :value="catalog.revision"
            @change="selectDataset(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="v in info.catalog?.versions || [catalog]"
              :key="v.revision"
              :value="v.revision"
            >
              {{ v.label }}
            </option>
          </select>
          <p v-if="info.catalog?.warning" class="notice">
            {{ info.catalog.warning }}
          </p>
          <p>
            官方题库 {{ catalog.total }} 题 · 本机预设
            {{ catalog.tasks.length }} 题 · 版本
            {{ catalog.revision.slice(0, 10) }} · {{ fmt(catalog.synced) }} 同步
          </p>
          <details v-if="catalog.allTasks">
            <summary>查看官方完整目录（{{ catalog.total }} 题）</summary>
            <p>{{ catalog.allTasks.join(' · ') }}</p>
          </details>
          <fieldset>
            <legend>本机可跑题目</legend>
            <div class="checks">
              <label v-for="task in catalog.tasks" :key="task"
                ><input v-model="tasks" type="checkbox" :value="task" />{{
                  task
                }}</label
              >
            </div>
          </fieldset>
          <div class="grid">
            <label
              >运行方式<select v-model="mode">
                <option v-for="(label, id) in modes" :key="id" :value="id">
                  {{ label }}
                </option>
              </select></label
            >
            <label v-if="mode !== 'oracle'"
              >模型预设<select v-model="preset">
                <option value="" disabled>选择 Provider Center 预设</option>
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
              <label v-for="(label, key) in harnessNames" :key="key"><input type="checkbox" v-model="selectedAgents" :value="key" />{{ label }}</label>
            </div>
            <div class="grid">
              <label v-for="agent in selectedAgents" :key="agent">
                {{ harnessNames[agent] }} 模型预设
                <select v-model="agentPresets[agent]">
                  <option :value="undefined">沿用共用预设</option>
                  <option v-for="p in presets" :key="p.key" :value="p.key">{{ p.label }} · {{ p.model }}</option>
                </select>
              </label>
            </div>
          </fieldset>
          <div v-if="needsAmagi">
            <p v-if="chosenSource">待测 amagi-pi · {{ chosenSource }} · 启动时读取当前 Git 版本</p>
            <p v-else-if="info.amagi" :title="info.amagi.source">
              已识别 amagi-pi {{ info.amagi.version }} · {{ info.amagi.commit.slice(0, 10) }}
            </p>
            <p v-else>未找到已安装的 amagi-pi，可选择本机已有的 Git 仓库。</p>
            <div class="line">
              <button :disabled="!!busy" @click="chooseSource">{{ source ? '更换目录' : '选择目录' }}</button>
              <button v-if="chosenSource" :disabled="!!busy" @click="useDetectedSource">恢复自动识别</button>
            </div>
          </div>
          <div class="line launch">
            <b>共 {{ count }} 次试跑</b
            ><button
              class="primary"
              :disabled="
                !!busy ||
                !info.installed ||
                !count ||
                (mode === 'compare' && selectedAgents.length < 2) ||
                (mode !== 'oracle' && !preset) ||
                (needsAmagi && !source)
              "
              @click="launch()"
            >
              开始评测
            </button>
          </div>
        </section>
        <section>
          <h2>本机历史</h2>
          <p v-if="!info.history.length">暂无评测记录</p>
          <router-link
            v-for="r in info.history"
            :key="r.id"
            class="history"
            :to="home + '/runs/' + r.id"
            ><b>{{ modes[r.mode] }}</b
            ><span>{{ fmt(r.created) }}</span
            ><span>{{ states[r.status] }}</span></router-link
          >
        </section>
      </template>
      <template v-else-if="route.params.runId && run">
        <section>
          <div class="line">
            <h2>{{ modes[run.plan.mode] }}</h2>
            <b>{{ states[run.state.status] }}</b>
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
            <button v-else :disabled="!!busy" @click="launch(run.plan)">
              按此配置再跑
            </button>
          </div>
          <p>
            {{ fmt(run.plan.created) }} · {{ run.plan.model || '参考解' }} ·
            Harbor {{ run.plan.harbor }} · 题库
            {{ run.plan.revision.slice(0, 10) }}
          </p>
          <p v-if="run.plan.commit">amagi-pi 运行版本 · {{ run.plan.commit }}</p>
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
        <section v-if="comparison.length">
          <h2>同题对照</h2>
          <table>
            <thead>
              <tr>
                <th>任务</th>
                <th>轮次</th>
                <th v-for="agent in comparedAgents" :key="agent">{{ harnessNames[agent] || agent }}<small v-if="run.plan.connections?.[agent]"> · {{ run.plan.connections[agent].model }}</small></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="pair in comparison" :key="pair.task + pair.attempt">
                <td>{{ pair.task }}</td>
                <td>{{ pair.attempt }}</td>
                <td v-for="(score, index) in pair.scores" :key="comparedAgents[index]">{{ score }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section>
          <h2>试跑明细</h2>
          <p v-if="!ordered.length">{{ active ? '等待 Harbor 创建试跑记录' : '本次运行未生成试跑记录' }}</p>
          <details v-for="t in ordered" :key="t.artifact">
            <summary>
              <strong>{{ t.task }}</strong
              ><span>{{ t.agent }} · 第 {{ t.attempt }} 次</span
              ><span>{{ t.phase }}</span
              ><b>{{ t.reward?.reward ?? (t.error || !active ? '无评分' : '待判分') }}</b>
            </summary>
            <p>
              {{ t.error || '' }} {{ t.diagnostic || '' }} {{ t.started ? fmt(t.started) : '' }}
              {{ t.finished ? ' → ' + fmt(t.finished) : '' }}
            </p>
            <p>
              本次记录费用 {{ t.cost == null ? '未提供' : '$' + t.cost }} ·
              轨迹{{ t.trajectory ? '已生成' : (t.finished || !active ? '无记录' : '待生成') }}
            </p>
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
        <section>
          <h2>Harbor 汇总</h2>
          <div v-for="j in run.jobs" :key="j.agent + j.attempt">
            <b>{{ j.agent }} · 第 {{ j.attempt }} 次</b>
            <p v-for="(s, k) in j.stats.evals" :key="k">
              {{ s.metrics?.length ? s.metrics : '无评分指标' }} · 记录费用
              {{ j.stats.cost_usd == null ? '未提供' : '$' + j.stats.cost_usd }}
            </p>
          </div>
          <p v-if="run.plan.mode === 'amagi' || (run.plan.mode === 'compare' && comparedAgents.includes('amagi'))">
            Amagi 用量按 Harbor 已记录部分展示，子进程用量可能未计入。
          </p>
        </section>
        <section v-if="preview">
          <div class="line">
            <h2>轨迹末尾</h2>
            <button @click="preview = ''">关闭预览</button>
          </div>
          <pre>{{ preview }}</pre>
        </section>
        <section>
          <h2>最近输出</h2>
          <pre>{{ run.log || (active ? '等待运行输出' : '本次运行无日志输出') }}</pre>
          <code>{{ run.directory }}</code>
        </section>
      </template>
      <p v-else-if="!error">正在读取本机评测环境…</p>
    </template>
  </main>
</template>

<style scoped>
.bench {
  height: 100%;
  overflow: auto;
  padding: 24px clamp(18px, 4vw, 56px);
  color: var(--label);
  background: var(--window);
}
header,
.line,
.history,
summary {
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
}
header,
.launch {
  justify-content: space-between;
}
header {
  margin-bottom: 22px;
}
h1 {
  font-size: 26px;
  margin: 3px 0;
}
h2 {
  font-size: 16px;
  margin: 0 0 12px;
}
.line h2 {
  margin: 0;
}
small,
p,
.history span {
  color: var(--secondary);
}
p {
  font-size: 13px;
  overflow-wrap: anywhere;
}
section {
  background: var(--card);
  border: 1px solid var(--separator);
  border-radius: 12px;
  padding: 18px;
  margin: 14px 0;
}
button,
input,
select {
  font: inherit;
  color: var(--label);
}
button,
select,
input:not([type='checkbox']) {
  border: 1px solid var(--separator);
  background: var(--control);
  border-radius: 6px;
  padding: 7px 10px;
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.primary {
  background: var(--accent);
  color: white;
}
fieldset {
  border: 0;
  padding: 0;
  margin: 16px 0;
}
legend,
.grid label {
  font-size: 13px;
  font-weight: 600;
}
.checks,
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 9px;
  margin-top: 9px;
}
.checks label {
  font-size: 13px;
  display: flex;
  gap: 6px;
  align-items: center;
}
.grid label {
  display: grid;
  gap: 5px;
}
.launch {
  margin-top: 18px;
}
.history,
summary {
  padding: 10px 0;
  border-top: 1px solid var(--separator);
  font-size: 13px;
}
.history span:last-child,
summary b {
  margin-left: auto;
}
summary {
  cursor: pointer;
}
progress {
  width: 100%;
  accent-color: var(--accent);
}
pre {
  white-space: pre-wrap;
  max-height: 250px;
  overflow: auto;
  background: var(--control);
  padding: 10px;
}
code,
pre {
  font-size: 12px;
  overflow-wrap: anywhere;
}
.notice {
  color: var(--danger-strong);
  white-space: pre-wrap;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th,
td {
  text-align: left;
  padding: 8px 5px;
  border-bottom: 1px solid var(--separator);
}
</style>
