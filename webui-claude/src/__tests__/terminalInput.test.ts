import { describe, expect, it } from 'vitest'
import { Terminal } from '@xterm/xterm'
import { onTerminalInput } from '../views/terminalInput'

describe('terminal input origin', () => {
  it('forwards standalone soft-keyboard text with screen reader announcements enabled', () => {
    const term = new Terminal({ screenReaderMode: true })
    const textarea = new EventTarget()
    Object.defineProperty(term, 'textarea', { get: () => textarea })
    const forwarded: string[] = []
    const bridge = onTerminalInput(term, text => forwarded.push(text))
    const input = (data: string, isComposing: boolean) =>
      textarea.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertText', data, isComposing }))
    try {
      input('未提交', true)
      input('网页输入', false)
      expect(forwarded).toEqual(['网页输入'])
      bridge.dispose()
      input('已经卸载', false)
      expect(forwarded).toHaveLength(1)
    } finally {
      term.dispose()
    }
  })

  it('forwards user text while filtering terminal replies during output replay', async () => {
    const term = new Terminal()
    const all: string[] = []
    const forwarded: string[] = []
    term.onData(data => all.push(data))
    const bridge = onTerminalInput(term, data => forwarded.push(data))
    try {
      term.input('输入', true)
      await new Promise<void>(done => term.write('\x1b[5n', done))
      term.input('\x1b[200~pasted\x1b[201~', true)
      expect(all).toContain('\x1b[0n')
      expect(forwarded).toEqual(['输入', '\x1b[200~pasted\x1b[201~'])
      bridge.dispose()
      term.input('more', true)
      expect(forwarded).toHaveLength(2)
    } finally {
      term.dispose()
    }
  })
})
