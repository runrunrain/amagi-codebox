<template>
  <div ref="root" @click="handleToolCardClick($event, ui)"></div>
</template>

<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { UiStore } from '../amagi-pi/ui-store'
import { buildToolCardView, handleToolCardClick } from '../amagi-pi/tool-card'
import { isPlainObject, type ToolInput } from '../amagi-pi/tool-content'
import type { ToolCardModel } from '../state/doc'

const props = defineProps<{ card: ToolCardModel; compact?: boolean }>()
const root = ref<HTMLElement | null>(null)
const ui = new UiStore()
watchEffect(() => {
  if (!root.value) return
  const { id, name, input, status, result } = props.card
  const key = 'tool:' + id
  let args: ToolInput = { kind: 'missing' }
  if (isPlainObject(input)) args = { kind: 'structured', value: input }
  else if (input != null) args = { kind: 'raw', text: typeof input === 'string' ? input : JSON.stringify(input) }
  root.value.replaceChildren(buildToolCardView({
    key: id, toolName: name || '未知工具', target: { short: '', full: '' },
    status: status === 'orphan' ? (result?.isError ? 'failed' : 'success') : status,
    statusLabel: status === 'orphan' ? '仅有结果' : undefined,
    timing: null, children: null, input: args, inputExtent: 'complete',
    result: result ? { text: result.content, phase: 'final', extent: 'complete' } : null,
    presentation: props.compact ? 'compact' : 'main',
    keys: { open: key, md: key + ':md', more: key + ':more', warningsOpen: key + ':warnings',
      argOpen: name => key + ':arg:' + name, resultScope: key + ':result' },
  }, ui))
})
</script>
