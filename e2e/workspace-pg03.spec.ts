import { test, expect } from '@playwright/test'
import { attachWorkspace, openWorkspace, serveWebPlane } from './helpers/webplane'

test('Claude Code renders transcript, structured tool and restored draft within the session page', async ({page}) => {
  const plane = await serveWebPlane(page)
  plane.draft = 'pending'
  plane.messages = [{uuid:'u',kind:'user',isHuman:true,text:'Run build'}, {uuid:'a',kind:'assistant',
    text:'## Build result\n\n```ts\nconst ready = true\n```',
    toolUses:[{id:'t',name:'Read',input:{path:'README.md'}}]}]
  const ws = await attachWorkspace(page)
  const frame = await openWorkspace(page)
  await expect(frame.getByRole('heading', {name:'Build result'})).toBeVisible()
  await expect(frame.locator('pre')).toContainText('ready')
  await expect(frame.getByText('Read', {exact:true}).first()).toBeVisible()
  const box = frame.getByRole('textbox', {name:'会话输入框'})
  await expect(box).toHaveValue('pending')
  await box.fill('run checks')
  await box.press('Enter')
  await expect.poll(() => plane.inputs).toEqual([{text:'run checks',submit:true}])
  await expect(box).toHaveValue('')
  expect(ws.frames.filter(f => f.type === 'input')).toEqual([])
})

test('control denied preserves the input and an acquired session can send it', async ({page}) => {
  const plane = await serveWebPlane(page)
  plane.writable = false
  const ws = await attachWorkspace(page)
  ws.control = 'desktop'
  await page.route('**/api/remote/v1/sessions/sess-1/control/acquire',route=>{
    plane.writable = true
    return route.fulfill({json:{state:'you'}})
  })
  const frame = await openWorkspace(page)
  const box = frame.getByRole('textbox', {name:'会话输入框'})
  await box.fill('request from phone')
  await box.press('Enter')
  await expect(frame.getByRole('alert')).toBeVisible()
  await expect(box).toHaveValue('request from phone')
  expect(plane.inputs).toHaveLength(0)
  await page.getByRole('button',{name:'接管控制'}).click()
  await expect(page.getByRole('button',{name:'释放控制权'})).toBeVisible()
  await box.press('Enter')
  await expect.poll(() => plane.inputs.length).toBe(1)
})

test('natural exit and restart replace the ended iframe without leaving the workspace',async ({page})=>{
  await serveWebPlane(page)
  const ws = await attachWorkspace(page)
  await openWorkspace(page)
  const previous = await page.getByTestId('webplane-frame').elementHandle()
  ws.send({type:'session.state',sessionId:'sess-1',state:'exited',occurredAt:new Date().toISOString()})
  await expect(page.getByTestId('webplane-ended-bar')).toBeVisible()
  await expect(page.getByTestId('webplane-frame')).toHaveAttribute('inert','')
  ws.send({type:'session.state',sessionId:'sess-1',state:'running',restartBoundary:true,seq:1,
    occurredAt:new Date().toISOString()})
  await expect(page.getByTestId('webplane-ended-bar')).toHaveCount(0)
  await expect(page.frameLocator('iframe').getByRole('heading', {name:'Build result'})).toBeVisible()
  expect(await previous!.evaluate(el => el.isConnected)).toBe(false)
})
