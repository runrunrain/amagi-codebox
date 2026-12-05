import { expect, test } from '@playwright/test'

function snapshot(over: Record<string, unknown> = {}) {
  return {
    connection: { state: 'connected' },
    auth: { state: 'authorized' },
    session: { state: 'running' },
    control: { state: 'you' },
    history: { state: 'continuous' },
    ...over,
  }
}

function attached(over: Record<string, unknown> = {}) {
  return {
    type: 'session.attached',
    requestId: 'req-attached',
    apiVersion: 'v1',
    sessionId: 'sess-1',
    history: [],
    earliestSeq: 0,
    latestSeq: 0,
    snapshot: snapshot(),
    inputAckMode: 'session-window-v1',
    ...over,
  }
}

function makeDetail(over: Record<string, unknown> = {}) {
  return {
    id: 'sess-1',
    title: 'Pi · tui-demo',
    cliType: 'pi',
    state: 'running',
    control: { state: 'you' },
    lastActivityAt: new Date().toISOString(),
    workdir: '/users/dev/tui-demo',
    startedAt: new Date(Date.now() - 3_600_000).toISOString(),
    earliestSeq: 0,
    latestSeq: 0,
    ...over,
  }
}


for (const cliType of ['pi', 'claudecode', 'codex', 'opencode', 'agy']) {
  test(`${cliType} 的移动入口和旧终端书签都只显示会话网页`, async ({ page }) => {
    let ready = false
    const writes: string[] = []
    await page.route('**/api/remote/v1/sessions/sess-1', route =>
      route.fulfill({ json: makeDetail({ cliType }) }))
    await page.route('**/api/remote/v1/session/sess-1/webui', route => route.fulfill({
      json: ready ? { state: 'available', url: '/webui/sess-1/#/t=fixture' } : { state: 'unavailable' },
    }))
    await page.route('**/webui/sess-1/?layout=mobile', route => route.fulfill({
      contentType: 'text/html; charset=utf-8', body: '<main>Harness 会话网页</main>',
    }))
    await page.routeWebSocket('**/ws/v1', ws => ws.onMessage(data => {
      const frame = JSON.parse(String(data))
      if (frame.type === 'attach') ws.send(JSON.stringify(attached()))
      if (frame.type === 'resize' || frame.type === 'input') writes.push(frame.type)
    }))

    await page.goto('/#/terminal/sess-1?view=terminal')
    await expect(page).toHaveURL(/#\/workspace\/sess-1$/)
    await expect(page.getByTestId('webplane-unavailable')).toBeVisible()
    ready = true
    await page.getByRole('button', { name: '重新连接' }).click()
    await expect(page.frameLocator('iframe').getByRole('main')).toHaveText('Harness 会话网页')
    await page.getByRole('button', { name: '更多操作' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('.workspace-page .status-bar, .workspace-page .layer-details')).toHaveCount(0)
    await expect(page.getByRole('dialog')).not.toContainText(/终端仿真|时间线视图|诊断视图/)
    await page.getByRole('button', { name: '关闭会话选项' }).click()
    await page.setViewportSize({ width: 320, height: 568 })
    await expect(page.getByTestId('webplane-frame')).toBeVisible()
    await expect(page.locator('.timeline, [data-testid="terminal-host"], .composer-bar')).toHaveCount(0)
    expect(writes).toEqual([])
  })
}
