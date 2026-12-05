import { test, expect } from '@playwright/test'
import { attachWorkspace, openWorkspace, serveWebPlane } from './helpers/webplane'

for (const cli of ['codex','opencode','agy']) {
  test(`${cli} renders redraws inside its Web page and sends keys through the plane`, async ({page}) => {
    const plane = await serveWebPlane(page,cli)
    plane.bytes = Buffer.from('before redraw')
    const ws = await attachWorkspace(page,cli)
    const frame = await openWorkspace(page,'/#/terminal/sess-1')
    await expect(page).toHaveURL(/#\/workspace\/sess-1$/)
    const screen = frame.locator('.xterm-accessibility-tree')
    await expect(screen).toContainText('before redraw')
    plane.bytes = Buffer.concat([plane.bytes,Buffer.from('\x1b[2J\x1b[HSelect confirmation')])
    await expect(screen).toContainText('Select confirmation')
    await expect(screen).not.toContainText('before redraw')
    await frame.getByRole('textbox', {name:'Terminal input'}).press('ArrowDown')
    await expect.poll(() => plane.inputs).toEqual([{text:'\x1b[B',submit:false}])
    await page.setViewportSize({width:320,height:490})
    await expect(frame.getByRole('textbox',{name:'会话输入框'})).toBeInViewport()
    expect(ws.frames.filter(f=>f.type==='resize')).toEqual([])
  })
}
