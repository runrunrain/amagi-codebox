<template>
  <div class="dictation" :class="{ docked }" @keydown.esc.prevent.stop="cancel">
    <span v-if="error" class="error" role="alert">{{ error }}</span>
    <div class="pill" :class="{ live: phase === 'recording' }">
      <span v-if="phase !== 'idle'" role="status" class="status">
        <template v-if="phase === 'opening'">等待麦克风…</template>
        <template v-else-if="phase === 'transcribing'">正在转录…</template>
        <template v-else>
          <span class="wave" v-if="levels.length" aria-hidden="true">
            <i v-for="(height, i) in levels" :key="i" :style="{ height: height + 'px' }"></i>
          </span>录音中 {{ elapsed }}
        </template>
      </span>
      <button v-if="phase === 'opening' || phase === 'recording'" type="button" aria-label="取消录音" title="取消录音" @click="cancel">×</button>
      <button type="button" class="mic" :aria-label="label" :title="label"
        :disabled="phase === 'transcribing'" @pointerdown="pointerDown" @pointerup="pointerUp"
        @pointercancel="cancel" @click="keyboardClick">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <path v-if="phase === 'recording'" d="m5 12 4.5 4.5L19 7" />
          <g v-else><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-3 0h6"/></g>
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { TranscribeDictation } from '../../../wailsjs/go/main/App'

const props = defineProps<{ insert: (text: string) => boolean; docked?: boolean }>()
const phase = ref<'idle' | 'opening' | 'recording' | 'transcribing'>('idle')
const error = ref('')
const seconds = ref(0)
const levels = ref<number[]>([])
const elapsed = computed(() => Math.floor(seconds.value / 60) + ':' + String(seconds.value % 60).padStart(2, '0'))
const label = computed(() => phase.value === 'recording' ? '完成录音并转录' : '语音听写 · 点击录音，或按住说话')
const MAX_BYTES = 25 * 1024 * 1024
let epoch = 0
let recorder: MediaRecorder | undefined
let timer: ReturnType<typeof setInterval> | undefined
let pointerStart: number | undefined
let meter: AudioContext | undefined

function release() {
  clearInterval(timer)
  if (meter) { void meter.close().catch(() => {}); meter = undefined }
  levels.value = []
  if (!recorder) return
  recorder.onstop = null
  recorder.ondataavailable = null
  recorder.onerror = null
  if (recorder.state !== 'inactive') recorder.stop()
  recorder.stream.getTracks().forEach(track => track.stop())
  recorder = undefined
}

function cancel() {
  epoch++
  pointerStart = undefined
  release()
  phase.value = 'idle'
}
function fail(message: string) {
  cancel()
  error.value = message
}
function finish() {
  if (phase.value === 'opening') { cancel(); return }
  if (phase.value !== 'recording' || !recorder) return
  phase.value = 'transcribing'
  clearInterval(timer)
  if (recorder.state !== 'inactive') recorder.stop()
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('无法读取录音'))
    reader.readAsDataURL(blob)
  })
}

async function start() {
  if (phase.value !== 'idle') return
  const id = ++epoch
  error.value = ''
  seconds.value = 0
  phase.value = 'opening'
  let stream: MediaStream | undefined
  try {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('当前 WebView 不支持麦克风录音')
    }
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (id !== epoch) { stream.getTracks().forEach(track => track.stop()); return }
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type))
    if (!mimeType) throw new Error('当前 WebView 没有可用的录音编码器')
    const rec = new MediaRecorder(stream, { mimeType })
    recorder = rec
    const chunks: Blob[] = []
    let bytes = 0
    rec.ondataavailable = ({ data }) => {
      if (epoch !== id) return
      bytes += data.size
      if (bytes > MAX_BYTES) { fail('录音超过 25 MiB，请分段听写'); return }
      chunks.push(data)
    }
    rec.onerror = () => { if (epoch === id) fail('录音中断，请检查麦克风后重试') }
    rec.onstop = async () => {
      if (epoch !== id) return
      release()
      phase.value = 'transcribing'
      try {
        if (!bytes) throw new Error('录音为空，请再试一次')
        const encoded = await toBase64(new Blob(chunks, { type: mimeType }))
        if (epoch !== id) return
        const text = await TranscribeDictation(encoded, mimeType)
        if (epoch !== id) return
        if (!props.insert(text)) throw new Error('会话输入框尚未就绪')
        phase.value = 'idle'
      } catch (err) { if (epoch === id) fail(String(err)) }
    }
    rec.start(500)
    phase.value = 'recording'
    const started = Date.now()
    let analyser: AnalyserNode | undefined
    try {
      meter = new AudioContext()
      analyser = meter.createAnalyser()
      analyser.fftSize = 256
      meter.createMediaStreamSource(stream).connect(analyser)
      levels.value = Array(14).fill(2)
    } catch { /* The recording can proceed without a level meter. */ }
    const samples = new Uint8Array(256)
    timer = setInterval(() => {
      seconds.value = Math.floor((Date.now() - started) / 1000)
      if (!analyser) return
      analyser.getByteTimeDomainData(samples)
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample - 128)), 0)
      levels.value = [...levels.value.slice(1), Math.min(17, 2 + peak / 3)]
    }, 90)
  } catch (err) {
    stream?.getTracks().forEach(track => track.stop())
    if (epoch !== id) return
    fail(err instanceof DOMException && err.name === 'NotAllowedError'
      ? '麦克风权限未开启，请在系统设置中允许 CodeBox 使用麦克风' : String(err))
  }
}

function pointerDown(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) return
  if (phase.value === 'recording') { finish(); return }
  if (phase.value !== 'idle') return
  pointerStart = performance.now()
  const button = event.currentTarget as HTMLButtonElement
  button.setPointerCapture(event.pointerId)
  void start()
}
function pointerUp() {
  const held = pointerStart !== undefined && performance.now() - pointerStart >= 350
  pointerStart = undefined
  if (held) finish()
}
function keyboardClick(event: MouseEvent) {
  if (event.detail !== 0) return
  if (phase.value === 'idle') void start()
  else if (phase.value === 'recording') finish()
}
onBeforeUnmount(cancel)
</script>

<style scoped>
.dictation { display: flex; justify-content: flex-end; align-items: center; gap: 10px; padding: 2px 16px 5px; color: var(--label); }
.pill { display: inline-flex; align-items: center; gap: 3px; border: 1px solid var(--separator); border-radius: 22px; background: var(--card); }
button { display: grid; place-items: center; border: 0; border-radius: 50%; width: 30px; height: 30px; background: transparent; color: inherit; cursor: pointer; font-size: 20px; touch-action: none; user-select: none; }
button:hover { background: var(--controlHover); }
button:focus-visible { outline: 2px solid var(--accent); }
button:disabled { opacity: .5; }
.mic svg { width: 17px; height: 17px; }
.live .mic { background: var(--label); color: var(--card); }
.status { display: flex; align-items: center; gap: 6px; padding-left: 10px; font-size: 12px; font-variant-numeric: tabular-nums; }
.wave { display: inline-flex; gap: 2px; height: 18px; align-items: center; }
.wave i { width: 2px; border-radius: 2px; background: currentColor; }
.error { color: var(--label); background: var(--card); border-radius: 6px; padding: 2px 6px; font-size: 12px; }

/* The frame and overlay share the host's top-left origin. Anchor the mic,
   not the whole status pill: opening, cancel and the timer grow leftward. */
.dictation.docked { position: absolute; width: 32px; height: 32px; padding: 0; gap: 0; color: #f2f2f5; }
:global(.web-plane-light) .dictation.docked { color: #242428; }
.docked .pill { flex: none; gap: 0; border: 0; background: transparent; }
.docked .mic { width: 32px; height: 32px; }
.docked .mic svg { width: 19px; height: 19px; }
.docked .mic:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
.docked .pill:has(.status), .docked .error { background: var(--card); color: var(--label); box-shadow: 0 1px 6px #0003; }
.docked .status { white-space: nowrap; }
.docked .error { position: absolute; right: 0; bottom: calc(100% + 6px); width: max-content; max-width: min(300px, 60vw); overflow-wrap: anywhere; }
</style>
