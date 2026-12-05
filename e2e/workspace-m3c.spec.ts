import { expect, test } from '@playwright/test'
import { attachWorkspace, openWorkspace, serveWebPlane } from './helpers/webplane'
import { protocolSnapshot } from './helpers/session-protocol'

test('桌面或其他设备接管时显示对应通知和设备名，保留草稿', async ({page}) => {
  await serveWebPlane(page)
  const ws = await attachWorkspace(page)
  const frame = await openWorkspace(page)
  const draft = frame.getByRole('textbox', {name:'会话输入框'})
  await draft.fill('in progress')
  const notice = page.getByTestId('control-notice')
  const takeover = (state: string, deviceName?: string) => ws.send({
    type: 'control.state', sessionId: 'sess-1', state, deviceName,
    reason: state === 'you' ? 'acquired' : 'takeover', occurredAt: new Date().toISOString(),
  })
  takeover('desktop')
  await expect(notice).toHaveAttribute('data-kind', 'lost')
  await expect(notice).toContainText('桌面端已收回控制权')
  takeover('you')
  await expect(notice).toHaveCount(0)
  takeover('other', 'iPad Pro')
  await expect(notice).toContainText('iPad Pro')
  await expect(page.getByTestId('webplane-control-hint')).toContainText('iPad Pro')
  await expect(draft).toHaveValue('in progress')
})

test('主动释放清除持有状态；后续申请发生 409 时显示冲突', async ({page}) => {
  await serveWebPlane(page)
  await attachWorkspace(page)
  await page.route('**/control/release', route => route.fulfill({json:{state:'none'}}))
  await page.route('**/control/acquire', route => route.fulfill({status:409, json:{
    requestId:'r',code:'control.busy',layer:'control',message:'control held',actionHint:'retry',
  }}))
  await openWorkspace(page)
  await page.getByRole('button', {name:'释放控制权'}).click()
  await expect(page.getByTestId('webplane-control-hint')).toContainText('当前无人持有控制权')
  await expect(page.getByTestId('control-notice')).toHaveCount(0)
  await page.getByRole('button', {name:'接管控制'}).click()
  await expect(page.getByTestId('control-notice')).toHaveAttribute('data-kind','conflict')
  await expect(page.getByTestId('control-notice')).toHaveAttribute('data-control-state','none')
})

test('恢复控制连接后保留已显示的 Web 页面和未发送的草稿', async ({page}) => {
  await serveWebPlane(page)
  const ws = await attachWorkspace(page)
  const frame = await openWorkspace(page)
  const box = frame.getByRole('textbox', {name:'会话输入框'})
  await box.fill('draft across reconnect')
  const previous = await page.getByTestId('webplane-frame').elementHandle()
  ws.close(1011)
  const banner = page.getByTestId('continuity-banner')
  await expect(banner).toHaveAttribute('data-state','reconnecting')
  await expect(page.getByRole('button', {name:'释放控制权'})).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(banner).toHaveAttribute('data-state','restored')
  const recovered = await protocolSnapshot(page)
  expect(recovered.timing.R0_R1.budgetStatus).toBe('within_budget')
  await expect(banner).toHaveCount(0, {timeout:6000})
  await expect(box).toHaveValue('draft across reconnect')
  expect(await previous!.evaluate(el => el.isConnected)).toBe(true)
  expect(ws.frames.filter(f => f.type === 'input')).toEqual([])
})

test('控制连接发生终止性错误后禁用控制操作并显示终止原因', async ({page}) => {
  await serveWebPlane(page)
  const ws = await attachWorkspace(page)
  await openWorkspace(page)
  ws.close(1002)
  await expect(page.getByTestId('terminal-banner')).toContainText('连接已终止')
  await expect(page.getByTestId('continuity-banner')).toHaveCount(0)
  await expect(page.getByRole('button', {name:'释放控制权'})).toBeDisabled()
})
