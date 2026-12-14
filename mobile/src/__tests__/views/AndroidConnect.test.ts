import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AndroidConnect from '../../views/AndroidConnect.vue'
import { getHostSummary, completePairing, ApiRequestError } from '../../lib/api'
import { useAuthStore } from '../../stores/auth'

const origin = 'http://192.168.1.30:8680'
const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const host = { serverVersion: 'test', apiVersion: 'v1' as const, cliAvailability: [] }
const device = { id: 'phone', name: '手机', pairedAt: '2026-04-04T00:00:00Z' }
const shell = vi.hoisted(() => ({
  home: true, native: vi.fn(), replace: vi.fn(), takeCode: vi.fn(),
  client: { label: '', device: '手机', hosts: [] as {label: string; origin: string; lastUsed: number}[] },
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ replace: shell.replace }) }))
vi.mock('../../lib/android', () => ({
  get isLauncher() { return shell.home },
  isAndroid: true, client: shell.client, native: shell.native, takeCode: shell.takeCode,
}))
vi.mock('../../lib/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../lib/api')>(),
  getHostSummary: vi.fn(),
  completePairing: vi.fn(),
}))

let view: VueWrapper
beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
  shell.home = true
  shell.client.hosts = []
  shell.takeCode.mockReturnValue('')
  localStorage.clear()
})
afterEach(() => { view.unmount() })

describe('Android 连接入口', () => {
  it('离线主页不访问远程 API，确认后只把地址、设备名和一次性材料交给原生端', async () => {
    view = mount(AndroidConnect)
    await view.get('.actions .action:not(.primary)').trigger('click')
    const fields = view.findAll('input')
    await fields[0]!.setValue('192.168.1.30')
    await fields[1]!.setValue(code)
    await view.get('form').trigger('submit')
    expect(getHostSummary).not.toHaveBeenCalled()
    expect(shell.native).toHaveBeenCalledWith('connect', {origin, code, label: '', device: '手机'})
    expect((fields[1]!.element as HTMLInputElement).value).toBe('')
    expect(localStorage.length).toBe(0)
    expect(location.href).not.toContain(code)
  })

  it('改变同一电脑的端口前需忘记原地址，返回键先退出表单', async () => {
    shell.client.hosts = [{label:'电脑', origin, lastUsed: Date.now()}]
    view = mount(AndroidConnect)
    await view.get('.actions .action:not(.primary)').trigger('click')
    await view.get('form input').setValue('192.168.1.30:8681')
    await view.get('form').trigger('submit')
    expect(view.get('[role=alert]').text()).toContain('忘记原连接')
    const back = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    document.dispatchEvent(back)
    await flushPromises()
    expect(back.defaultPrevented).toBe(true)
    expect(shell.native).not.toHaveBeenCalled()
    await view.get('article .icon').trigger('click')
    expect(shell.native).not.toHaveBeenCalled()
    await view.get('.danger').trigger('click')
    expect(shell.native).toHaveBeenCalledWith('forget', {origin})
  })

  it('已有有效 Cookie 时跳过配对，不消耗新码', async () => {
    shell.home = false
    shell.takeCode.mockReturnValue(code)
    vi.mocked(getHostSummary).mockResolvedValue(host)
    view = mount(AndroidConnect)
    await flushPromises()
    expect(useAuthStore().isPaired).toBe(true)
    expect(completePairing).not.toHaveBeenCalled()
    expect(shell.replace).toHaveBeenCalledWith('/lobby')
  })

  it('仅在远端明确返回未配对后提交，保存设备摘要不包含配对码', async () => {
    shell.home = false
    shell.takeCode.mockReturnValue(code)
    vi.mocked(getHostSummary).mockRejectedValue(new ApiRequestError({
      code: 'auth.unpaired', layer: 'auth', message: 'unpaired', requestId: 'req', status: 401, actionHint: 're-pair',
    }))
    vi.mocked(completePairing).mockResolvedValue({device, host})
    view = mount(AndroidConnect)
    await flushPromises()
    expect(completePairing).toHaveBeenCalledTimes(1)
    expect(completePairing).toHaveBeenCalledWith(code, '手机')
    expect(shell.native).toHaveBeenCalledWith('connected', { device: '手机', projection: device })
    expect(localStorage.length).toBe(0)
    expect(shell.replace).toHaveBeenCalledWith('/lobby')
  })

  it('网络不可达时不提交配对码，可退回选择电脑', async () => {
    shell.home = false
    shell.takeCode.mockReturnValue(code)
    vi.mocked(getHostSummary).mockRejectedValue(new Error('offline'))
    view = mount(AndroidConnect)
    await flushPromises()
    expect(view.text()).toContain('无法连接电脑')
    expect(completePairing).not.toHaveBeenCalled()
    await view.get('.back').trigger('click')
    expect(shell.native).toHaveBeenCalledWith('home')
  })
})
