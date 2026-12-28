<template>
  <div class="set-card">
    <h2>仪表盘默认配置</h2>
    <p class="set-sub">应用启动时的默认引擎、提供商与启动参数</p>

    <fieldset class="setting-list defaults-list" :disabled="!loaded || saving">
      <div class="setting-row">
        <label for="startup-engine">默认启动引擎</label>
        <select id="startup-engine" class="sel" v-model="defaults.engine">
          <option v-for="e in engineOptions" :key="e.value" :value="e.value === 'claude' ? 'claudecode' : e.value">{{ e.label }}</option>
        </select>
      </div>
      <div class="setting-row">
        <label for="edit-engine">编辑引擎配置</label>
        <select id="edit-engine" class="sel" v-model="activeEngineTab">
          <option v-for="e in engineOptions" :key="e.value" :value="e.value">{{ e.label }}</option>
        </select>
      </div>
      <div class="setting-row" v-if="activeEngineTab === 'opencode'">
        <label>默认 OpenCode 预设</label>
        <select class="sel" v-model="defaults.openCodePresetKey">
          <option value="">本机默认（不启用受管预设）</option>
          <option v-if="defaults.openCodePresetKey && !openCodePresetList.some(p => p.key === defaults.openCodePresetKey)" :value="defaults.openCodePresetKey">不可用 · {{ defaults.openCodePresetKey }}</option>
          <option v-for="p in openCodePresetList" :key="p.key" :value="p.key">
            {{ p.name }}<span v-if="p.bindingCount"> · {{ p.bindingCount }} 绑定</span>
          </option>
        </select>
      </div>

      <div v-else class="setting-row">
        <label for="engine-preset">默认提供商与预设</label>
        <select id="engine-preset" class="sel" v-model="selectedPreset">
          <option value="">{{ activeEngineTab === 'agy' ? '使用本机认证' : '自动选择' }}</option>
          <option v-if="selectedPreset && !availablePresets.some(p => p.key === selectedPreset)" :value="selectedPreset">
            不可用 · {{ selectedPreset }}
          </option>
          <option v-for="p in availablePresets" :key="p.key" :value="p.key">
            {{ p.provider }} / {{ p.label }} {{ p.model ? '· ' + p.model : '' }}
          </option>
        </select>
      </div>
      <div class="setting-row">
        <label>启动模式</label>
        <Segmented
          :model-value="currentEngineMode"
          @update:model-value="(v) => (currentEngineMode = v)"
          :options="launchModeOptions"
        />
      </div>

      <div class="setting-row" v-if="currentEngineMode === 'embedded'">
        <label>默认 Shell</label>
        <select class="sel" v-model="currentEngineShell">
          <option v-for="s in shellOptions" :key="s.value" :value="s.value">{{ s.label }}</option>
        </select>
      </div>

    </fieldset>

    <div class="card-footer">
      <AppButton variant="primary" :disabled="saving || !loaded" @click="saveDefaults">
        {{ saving ? '保存中...' : '保存默认配置' }}
      </AppButton>
      <span class="footer-hint">保存后应用到会话设置，启动会话时会记住最新配置</span>
    </div>
  </div>

  <div class="set-card">
    <h2>提交总结模型</h2>
    <p class="set-sub">终端页提交/推送弹窗中 AI 生成提交信息所用的模型，仅支持 OpenAI 兼容 Provider 的预设；若预设模型为空则使用该 Provider 默认模型</p>

    <div class="setting-list">
      <div class="setting-row">
        <label>模型预设</label>
        <select
          class="sel"
          v-model="commitSummaryPreset"
          :disabled="savingPreset || presetLoading"
          @change="saveCommitSummaryPreset"
        >
          <option value="">未设置（禁用 AI 生成）</option>
          <option v-for="opt in commitPresetOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
      </div>
    </div>

    <div class="card-footer">
      <span class="footer-hint">选中即保存，立即生效</span>
    </div>
  </div>

  <div v-if="platformCaps.systemProxyControlSupported.value" class="set-card">
    <h2>系统显式代理</h2>
    <p class="set-sub">控制系统级 HTTP(S) 显式代理（Windows Internet Settings）。开启后浏览器等遵循系统代理的应用经下方端点出站；关闭仅摘除开关并保留地址，重新开启免重填。CLI 会话的代理注入不受此开关影响</p>

    <div class="setting-list">
      <div class="setting-row">
        <label>代理开关</label>
        <div class="proxy-toggle">
          <span v-if="proxyStatus.enabled" class="proxy-state on">
            已开启<template v-if="proxyStatus.host"> · {{ proxyStatus.host }}:{{ proxyStatus.port }}</template><template v-if="!proxyStatus.reachable"> · 代理进程未响应</template>
          </span>
          <span v-else class="proxy-state">已关闭</span>
          <Switch :model-value="proxyStatus.enabled" :disabled="proxyToggling" @update:model-value="onToggleSystemProxy" />
        </div>
      </div>

      <div class="setting-row">
        <label>代理主机</label>
        <TextInput v-model="proxyHost" placeholder="127.0.0.1" class="proxy-input" />
      </div>

      <div class="setting-row">
        <label>代理端口</label>
        <TextInput v-model="proxyPort" placeholder="5800" class="proxy-input port" />
      </div>
    </div>

    <div class="card-footer">
      <AppButton :disabled="savingProxyEndpoint" @click="saveProxyEndpoint">
        {{ savingProxyEndpoint ? '保存中...' : '保存代理地址' }}
      </AppButton>
      <span class="footer-hint">开关即时生效；地址保存后于下次开启时写入</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { GetProviders, GetOpenCodePresets } from '../../../wailsjs/go/config/ConfigService'
import { GetMergedTerminalPresets } from '../../../wailsjs/go/main/App'
import { config, settings } from '../../../wailsjs/go/models'
import {
  getDashboardDefaults,
  setDashboardDefaults,
  getCommitSummaryPreset,
  setCommitSummaryPreset,
} from '../../api/settings'
import { useProviderStore } from '../../stores/provider'
import { startupEngine, useDashboardState } from '../../composables/useDashboardState'
import { getPiLoginProviders, getPiLoginPresets, piLoginSelections } from '../../api/piLogin'
import { useToast } from '../../composables/useToast'
import { usePlatformCapabilities } from '../../composables/usePlatformCapabilities'
import { defaultEngineOptions as engineOptions, useDefaultEngineSettings } from '../../composables/useDefaultEngineSettings'
import {
  getSystemProxyStatus,
  setSystemProxyEnabled,
  setSystemProxyEndpoint,
} from '../../api/systemProxy'
import Segmented from '../../components/ui/Segmented.vue'
import AppButton from '../../components/ui/AppButton.vue'
import Switch from '../../components/ui/Switch.vue'
import TextInput from '../../components/ui/TextInput.vue'
import { errorMessage } from '../../utils/format'

const { showSuccess, showError } = useToast()
const platformCaps = usePlatformCapabilities()

type Provider = config.Provider

interface MergedPresetEntry { key: string; label: string; provider: string; model: string }
interface OpenCodePresetSummary { key: string; name: string; description: string; bindingCount: number }

const providers = ref<Record<string, Provider>>({})
const settingsMergedPresets = ref<MergedPresetEntry[]>([])
const openCodePresetList = ref<OpenCodePresetSummary[]>([])
const saving = ref(false)

// ---- 提交总结模型（AI 生成提交信息；数据源：provider store openai 桶 mergedPresets）----
const providerStore = useProviderStore()
const commitSummaryPreset = ref('')
const savingPreset = ref(false)
const presetLoading = computed(() => providerStore.loadingPresets)

/** value 为 stable key（provider/preset 格式）；label 附模型名便于识别 */
const commitPresetOptions = computed(() =>
  providerStore.codexPresets.map((mp) => {
    const value = mp.key || `${mp.provider}/${mp.label}`
    return { value, label: mp.model ? `${value} · ${mp.model}` : value }
  }),
)

async function saveCommitSummaryPreset() {
  savingPreset.value = true
  try {
    await setCommitSummaryPreset(commitSummaryPreset.value)
    showSuccess(commitSummaryPreset.value ? '提交总结模型已保存' : '已禁用 AI 生成提交信息')
  } catch (err: unknown) {
    showError('保存提交总结模型失败: ' + errorMessage(err))
  } finally {
    savingPreset.value = false
  }
}

const defaults = reactive({
  engine: 'claudecode',
  codexProvider: '', codexModel: '',
  piProvider: '', piModel: '',
  agyProvider: '', agyModel: '',
  provider: '',
  preset: '',
  openCodePresetKey: '',
  claudeMode: 'embedded',
  claudeShell: '',
  openCodeMode: 'embedded',
  openCodeShell: '',
  codexMode: 'embedded',
  codexShell: '',
  piMode: 'embedded',
  piShell: '',
  agyMode: 'embedded',
  agyShell: '',
})

const loaded = ref(false)
const dashboard = useDashboardState()
const openAI = ref<MergedPresetEntry[]>([])
const pi = ref<MergedPresetEntry[]>([])
const availablePresets = computed(() => {
  switch (activeEngineTab.value) {
    case 'pi': return pi.value
    case 'codex': return openAI.value
    case 'agy': return openAI.value.filter(p =>
      providers.value[p.provider]?.openai?.wire_api?.trim().toLowerCase() !== 'responses')
    default: return settingsMergedPresets.value
  }
})
const presetFields = {
  claude: ['provider', 'preset'],
  codex: ['codexProvider', 'codexModel'],
  pi: ['piProvider', 'piModel'],
  agy: ['agyProvider', 'agyModel'],
} as const
const selectedPreset = computed({
  get() {
    const engine = activeEngineTab.value as keyof typeof presetFields
    return presetFields[engine] ? defaults[presetFields[engine][1]] : ''
  },
  set(key: string) {
    const pair = presetFields[activeEngineTab.value as keyof typeof presetFields]
    if (!pair) return
    const [provider, model] = pair
    defaults[provider] = availablePresets.value.find(p => p.key === key)?.provider || ''
    defaults[model] = key
  },
})

const launchModeOptions = computed(() =>
  platformCaps.launchModes.value.map((m) => ({ value: m.value, label: m.label })),
)

const shellOptions = computed(() => {
  const options = platformCaps.builtinShellOptions.value.map(({ value, label }) => ({ value, label }))
  const current = currentEngineShell.value
  if (current && !options.some(s => s.value === current)) options.push({ value: current, label: current })
  return options
})

const { activeEngineTab, currentEngineMode, currentEngineShell } = useDefaultEngineSettings(defaults)

async function loadData() {
  const [providersResult, anthropic, openai, login] = await Promise.allSettled([
    GetProviders(), GetMergedTerminalPresets('anthropic'), GetMergedTerminalPresets('openai'),
    Promise.all([getPiLoginProviders(), getPiLoginPresets()]),
  ])
  if (providersResult.status === 'fulfilled') providers.value = providersResult.value || {}
  const claude = anthropic.status === 'fulfilled' ? anthropic.value || [] : []
  settingsMergedPresets.value = claude
  openAI.value = openai.status === 'fulfilled' ? openai.value || [] : []
  const logins = login.status === 'fulfilled' ? piLoginSelections(login.value[0] || [], login.value[1] || {}) : []
  const choices = [...openAI.value, ...claude.filter(p => p.harness_sync), ...logins]
  const seen = new Set<string>()
  pi.value = choices.filter(p => !seen.has(p.key) && seen.add(p.key))
  if ([providersResult, anthropic, openai, login].some(r => r.status === 'rejected')) {
    showError('部分引擎预设加载失败，已保留原配置')
  }
  try {
    const map = await GetOpenCodePresets()
    const list: OpenCodePresetSummary[] = []
    for (const [key, preset] of Object.entries(map || {})) {
      list.push({
        key,
        name: preset.name || key,
        description: preset.description || '',
        bindingCount: preset.bindings ? Object.keys(preset.bindings).length : 0,
      })
    }
    openCodePresetList.value = list
  } catch (err) {
    console.error('load opencode presets:', err)
    openCodePresetList.value = []
  }
  // 提交总结模型：确保 provider store openai 预设已加载（已加载则跳过），并读取当前设置
  void providerStore.loadPresets('openai')
  try {
    commitSummaryPreset.value = await getCommitSummaryPreset()
  } catch (err) {
    console.error('load commit summary preset:', err)
  }
  try {
    const d = await getDashboardDefaults()
    const shellFallback = platformCaps.defaultShellKey.value || ''
    defaults.engine = startupEngine(d.engine)
    activeEngineTab.value = defaults.engine === 'claudecode' ? 'claude' : defaults.engine
    defaults.codexProvider = d.codexProvider || ''
    defaults.codexModel = d.codexModel || ''
    defaults.piProvider = d.piProvider || ''
    defaults.piModel = d.piModel || ''
    defaults.agyProvider = d.agyProvider || ''
    defaults.agyModel = d.agyModel || ''
    defaults.provider = d.provider || ''
    defaults.preset = d.preset || ''
    defaults.openCodePresetKey = d.openCodePresetKey || ''
    defaults.claudeMode = d.claudeMode || d.mode || 'embedded'
    defaults.claudeShell = d.claudeShell || d.shell || shellFallback
    defaults.openCodeMode = d.openCodeMode || 'embedded'
    defaults.openCodeShell = d.openCodeShell || d.shell || shellFallback
    defaults.codexMode = d.codexMode || 'embedded'
    defaults.codexShell = d.codexShell || d.shell || shellFallback
    defaults.piMode = d.piMode || 'embedded'
    defaults.piShell = d.piShell || d.shell || shellFallback
    defaults.agyMode = d.agyMode || 'embedded'
    defaults.agyShell = d.agyShell || d.shell || shellFallback
    loaded.value = true
  } catch (err) {
    showError('读取默认配置失败：' + errorMessage(err))
  }
}

async function saveDefaults() {
  saving.value = true
  try {
    const payload = settings.DashboardDefaults.createFrom({
      ...defaults, mode: defaults.claudeMode, shell: defaults.claudeShell,
    })
    await setDashboardDefaults(payload)
    dashboard.applyDefaults(payload)
    showSuccess('默认值已保存')
  } catch (err: unknown) {
    showError('保存失败: ' + errorMessage(err))
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await platformCaps.ensure()
  await loadData()
  void loadSystemProxy()
})

// ---- 系统显式代理（Windows；capabilities 门控，卡片仅在支持时渲染）----
const proxyStatus = reactive({
  supported: false,
  enabled: false,
  host: '',
  port: 0,
  reachable: false,
  configuredHost: '',
  configuredPort: 0,
})
const proxyHost = ref('')
const proxyPort = ref('')
const proxyToggling = ref(false)
const savingProxyEndpoint = ref(false)

async function loadSystemProxy() {
  try {
    const status = await getSystemProxyStatus()
    Object.assign(proxyStatus, status)
    // 编辑框绑定持久化端点（后端已归一为非零默认）；已配置值与实时值解耦展示。
    if (!proxyHost.value && !proxyPort.value) {
      proxyHost.value = status.configuredHost || ''
      proxyPort.value = status.configuredPort ? String(status.configuredPort) : ''
    }
  } catch (err) {
    console.error('load system proxy status:', err)
  }
}

async function onToggleSystemProxy(enabled: boolean) {
  proxyToggling.value = true
  try {
    const status = await setSystemProxyEnabled(enabled)
    Object.assign(proxyStatus, status)
    showSuccess(enabled ? '系统代理已开启' : '系统代理已关闭')
  } catch (err: unknown) {
    showError('切换系统代理失败: ' + errorMessage(err))
    // 失败时回读真实状态，避免开关停留在乐观值。
    void loadSystemProxy()
  } finally {
    proxyToggling.value = false
  }
}

async function saveProxyEndpoint() {
  const port = parseInt(proxyPort.value, 10)
  if (!Number.isFinite(port)) {
    showError('代理端口必须是数字')
    return
  }
  savingProxyEndpoint.value = true
  try {
    await setSystemProxyEndpoint(proxyHost.value.trim(), port)
    showSuccess('代理地址已保存')
    await loadSystemProxy()
  } catch (err: unknown) {
    showError('保存代理地址失败: ' + errorMessage(err))
  } finally {
    savingProxyEndpoint.value = false
  }
}
</script>

<style scoped>
.set-card {
  background: var(--card);
  border: 1px solid var(--separator);
  border-radius: 14px;
  padding: 20px 24px;
  box-shadow: var(--shadow);
}

.set-card h2 {
  font-size: 17px;
  font-weight: 600;
  color: var(--label);
  margin-bottom: 4px;
}

.set-sub {
  font-size: 12px;
  color: var(--tertiary);
  margin-bottom: 14px;
}

.setting-list {
  display: flex;
  flex-direction: column;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-top: 1px solid var(--separator);
}

.defaults-list { border: 0; padding: 0; margin: 0; min-width: 0; }
.defaults-list .setting-row { flex-wrap: wrap; }
.setting-row :deep(.seg) { white-space: nowrap; padding-inline: 12px; }

.setting-row:first-child {
  border-top: none;
}

.setting-row label {
  font-size: 14px;
  color: var(--secondary);
}

.sel {
  appearance: none;
  -webkit-appearance: none;
  width: min(320px, 60%);
  min-width: 0;
  max-width: 320px;
  padding: 7px 30px 7px 12px;
  font-size: 13px;
  font-family: inherit;
  color: var(--label);
  background: var(--control);
  border: 1px solid var(--separator);
  border-radius: 8px;
  background-image: linear-gradient(45deg, transparent 50%, var(--tertiary) 50%),
    linear-gradient(135deg, var(--tertiary) 50%, transparent 50%);
  background-position: calc(100% - 16px) center, calc(100% - 11px) center;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  cursor: pointer;
}

.sel:focus {
  outline: none;
  border-color: var(--accent);
}

.sel:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.card-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}

.footer-hint {
  font-size: 11px;
  color: var(--tertiary);
}

.proxy-toggle {
  display: flex;
  align-items: center;
  gap: 12px;
}

.proxy-state {
  font-size: 12px;
  color: var(--tertiary);
}

.proxy-state.on {
  color: var(--secondary);
}

.proxy-input {
  width: min(320px, 60%);
  min-width: 0;
  max-width: 320px;
}

.proxy-input.port {
  max-width: 120px;
}
</style>
