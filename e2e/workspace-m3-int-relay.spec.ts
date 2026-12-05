// Exercise the session protocol through a real Go remote server and controlled WS faults.
// The mobile Web page itself sends input over the proxied HTTP API (workspace-real.spec.ts).
import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import {
  ctl, enterWorkspace, pairBrowser, startHarness, stopHarness, type CreatedSession, type RawIO,
} from './helpers/harness'
import { installWsRelay } from './helpers/network'
import { protocolSnapshot, sendProtocolInput } from './helpers/session-protocol'

test.describe('真实会话协议的断线重试、回放与输入顺序', () => {
  let harness: Awaited<ReturnType<typeof startHarness>>
  test.beforeEach(async () => { harness = await startHarness({codexWeb:true}) })
  test.afterEach(async () => { if (harness) await stopHarness(harness.proc) })

  async function create() {
    return ctl<CreatedSession>(harness.info, 'POST', '/control/session', {cliType:'codex'})
  }
  async function open(page: Page, session: CreatedSession) {
    await pairBrowser(page, harness.info, '协议回归设备')
    await enterWorkspace(page, harness.info, session.sessionId, session.title)
  }
  const raw = (id: string) => ctl<RawIO>(harness.info, 'GET', '/control/session/' + id + '/raw-io')

  for (const fault of ['input','ack'] as const) {
    test('丢失 ' + fault + ' 后协议输入重新确认，原始写入恰好一次', async ({page}) => {
      const session = await create()
      const relay = await installWsRelay(page, '**/ws/v1', fault === 'input'
        ? {dropClientToServerInputN:1} : {dropFirstServerType:'input.ack'})
      try {
        await open(page, session)
        await page.getByRole('button', {name:'接管控制'}).click()
        await expect(page.getByRole('button', {name:'释放控制权'})).toBeVisible()
        expect(await sendProtocolInput(page, 'run once')).toEqual({accepted:true, draft:''})
        if (fault === 'input') {
          await expect.poll(() => relay.controller.counts.clientToServerDropped).toBe(1)
          await relay.controller.disconnectAll(1011)
          await expect(page.getByTestId('continuity-banner')).toHaveAttribute('data-state','restored')
        }
        await expect.poll(async () => (await protocolSnapshot(page)).outbox.settled).toBe(1)
        expect(relay.controller.counts).toMatchObject({
          sameMessageID:true, distinctRequestIDs:true, inputFramesObserved:2,
          ackFramesObserved:fault === 'ack' ? 2 : 1, ackFramesDropped:fault === 'ack' ? 1 : 0,
        })
        expect((await raw(session.sessionId)).writeCount).toBe(1)
      } finally { await relay.cleanup() }
    })
  }

  test('回放窗口逐出首帧时保留精确的不可恢复区间', async ({page}) => {
    const session = await create()
    const batch = await ctl<{count:number;firstSeq:number}>(harness.info,'POST',
      '/control/session/' + session.sessionId + '/output-many', {count:4097,prefix:'ev'})
    expect(batch).toMatchObject({count:4097, firstSeq:1})
    await open(page, session)
    const snapshot = await protocolSnapshot(page)
    expect(snapshot.gapRanges).toEqual([{fromSeq:1,toSeq:1,state:'exhausted'}])
    expect(snapshot.appliedSeqCounts['1']).toBeUndefined()
    expect(snapshot.frontier).toBe(4097)
  })

  test('断线从缺口前重新订阅，补齐两帧并结算在途输入', async ({page}) => {
    const session = await create()
    const attaches: (number | undefined)[] = []
    page.on('websocket', ws => ws.on('framesent', frame => {
      const payload = JSON.parse(String(frame.payload))
      if (payload.type === 'attach') attaches.push(payload.lastSeq)
    }))
    const relay = await installWsRelay(page, '**/ws/v1', {dropFirstServerType:'output',holdAllClientInputs:true})
    try {
      await open(page, session)
      for (const text of ['first','second']) {
        await ctl(harness.info,'POST','/control/session/' + session.sessionId + '/output', {text})
      }
      await expect.poll(async () => (await protocolSnapshot(page)).gapRanges)
        .toEqual([{fromSeq:1,toSeq:1,state:'recoverable'}])
      await page.getByRole('button', {name:'接管控制'}).click()
      await expect(page.getByRole('button', {name:'释放控制权'})).toBeVisible()
      expect((await sendProtocolInput(page, 'queued')).accepted).toBe(true)
      await expect.poll(() => relay.controller.counts.inputFramesObserved).toBe(1)
      await relay.controller.disconnectAll(1011)
      relay.controller.releaseHolds()
      await expect.poll(async () => (await protocolSnapshot(page)).outbox.settled).toBe(1)
      expect(attaches).toEqual([undefined,0])
      expect(await protocolSnapshot(page)).toMatchObject({
        gapRanges:[], appliedSeqCounts:{'1':1,'2':1}, frontier:2, attachedCount:2,
      })
      expect((await raw(session.sessionId)).writeCount).toBe(1)
    } finally { await relay.cleanup() }
  })

  test('挂起的队列接受 32 项、保留第 33 条草稿，恢复后按序写入', async ({page}) => {
    const session = await create()
    const relay = await installWsRelay(page, '**/ws/v1', {holdAllClientInputs:true})
    try {
      await open(page, session)
      await page.getByRole('button', {name:'接管控制'}).click()
      await expect(page.getByRole('button', {name:'释放控制权'})).toBeVisible()
      let expectedHash = ''
      for (let i = 1; i <= 32; i++) {
        const draft = 'fifo-' + i
        expect(await sendProtocolInput(page, draft)).toEqual({accepted:true,draft:''})
        expectedHash = createHash('sha256').update(expectedHash + draft + '\r').digest('hex')
      }
      const before = relay.controller.counts.inputFramesObserved
      expect(await sendProtocolInput(page, 'fifo-33')).toEqual({accepted:false,draft:'fifo-33'})
      expect(relay.controller.counts.inputFramesObserved).toBe(before)
      expect((await raw(session.sessionId)).writeCount).toBe(0)
      await relay.controller.disconnectAll(1011)
      relay.controller.releaseHolds()
      await expect.poll(async () => (await protocolSnapshot(page)).outbox.settled, {timeout:15000}).toBe(32)
      expect(await raw(session.sessionId)).toMatchObject({writeCount:32,writeOrderChain:expectedHash})
    } finally { await relay.cleanup() }
  })
})
