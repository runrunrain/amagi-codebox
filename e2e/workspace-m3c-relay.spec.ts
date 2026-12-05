import { expect, test } from '@playwright/test'
import {
  ctl, enterWorkspace, pairBrowser, startHarness, stopHarness, type CreatedSession, type RawIO,
} from './helpers/harness'
import { installWsRelay } from './helpers/network'
import { protocolSnapshot } from './helpers/session-protocol'

test.describe('真实代理网页在控制连接中断时的恢复', () => {
  let harness: Awaited<ReturnType<typeof startHarness>>
  test.beforeEach(async () => { harness = await startHarness({codexWeb:true}) })
  test.afterEach(async () => { if (harness) await stopHarness(harness.proc) })

  test('丢失控制通道输出后终端仍完整，重连保留未发草稿', async ({page}) => {
    const { info } = harness
    const session = await ctl<CreatedSession>(info,'POST','/control/session',{cliType:'codex'})
    const base = '/control/session/' + session.sessionId
    await ctl(info,'POST',base + '/output',{text:'retained before first visit\r\n'})
    const relay = await installWsRelay(page, '**/ws/v1', {dropFirstServerType:'output'})
    try {
      await pairBrowser(page, info, '恢复测试设备')
      await enterWorkspace(page, info, session.sessionId, session.title)
      await page.getByRole('button',{name:'接管控制'}).click()
      const frame = page.frameLocator('iframe')
      const terminal = frame.locator('.xterm-accessibility-tree')
      await expect(terminal).toContainText('retained before first visit')
      const box = frame.getByRole('textbox',{name:'会话输入框'})
      await box.fill('draft across control outage')
      for (const text of ['missed by control socket','next frame']) {
        await ctl(info,'POST',base + '/output',{text:text + '\r\n'})
        await expect(terminal).toContainText(text)
      }
      await expect.poll(async () => (await protocolSnapshot(page)).gapRanges)
        .toEqual([{fromSeq:2,toSeq:2,state:'recoverable'}])
      await relay.controller.disconnectAll(1011)
      const recovery = page.getByTestId('continuity-banner')
      await expect(recovery).toHaveAttribute('data-state','reconnecting')
      await expect(recovery).toHaveAttribute('data-state','restored',{timeout:5000})
      expect((await protocolSnapshot(page)).gapRanges).toEqual([])
      await expect(box).toHaveValue('draft across control outage')
      await box.press('Enter')
      await expect(box).toHaveValue('')
      expect((await ctl<RawIO>(info,'GET',base + '/raw-io')).writeBytes).toBeGreaterThan('draft across control outage'.length)
    } finally { await relay.cleanup() }
  })

  test('离线时保留网页和输入；恢复网络后读取新输出', async ({page}) => {
    const {info} = harness
    const session = await ctl<CreatedSession>(info,'POST','/control/session',{cliType:'codex'})
    await pairBrowser(page,info,'离线测试设备')
    await enterWorkspace(page, info, session.sessionId, session.title)
    const frame = page.frameLocator('iframe')
    const box = frame.getByRole('textbox',{name:'会话输入框'})
    await box.fill('keep while offline')
    await page.context().setOffline(true)
    const connected = () => page.evaluate(async () => {
      try { return (await fetch('/api/remote/v1/host/summary',{cache:'no-store'})).ok }
      catch { return false }
    })
    try {
      expect(await connected()).toBe(false)
      await ctl(info,'POST','/control/session/' + session.sessionId + '/output',{text:'from disconnected host'})
      await expect(box).toHaveValue('keep while offline')
    } finally { await page.context().setOffline(false) }
    expect(await connected()).toBe(true)
    await expect(frame.locator('.xterm-accessibility-tree')).toContainText('from disconnected host')
    await expect(box).toHaveValue('keep while offline')
  })
})
