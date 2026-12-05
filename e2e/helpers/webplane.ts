import { readFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { expect, type Page } from '@playwright/test'

const output = resolve('internal/claudewebui/dist')
const token = '0123456789abcdef0123456789abcdef'

/** Use the built CodeBox page inside its real sandbox. Only the HTTP/WS data sources are fixtures. */
export async function serveWebPlane(page: Page, appType = 'claudecode') {
  const plane = {
    bytes: Buffer.from('terminal ready'),
    draft: '',
    state: 'available',
    writable: true,
    inputs: [] as { text: string; submit: boolean }[],
    messages: [{ uuid: 'assistant-1', kind: 'assistant', text: '### Build result\n\nAll checks passed.' }] as object[],
  }
  await page.route('**/api/remote/v1/session/sess-1/webui', route => route.fulfill({
    json: { state: plane.state, ...(plane.state === 'available' ? { url: '/webui/sess-1/#/t=' + token } : {}) },
  }))
  const base = '/webui/sess-1/'
  await page.route('**/webui/sess-1/**', async route => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice(base.length)
    const method = route.request().method()
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST, GET, PUT, OPTIONS' }
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (path.startsWith('api/')) {
      const send = (body: object, status = 200) => route.fulfill({ status, headers, json: { v: 1, ...body } })
      if (route.request().headers().authorization !== 'Bearer ' + token) return send({error: 'unauthorized'}, 401)
      switch (path) {
        case 'api/info': return send({ appType, ready: true })
        case 'api/history': return send({ busy: false, cursor: 0, items: plane.messages })
        case 'api/draft':
          if (method === 'PUT' && plane.writable) plane.draft = route.request().postDataJSON().draft
          return send({ draft: plane.draft })
        case 'api/input':
          if (!plane.writable) return send({error: 'control.forbidden'}, 403)
          plane.inputs.push(route.request().postDataJSON())
          return send({ok: true})
        case 'api/terminal': {
          const after = Number(url.searchParams.get('after') ?? -1)
          const reset = after < 0 || after > plane.bytes.length
          return send({cursor: plane.bytes.length, cols: 80, rows: 16, reset,
            data: plane.bytes.subarray(reset ? 0 : after).toString('base64')})
        }
        default: return send({}, 404)
      }
    }
    const file = path === '' ? 'index.html' : 'assets/' + basename(path)
    const contentType = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' }[extname(file)]
    return route.fulfill({ body: readFileSync(join(output, file)), contentType, headers })
  })
  await page.routeWebSocket('**/webui/sess-1/ws/events*', ws => ws.send(JSON.stringify({
    v: 1, kind: 'hello', seq: 0, event: { stream: 'test-run', floor: 1, busy: false },
  })))
  return plane
}

export async function attachWorkspace(page: Page, cliType = 'claudecode') {
  const state = { frames: [] as Record<string, unknown>[], send: (_event: object) => {}, close: (_code: number) => {},
    session: 'running', control: 'you', attached: 0 }
  await page.route('**/api/remote/v1/sessions/sess-1', route => route.fulfill({json: {
    id: 'sess-1', title: cliType + ' test session', cliType, state: state.session, control: {state: state.control},
    earliestSeq: 0, latestSeq: 0, startedAt: new Date().toISOString(), lastActivityAt: new Date().toISOString(), workdir: '/fixture',
  }}))
  await page.routeWebSocket('**/ws/v1', ws => {
    state.send = event => ws.send(JSON.stringify(event))
    state.close = code => ws.close({ code, reason: 'fixture' })
    ws.onMessage(data => {
      const frame = JSON.parse(String(data))
      state.frames.push(frame)
      if (frame.type === 'attach') {
        state.attached++
        state.send({type:'session.attached',requestId:'req-attach',apiVersion:'v1',sessionId:'sess-1',
          earliestSeq:0,latestSeq:0,history:[],inputAckMode:'session-window-v1',
          snapshot:{connection:{state:'connected'},auth:{state:'authorized'},session:{state:state.session},
            control:{state:state.control},history:{state:'continuous'}}})
      }
    })
  })
  return state
}

export async function openWorkspace(page: Page, path = '/#/workspace/sess-1') {
  await page.goto(path)
  await expect(page.getByTestId('webplane-frame')).toBeVisible()
  const frame = page.frameLocator('[data-testid="webplane-frame"]')
  await expect(frame.getByRole('textbox', {name: '会话输入框'})).toBeVisible()
  return frame
}
