import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const mockGetDashboardDefaults = vi.fn()
const mockSetDashboardDefaults = vi.fn()

vi.mock('../../api/settings', () => ({
  getDashboardDefaults: () => mockGetDashboardDefaults(),
  setDashboardDefaults: (payload: unknown) => mockSetDashboardDefaults(payload),
}))

const mockBuiltinShellOptions = ref([
  { value: 'wsl', label: 'WSL', resolvedPath: 'C:\\Windows\\System32\\wsl.exe', available: true, isDefault: true },
  { value: 'pwsh', label: 'PowerShell 7', resolvedPath: 'pwsh', available: true, isDefault: false },
])
const mockDefaultShellKey = ref('wsl')

vi.mock('../../composables/usePlatformCapabilities', () => ({
  usePlatformCapabilities: () => ({
    builtinShellOptions: mockBuiltinShellOptions,
    defaultShellKey: mockDefaultShellKey,
  }),
}))

import { useDashboardState } from '../../composables/useDashboardState'

describe('useDashboardState', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const { reset } = useDashboardState()
    reset()
  })

  it('keeps the configured startup engine and independent presets across launches', async () => {
    const saved = {
      engine: 'pi', provider: 'a', preset: 'a/one', openCodePresetKey: 'managed',
      codexProvider: 'b', codexModel: 'b/two', piProvider: 'c', piModel: 'c/three',
      agyProvider: 'd', agyModel: 'd/four',
    }
    mockGetDashboardDefaults.mockResolvedValue(saved)
    const { state, initDefaults, persistDefaults } = useDashboardState()
    await initDefaults()
    expect(state).toMatchObject(saved)
    state.engine = 'codex'
    state.codexModel = 'b/new'
    await persistDefaults()
    expect(mockSetDashboardDefaults.mock.calls[0][0]).toMatchObject({ ...saved, codexModel: 'b/new' })
  })

  it('falls back to Claude Code for unknown startup engines', async () => {
    mockGetDashboardDefaults.mockResolvedValue({ engine: 'unknown' })
    const { state, initDefaults } = useDashboardState()
    await initDefaults()
    expect(state.engine).toBe('claudecode')
  })

  it('persists actual custom shell path instead of __custom__ sentinel', async () => {
    mockSetDashboardDefaults.mockResolvedValue(undefined)
    const { state, persistDefaults } = useDashboardState()
    state.claudeShell = '__custom__'
    state.claudeCustomShellPath = '  /opt/homebrew/bin/fish  '
    state.piShell = 'pwsh'
    state.agyShell = '__custom__'
    state.agyCustomShellPath = ''

    await persistDefaults()

    expect(mockSetDashboardDefaults).toHaveBeenCalledTimes(1)
    const payload = mockSetDashboardDefaults.mock.calls[0][0]
    expect(payload.claudeShell).toBe('/opt/homebrew/bin/fish')
    expect(payload.shell).toBe('/opt/homebrew/bin/fish')
    expect(payload.piShell).toBe('pwsh')
    expect(payload.agyShell).toBe('')
    expect(Object.values(payload)).not.toContain('__custom__')
  })

  it('restores custom shell path, saved shell path, and legacy __custom__ sentinel in initDefaults', async () => {
    mockGetDashboardDefaults.mockResolvedValue({
      provider: 'anthropic-main',
      preset: 'anthropic-main/sonnet',
      openCodePresetKey: '',
      mode: 'embedded',
      shell: 'wsl',
      claudeMode: 'embedded',
      claudeShell: '/opt/homebrew/bin/fish',
      openCodeMode: 'embedded',
      openCodeShell: '/usr/local/bin/nu',
      codexMode: 'embedded',
      codexShell: '__custom__',
      piMode: 'embedded',
      piShell: 'pwsh',
      agyMode: 'embedded',
      agyShell: '',
    })

    const { state, initDefaults } = useDashboardState()
    await initDefaults(['/usr/local/bin/nu'])

    // Unknown custom path -> restored into __custom__ + customPath
    expect(state.claudeShell).toBe('__custom__')
    expect(state.claudeCustomShellPath).toBe('/opt/homebrew/bin/fish')
    // Saved shell path in Settings -> restored directly as selected option
    expect(state.openCodeShell).toBe('/usr/local/bin/nu')
    expect(state.openCodeCustomShellPath).toBe('')
    // Legacy __custom__ sentinel -> falls back to platform defaultShellKey
    expect(state.codexShell).toBe('wsl')
    expect(state.codexCustomShellPath).toBe('')
    // Builtin shell -> restored directly
    expect(state.piShell).toBe('pwsh')
    expect(state.piCustomShellPath).toBe('')
    // Empty -> falls back to d.shell ('wsl')
    expect(state.agyShell).toBe('wsl')
    expect(state.agyCustomShellPath).toBe('')
  })

  it('normalizes builtin shell absolute paths in DashboardDefaults back to builtin keys', async () => {
    mockBuiltinShellOptions.value = [
      { value: 'wsl', label: 'WSL', resolvedPath: 'C:\\Windows\\System32\\wsl.exe', available: true, isDefault: true },
      { value: 'zsh', label: 'Zsh', resolvedPath: '/bin/zsh', available: true, isDefault: false },
    ]
    mockGetDashboardDefaults.mockResolvedValue({
      provider: 'anthropic-main',
      preset: 'anthropic-main/sonnet',
      openCodePresetKey: '',
      mode: 'embedded',
      shell: 'wsl',
      claudeMode: 'embedded',
      claudeShell: '/bin/zsh',
      openCodeMode: 'embedded',
      openCodeShell: 'c:/windows/system32/wsl.exe',
      codexMode: 'embedded',
      codexShell: 'C:\\Windows\\System32\\wsl.exe',
      piMode: 'embedded',
      piShell: 'zsh',
      agyMode: 'embedded',
      agyShell: '/bin/zsh',
    })

    const { state, initDefaults } = useDashboardState()
    await initDefaults([])

    expect(state.claudeShell).toBe('zsh')
    expect(state.claudeCustomShellPath).toBe('')
    expect(state.openCodeShell).toBe('wsl')
    expect(state.openCodeCustomShellPath).toBe('')
    expect(state.codexShell).toBe('wsl')
    expect(state.codexCustomShellPath).toBe('')
    expect(state.piShell).toBe('zsh')
    expect(state.piCustomShellPath).toBe('')
    expect(state.agyShell).toBe('zsh')
    expect(state.agyCustomShellPath).toBe('')
  })
})
