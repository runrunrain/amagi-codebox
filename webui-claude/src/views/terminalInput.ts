import type { Terminal, IDisposable } from '@xterm/xterm'

// The public onData event includes both user input and emulator replies to
// program output. In the pinned xterm 6.0.0, coreService signals user input
// immediately before its matching onData (keys, IME, paste and SGR mouse).
// Keep this version-specific bridge covered by a test against the real xterm.
export function onTerminalInput(term: Terminal, send: (data: string) => void): IDisposable {
  const { _core } = term as unknown as {
    _core: {
      coreService: { onUserInput(callback: () => void): IDisposable }
      _keyDownSeen: boolean
      _compositionHelper?: { isComposing: boolean; _isSendingComposition: boolean }
    }
  }
  let fromUser = false
  const origin = _core.coreService.onUserInput(() => { fromUser = true })
  const data = term.onData(text => {
    const forward = fromUser
    fromUser = false
    if (forward) send(text)
  })
  // In screen-reader mode xterm lets DOM input propagate for announcements,
  // but skips standalone insertText from dictation and soft keyboards.
  const textarea = term.textarea
  function onInput(event: Event) {
    const input = event as InputEvent
    const composition = _core._compositionHelper
    if (term.options.screenReaderMode && input.inputType === 'insertText' && input.data &&
        !input.isComposing && !_core._keyDownSeen && !composition?.isComposing && !composition?._isSendingComposition) {
      term.input(input.data, true)
    }
  }
  textarea?.addEventListener('input', onInput)
  return {
    dispose() {
      textarea?.removeEventListener('input', onInput)
      data.dispose()
      origin.dispose()
    },
  }
}
