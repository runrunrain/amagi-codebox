import { expect, test } from '@playwright/test'
import { ERROR_CODE_AUTH_REVOKED } from '../mobile/src/lib/contract'
import {
  ctl, enterWorkspace, freshDevicePage, pairBrowser, startHarness, stopHarness, watchConsole,
  type CreatedSession, type PairingWindow, type RawIO,
} from './helpers/harness'

// HTTP loopback 属于安全上下文。用 Chromium 本地 DNS 映射模拟手机访问局域网
// HTTP 地址，保留原始 Host、Origin、Cookie 与 WebSocket，无需对局域网监听。
test.use({
  launchOptions: { args: ['--no-proxy-server', '--host-resolver-rules=MAP codebox.test 127.0.0.1'] },
})

test.describe('移动工作区与真实远程代理（确定性 Codex 进程夹具）', () => {
  let harness: Awaited<ReturnType<typeof startHarness>>

  test.beforeEach(async () => { harness = await startHarness({ codexWeb: true }) })
  test.afterEach(async () => { if (harness) await stopHarness(harness.proc) })

  test.describe('Android 局域网 HTTP（Chromium 模拟）', () => {
    test.use({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36',
      viewport: {width: 360, height: 740},
      isMobile: true,
      hasTouch: true,
    })

    test('非安全上下文中完成配对，重载后仍可附着、接管并写入', async ({page, context}) => {
      const { info } = harness
      const origin = info.origin.replace('127.0.0.1', 'codebox.test')
      const session = await ctl<CreatedSession>(info, 'POST', '/control/session', {cliType: 'codex'})
      const win = await ctl<PairingWindow>(info, 'POST', '/pairing-window')
      const pair = page.waitForResponse(res => res.url() === origin + '/api/remote/v1/pairing/complete')
      await page.goto(origin + '/#/connect?code=' + encodeURIComponent(win.code))
      expect(await page.evaluate(() => window.isSecureContext)).toBe(false)
      expect((await pair).status()).toBe(201)
      await expect(page).toHaveURL(origin + '/#/lobby')
      const cookie = (await context.cookies(origin)).find(c => c.name === 'amagi_codebox_device')
      expect(cookie?.httpOnly).toBe(true)
      expect(cookie?.sameSite).toBe('Strict')
      expect(await page.evaluate(() => document.cookie)).not.toContain('amagi_codebox_device')

      await page.reload()
      await expect(page.locator('.session-card')).toBeVisible()
      await expect(page).toHaveURL(origin + '/#/lobby')
      let hasSessionSocket = false
      page.on('websocket', ws => {
        if (ws.url() === origin.replace('http:', 'ws:') + '/ws/v1') hasSessionSocket = true
      })
      await enterWorkspace(page, info, session.sessionId, session.title)
      expect(hasSessionSocket).toBe(true)
      await page.getByRole('button', {name: '接管控制'}).click()
      await expect(page.getByRole('button', {name: '释放控制权'})).toBeVisible()
      const input = page.frameLocator('iframe').getByRole('textbox', {name: '会话输入框'})
      await input.fill('局域网')
      await input.press('Enter')
      await expect(input).toHaveValue('')
      await expect.poll(async () =>
        (await ctl<RawIO>(info, 'GET', '/control/session/' + session.sessionId + '/raw-io')).writeBytes,
      ).toBeGreaterThan(Buffer.byteLength('局域网'))
    })
  })

  test('关闭网页后直接打开设置和大厅，通过现有 Cookie 恢复授权', async ({page, context}) => {
    const {info} = harness
    await pairBrowser(page, info, '重开网页')
    const origin = info.origin
    await page.close()
    const reopened = await context.newPage()
    let pairs = 0
    reopened.on('request', req => { if (req.url().endsWith('/pairing/complete')) pairs++ })
    await reopened.goto(origin + '/#/settings')
    await expect(reopened.getByTestId('host-info-section')).toContainText('已配对')
    await reopened.evaluate(() => localStorage.clear())
    await reopened.goto(origin + '/#/lobby')
    await reopened.reload()
    await expect(reopened.locator('.lobby-page')).toContainText('已配对')
    await expect(reopened).toHaveURL(origin + '/#/lobby')
    expect(pairs).toBe(0)
  })

  test('切换代理期间的 403 不触发重新配对，网络恢复后自动验证', async ({page}) => {
    const {info} = harness
    await pairBrowser(page, info, '切换代理')
    await expect(page.locator('.lobby-page')).toContainText('已配对')
    await page.route('**/host/summary', route => route.fulfill({status: 403, body: 'proxy denied'}))
    await page.goto(info.origin + '/#/connect')
    await expect(page.locator('.diagnosis-title')).toHaveText('网络不可达')
    await expect(page.locator('.status-chips')).not.toContainText('未配对')
    await expect(page.locator('.pair-entries')).toHaveCount(0)
    await page.unroute('**/host/summary')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.locator('.status-chips')).toContainText('授权：已配对')
    await expect(page.locator('.kick-banner')).toHaveCount(0)
  })

  test('重新打开配对链接碰到代理登录页时，不重放旧配对码', async ({page}) => {
    const {info} = harness
    await pairBrowser(page, info, '代理重连')
    await expect(page.locator('.lobby-page')).toContainText('已配对')
    let posts = 0
    page.on('request', req => { if (req.url().endsWith('/pairing/complete')) posts++ })
    await page.route('**/host/summary', route => route.fulfill({status: 401, body: 'sign in'}), {times: 1})
    await page.goto(info.origin + '/#/connect?code=ALREADY-USED')
    await expect(page.locator('.diagnosis-title')).toHaveText('网络不可达')
    expect(page.url()).not.toContain('code=')
    await page.getByRole('button', {name: '重试诊断'}).click()
    await expect(page).toHaveURL(info.origin + '/#/lobby')
    await expect(page.locator('.lobby-page')).toContainText('已配对')
    expect(posts).toBe(0)
  })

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
