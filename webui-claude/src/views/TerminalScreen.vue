<template>
  <main class="shell" aria-label="会话输出">
    <div class="turns-wrap">
      <div v-if="notice" class="pill" role="status">{{ notice }}</div>
      <div class="screen-panel" tabindex="0" aria-label="终端屏幕，可横向滚动">
        <div ref="host"></div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { resolvePlaneBase } from '../data/basePath'
import { onTerminalInput } from './terminalInput'

const props = defineProps<{ token: string; ended: boolean; paused?: boolean }>()
const emit = defineEmits<{ ended: []; key: [text: string]; modes: [bracketedPaste: boolean, applicationCursorKeys: boolean]; frame: [lines: string[], cursorY: number, cursorX: number, dimHint: boolean, backgroundAt: (y: number, x: number) => number]; unavailable: [] }>()
const host = ref<HTMLElement | null>(null)
const notice = ref('')
const controller = new AbortController()
const base = resolvePlaneBase(window.location)
let term: Terminal | undefined
let cursor: number | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let input: ReturnType<typeof onTerminalInput> | undefined

// Render at the harness's actual grid size. Multiple desktop/mobile readers
// can have different widths without resizing each other's interactive CLI.
async function refresh() {
  if (!term || props.ended || controller.signal.aborted) return
  if (props.paused) { timer = setTimeout(refresh, 250); return }
  try {
    const query = cursor === undefined ? '' : '?after=' + cursor
    const res = await fetch(base.api('api/terminal') + query, {
      headers: { Authorization: 'Bearer ' + props.token }, signal: controller.signal,
    })
    if (res.status === 410) { emit('ended'); return }
    if (res.status === 404) { emit('unavailable'); return }
    if (!res.ok) throw new Error('read failed')
    const frame = await res.json()
    if (controller.signal.aborted) return
    if (frame.v !== 1 || !Number.isSafeInteger(frame.cursor) || frame.cursor < 0) throw new Error('invalid frame')
    if (frame.reset) term.reset()
    if (frame.cols > 0 && frame.rows > 0 && (frame.cols !== term.cols || frame.rows !== term.rows)) {
      term.resize(frame.cols, frame.rows)
    }
    if (frame.data) {
      const bytes = Uint8Array.from(atob(frame.data), c => c.charCodeAt(0))
      await new Promise<void>(done => term!.write(bytes, done))
    }
    if (cursor === undefined || frame.reset || frame.data) {
      emit('modes', term.modes.bracketedPasteMode, term.modes.applicationCursorKeysMode)
      const buffer = term.buffer.active
      const lines = Array.from({ length: term.rows }, (_, i) => buffer.getLine(buffer.baseY + i)?.translateToString(true) ?? '')
      const prompt = buffer.getLine(buffer.baseY + buffer.cursorY)
      let dimHint = true
      for (let x = buffer.cursorX; prompt && x < prompt.length; x++) {
        const cell = prompt.getCell(x)
        if (cell?.getChars().trim() && !cell.isDim()) {
          dimHint = false
          break
        }
      }
      emit('frame', lines, buffer.cursorY, buffer.cursorX, dimHint,
        (y, x) => buffer.getLine(buffer.baseY + y)?.getCell(x)?.getBgColor() ?? -1)
    }
    cursor = frame.cursor
    notice.value = ''
  } catch {
    if (controller.signal.aborted) return
    notice.value = '正在重新连接终端输出…'
  }
  if (!controller.signal.aborted && !props.ended) {
    timer = setTimeout(refresh, document.hidden || notice.value ? 1500 : 250)
  }
}

onMounted(() => {
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(name).trim()
  const light = document.documentElement.classList.contains('webui-embedded-light')
  term = new Terminal({
    scrollback: 2000, fontSize: 13, minimumContrastRatio: 4.5,
    fontFamily: color('--mono'), screenReaderMode: true,
    theme: { background: color(light ? '--window' : '--termBg'), foreground: color('--label'), cursor: color('--accent-strong') },
  })
  term.open(host.value!)
  input = onTerminalInput(term, text => {
    if (!props.ended) emit('key', text)
  })
  void refresh()
})
onBeforeUnmount(() => {
  controller.abort()
  clearTimeout(timer)
  input?.dispose()
  term?.dispose()
})
</script>

<style scoped>
.screen-panel {
  max-width: 100%;
  overflow: auto;
  padding: 10px;
  background: var(--embed-block, var(--control));
  border: 1px solid var(--separator);
  border-radius: var(--radius-md);
}
.screen-panel :deep(.xterm) { width: max-content; }
.screen-panel :deep(.xterm-viewport) { background-color: transparent; }
</style>
