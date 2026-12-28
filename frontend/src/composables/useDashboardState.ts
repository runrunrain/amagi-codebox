import { reactive } from 'vue'
import * as settingsApi from '../api/settings'
import { usePlatformCapabilities } from './usePlatformCapabilities'

/**
 * 仪表盘状态——在 app 生命周期内跨路由保持
 * 不用 ref 而用 reactive 对象，整体更紧凑
 * 注意：shell 默认值 '' 会在 initDefaults 中由平台能力 defaultShellKey 覆盖
 */
export function startupEngine(value: string): typeof state.engine {
  switch (value) {
    case 'opencode': case 'codex': case 'pi': case 'agy': return value
    default: return 'claudecode'
  }
}

let savedEngine = 'claudecode'
const state = reactive({
  engine: 'claudecode' as 'claudecode' | 'opencode' | 'codex' | 'pi' | 'agy',
  provider: '',
  preset: '',
  openCodePresetKey: '',
  // Codex 独立选择（OpenAI 兼容 provider）
  codexProvider: '',
  codexModel: '',
  // Pi 独立选择（复用 amagi provider，映射到 Pi 内置 provider）
  piProvider: '',
  piModel: '',
  // R4：Pi 登录选择失效锁（会话页 reconcile 写入，启动链读取禁启）。
  // 瞬态运行时状态，不进 persistDefaults 载荷。
  piLoginStale: false,
  agyProvider: '',
  agyModel: '',
  claudeMode: 'embedded',
  openCodeMode: 'embedded',
  codexMode: 'embedded',
  piMode: 'embedded',
  agyMode: 'embedded',
  workDir: '',
  claudeShell: '',
  openCodeShell: '',
  codexShell: '',
  piShell: '',
  agyShell: '',
  claudeCustomShellPath: '',
  openCodeCustomShellPath: '',
  codexCustomShellPath: '',
  piCustomShellPath: '',
  agyCustomShellPath: '',
  initialized: false,
})

function effectiveShell(shell: string, custom: string): string {
  return shell === '__custom__' ? custom.trim() : shell
}

function normalizeShellPathForMatch(p: string): string {
  const trimmed = p.trim()
  if (!trimmed) return ''
  const slashNormalized = trimmed.replace(/\\/g, '/')
  if (/^[a-zA-Z]:\//.test(slashNormalized) || trimmed.includes('\\')) {
    return slashNormalized.toLowerCase()
  }
  return slashNormalized
}

function restoreShell(
  raw: string | undefined,
  fallback: string,
  builtinShells: Array<{ value: string; resolvedPath?: string }>,
  savedShellPaths: Set<string>,
): { shell: string; customPath: string } {
  const trimmed = (raw || '').trim()
  if (!trimmed || trimmed === '__custom__') {
    return { shell: fallback, customPath: '' }
  }
  const normalized = normalizeShellPathForMatch(trimmed)
  for (const builtin of builtinShells) {
    if (builtin.value === trimmed) {
      return { shell: builtin.value, customPath: '' }
    }
    if (builtin.resolvedPath && normalizeShellPathForMatch(builtin.resolvedPath) === normalized) {
      return { shell: builtin.value, customPath: '' }
    }
  }
  if (savedShellPaths.has(trimmed)) {
    return { shell: trimmed, customPath: '' }
  }
  return { shell: '__custom__', customPath: trimmed }
}

export function useDashboardState() {
  const platformCaps = usePlatformCapabilities()

  /**
   * 从后端 GetDashboardDefaults 初始化默认值（仅一次）。
   * 需在平台能力 ensure() 完成后调用。
   */
  async function initDefaults(savedShellPaths: string[] = []) {
    if (state.initialized) return
    try {
      const d = await settingsApi.getDashboardDefaults()
      applyDefaults(d, savedShellPaths)
    } catch (err) {
      console.error('Failed to load dashboard defaults:', err)
    }
  }

  function applyDefaults(d: Awaited<ReturnType<typeof settingsApi.getDashboardDefaults>>, savedShellPaths: string[] = []) {
    savedEngine = state.engine = startupEngine(d.engine)
    const shellFallback = platformCaps.defaultShellKey.value || ''
    const builtinShells = platformCaps.builtinShellOptions.value
    const savedSet = new Set<string>(
      savedShellPaths.map(s => s.trim()).filter(s => !!s && s !== '__custom__'),
    )
    state.provider = d.provider || ''
    state.preset = d.preset || ''
    state.openCodePresetKey = d.openCodePresetKey || ''
    state.codexProvider = d.codexProvider || ''
    state.codexModel = d.codexModel || ''
    state.piProvider = d.piProvider || ''
    state.piModel = d.piModel || ''
    state.piLoginStale = false
    state.agyProvider = d.agyProvider || ''
    state.agyModel = d.agyModel || ''
    state.claudeMode = d.claudeMode || d.mode || 'embedded'
    state.openCodeMode = d.openCodeMode || 'embedded'
    state.codexMode = d.codexMode || 'embedded'
    state.piMode = d.piMode || 'embedded'
    state.agyMode = d.agyMode || 'embedded'

    const claudeShell = restoreShell(d.claudeShell || d.shell, shellFallback, builtinShells, savedSet)
    state.claudeShell = claudeShell.shell
    state.claudeCustomShellPath = claudeShell.customPath

    const openCodeShell = restoreShell(d.openCodeShell || d.shell, shellFallback, builtinShells, savedSet)
    state.openCodeShell = openCodeShell.shell
    state.openCodeCustomShellPath = openCodeShell.customPath

    const codexShell = restoreShell(d.codexShell || d.shell, shellFallback, builtinShells, savedSet)
    state.codexShell = codexShell.shell
    state.codexCustomShellPath = codexShell.customPath

    const piShell = restoreShell(d.piShell || d.shell, shellFallback, builtinShells, savedSet)
    state.piShell = piShell.shell
    state.piCustomShellPath = piShell.customPath

    const agyShell = restoreShell(d.agyShell || d.shell, shellFallback, builtinShells, savedSet)
    state.agyShell = agyShell.shell
    state.agyCustomShellPath = agyShell.customPath
    state.initialized = true
  }

  /**
   * 把当前仪表盘选择持久化到后端 SetDashboardDefaults。
   */
  async function persistDefaults() {
    try {
      const claudeShell = effectiveShell(state.claudeShell, state.claudeCustomShellPath)
      const openCodeShell = effectiveShell(state.openCodeShell, state.openCodeCustomShellPath)
      const codexShell = effectiveShell(state.codexShell, state.codexCustomShellPath)
      const piShell = effectiveShell(state.piShell, state.piCustomShellPath)
      const agyShell = effectiveShell(state.agyShell, state.agyCustomShellPath)
      await settingsApi.setDashboardDefaults({
        engine: savedEngine,
        codexProvider: state.codexProvider,
        codexModel: state.codexModel,
        piProvider: state.piProvider,
        piModel: state.piModel,
        agyProvider: state.agyProvider,
        agyModel: state.agyModel,
        provider: state.provider,
        preset: state.preset,
        openCodeProvider: '',
        openCodePreset: '',
        openCodePresetKey: state.openCodePresetKey,
        mode: state.claudeMode,
        shell: claudeShell,
        claudeMode: state.claudeMode,
        claudeShell,
        openCodeMode: state.openCodeMode,
        openCodeShell,
        codexMode: state.codexMode,
        codexShell,
        piMode: state.piMode,
        piShell,
        agyMode: state.agyMode,
        agyShell,
      })
    } catch (err) {
      console.error('Failed to persist dashboard defaults:', err)
    }
  }

  function reset() {
    savedEngine = state.engine = 'claudecode'
    state.provider = ''
    state.preset = ''
    state.openCodePresetKey = ''
    state.codexProvider = ''
    state.codexModel = ''
    state.piProvider = ''
    state.piModel = ''
    state.piLoginStale = false
    state.agyProvider = ''
    state.agyModel = ''
    state.workDir = ''
    state.claudeShell = ''
    state.openCodeShell = ''
    state.codexShell = ''
    state.piShell = ''
    state.agyShell = ''
    state.claudeCustomShellPath = ''
    state.openCodeCustomShellPath = ''
    state.codexCustomShellPath = ''
    state.piCustomShellPath = ''
    state.agyCustomShellPath = ''
    state.initialized = false
  }

  return {
    state,
    initDefaults,
    applyDefaults,
    persistDefaults,
    reset,
  }
}
