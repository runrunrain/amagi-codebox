import { expect, test } from '@playwright/test'
import { ERROR_CODE_AUTH_REVOKED } from '../mobile/src/lib/contract'
import {
  ctl, enterWorkspace, freshDevicePage, pairBrowser, startHarness, stopHarness, watchConsole,
  type CreatedSession, type RawIO,
} from './helpers/harness'

test.describe('移动工作区与真实远程代理（确定性 Codex 进程夹具）', () => {
  let harness: Awaited<ReturnType<typeof startHarness>>

  test.beforeEach(async () => { harness = await startHarness({ codexWeb: true }) })
  test.afterEach(async () => { if (harness) await stopHarness(harness.proc) })

  test('首访能读取既有输出，持续接收更新，并通过 Web 输入写入会话', async ({page}) => {
    const { info } = harness
    const created = await ctl<CreatedSession>(info, 'POST', '/control/session', { cliType: 'codex' })
    const session = '/control/session/' + created.sessionId
    await ctl(info, 'POST', session + '/output', {text: 'retained output\r\n'})
    await pairBrowser(page, info, '移动控制器')
    await enterWorkspace(page, info, created.sessionId, created.title)
    const frame = page.frameLocator('iframe')
    const screen = frame.locator('.xterm-accessibility-tree')
    await expect(screen).toContainText('retained output')
    await ctl(info, 'POST', session + '/output', {text: 'live output\r\n'})
    await expect(screen).toContainText('live output')
    await page.getByRole('button', {name: '接管控制'}).click()
    const box = frame.getByRole('textbox', {name: '会话输入框'})
    await box.fill('npm test')
    await box.press('Enter')
    await expect(box).toHaveValue('')
    await expect.poll(async () => (await ctl<RawIO>(info, 'GET', session + '/raw-io')).writeBytes).toBeGreaterThan('npm test'.length)
  })

  test('停止并确认后保留最后的会话画面，重新启动后恢复交互', async ({page}) => {
    const { info } = harness
    const created = await ctl<CreatedSession>(info, 'POST', '/control/session', {cliType:'codex'})
    await pairBrowser(page, info, '移动重启设备')
    await enterWorkspace(page, info, created.sessionId, created.title)
    await page.getByRole('button', {name: '接管控制'}).click()
    await page.getByRole('button', {name: '更多操作'}).click()
    await page.getByRole('button', {name: '停止运行'}).click()
    await page.locator('.confirm-dialog').getByRole('button', {name:'停止运行'}).click()
    await expect(page.getByTestId('webplane-ended-bar')).toBeVisible()
    await expect(page.getByTestId('webplane-frame')).toHaveAttribute('inert', '')
    const restart = await page.evaluate(async id => {
      const response = await fetch('/api/remote/v1/sessions/' + id + '/restart', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({confirm: true}),
      })
      return response.status
    }, created.sessionId)
    expect(restart).toBe(200)
    await expect(page.getByTestId('webplane-ended-bar')).toHaveCount(0)
    await expect(page.frameLocator('iframe').getByRole('textbox', {name:'会话输入框'})).toBeVisible()
  })

  test('两台已配对设备同时读取输出，只有控制者可以提交输入', async ({browser}) => {
    const { info } = harness
    const created = await ctl<CreatedSession>(info, 'POST', '/control/session', {cliType: 'codex'})
    const session = '/control/session/' + created.sessionId
    const a = await freshDevicePage(browser)
    const b = await freshDevicePage(browser)
    try {
      await pairBrowser(a, info, '设备 A')
      await enterWorkspace(a, info, created.sessionId, created.title)
      await a.getByRole('button', {name:'接管控制'}).click()
      await expect(a.getByRole('button', {name:'释放控制权'})).toBeVisible()
      await pairBrowser(b, info, '设备 B')
      await enterWorkspace(b, info, created.sessionId, created.title)
      await expect(b.getByTestId('webplane-control-hint')).toContainText('设备 A')
      const observer = b.frameLocator('iframe')
      const box = observer.getByRole('textbox', {name:'会话输入框'})
      await box.fill('blocked')
      await box.press('Enter')
      await expect(observer.getByRole('alert')).toBeVisible()
      await expect(box).toHaveValue('blocked')
      expect((await ctl<RawIO>(info, 'GET', session + '/raw-io')).writeCount).toBe(0)
      await ctl(info, 'POST', session + '/output', {text:'shared broadcast'})
      for (const device of [a,b]) {
        await expect(device.frameLocator('iframe').locator('.xterm-accessibility-tree')).toContainText('shared broadcast')
      }
    } finally {
      await Promise.all([a.context().close(), b.context().close()])
    }
  })

  test('g. revoke 后 1008 device_revoked 真实踢出（CG-01 符号）', async ({ page, context }, testInfo) => {
    const consoleErrors = watchConsole(page)
    const { info } = harness

    // CG-01 (M-008): capture the REAL WS frames to assert that the typed
    // auth.revoked{reason:device_revoked} event is received BEFORE the socket
    // closes — not merely inferred from the 1008 close code / status-bar text.
    const wsFramesReceived: { payload: string; at: number }[] = []
    let wsCloseAt = 0
    page.on('websocket', (ws) => {
      if (new URL(ws.url()).pathname !== '/ws/v1') return
      ws.on('framereceived', (frame) => {
        wsFramesReceived.push({ payload: String(frame.payload), at: Date.now() })
      })
      ws.on('close', () => {
        if (wsCloseAt === 0) wsCloseAt = Date.now()
      })
    })
    // Record /host/summary responses: the auth.revoked event navigates the client
    // to PG-01, whose auth check returns 401 auth.revoked + clears the cookie.
    // Recording (vs a single waitForResponse) is robust to that early nav timing.
    const summaryResponses: { status: number; code: string }[] = []
    page.on('response', async (r) => {
      if (r.url().includes('/host/summary')) {
        let code = ''
        try {
          code = ((await r.json()) as { code?: string }).code ?? ''
        } catch {
          /* ignore body parse failure */
        }
        summaryResponses.push({ status: r.status(), code })
      }
    })

    const created = await ctl<CreatedSession>(info, 'POST', '/control/session', { cliType: 'codex' })
    await pairBrowser(page, info, 'E2E 撤销·待踢设备')
    await enterWorkspace(page, info, created.sessionId, created.title)

    // 控制面撤销该浏览器设备（桌面撤销动作等价物）。
    interface DeviceEntry {
      id: string
      name: string
      pairedAt: string
    }
    const devices = await ctl<DeviceEntry[]>(info, 'GET', '/devices')
    const target = devices.find((d) => d.name === 'E2E 撤销·待踢设备')
    expect(target).toBeDefined()
    await ctl(info, 'POST', '/devices/revoke', { deviceId: target!.id })

    // CG-01 (M-008): 服务端经唯一 writer 先发送 auth.revoked{reason:device_revoked}
    // 再 close 1008。客户端 auth.revoked 处理器（workspace store authLost→
    // revoked → router.replace(connect)）立即清态踢回 PG-01 撤销横幅——比仅凭
    // close code 推断终端原因更强。
    // 1) WS 必须关闭。
    await expect.poll(async () => (wsCloseAt > 0 ? true : false), {
      timeout: 8_000,
      message: 'WS should close after device revoke',
    }).toBe(true)
    // 2) auth.revoked{device_revoked} 事件帧必须先于 WS close 到达（不得仅凭
    //    close code 推断）。
    const arIdx = wsFramesReceived.findIndex(
      (f) => f.payload.includes('"auth.revoked"') && f.payload.includes('"device_revoked"'),
    )
    expect(arIdx, 'expected an auth.revoked{device_revoked} event frame on the WS').toBeGreaterThanOrEqual(0)
    const arAt = wsFramesReceived[arIdx].at
    expect(arAt, 'auth.revoked event must precede the WS close').toBeLessThanOrEqual(wsCloseAt)
    // Validate the frozen event fields.
    const arParsed = JSON.parse(wsFramesReceived[arIdx].payload) as {
      type: string
      reason: string
      occurredAt: string
    }
    expect(arParsed.type).toBe('auth.revoked')
    expect(arParsed.reason).toBe('device_revoked')
    expect(arParsed.occurredAt.length, 'occurredAt must be non-empty').toBeGreaterThan(0)
    // 3) 客户端因 auth.revoked 事件立即到达撤销态（kick banner）。
    await expect(page.locator('.kick-banner')).toContainText('授权已被桌面端撤销', { timeout: 8_000 })
    await page.screenshot({ path: 'test-results/ws-real-revoked-1008.png', fullPage: false })

    // 真实踢出验证：auth.revoked 事件驱动客户端立即到达撤销态；PG-01 的
    // /host/summary auth 校验返回 401 auth.revoked 并清除 device cookie。
    await expect.poll(
      async () => summaryResponses.some((s) => s.status === 401 && s.code === ERROR_CODE_AUTH_REVOKED),
      { timeout: 8_000, message: 'PG-01 /host/summary should return 401 auth.revoked' },
    ).toBe(true)
    // 凭据清除（服务端 401 清 Cookie）。
    await expect.poll(async () => {
      const cs = await context.cookies(info.origin)
      return cs.filter((c) => c.name === 'amagi_codebox_device' && c.value !== '').length
    }, { timeout: 8_000, message: 'device cookie should be cleared after revoke' }).toBe(0)
    // 撤销持久化：整页重载后仍无法进入工作区（被踢回 PG-01 配对面；cookie 已清
    // 除，页面呈现未配对态而非工作区）。
    await page.goto(info.origin)
    await expect(page).toHaveURL(/#\/(connect)?$/)
    await expect(page.getByRole('heading', { name: '还没有配对' })).toBeVisible()
    await page.screenshot({ path: 'test-results/ws-real-revoked-kick.png', fullPage: true })
    expect(consoleErrors).toEqual([])
  })
})
