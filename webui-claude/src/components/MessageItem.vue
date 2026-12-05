<template>
  <div v-if="visible" class="msg" :class="human ? 'msg-user' : 'msg-assistant'">
    <span v-if="human" class="msg-user-bar" aria-hidden="true"></span>
    <div :class="{ 'msg-user-text': human }">
      <details v-if="message.thinking" class="thinking">
        <summary>思考过程</summary>
        <div class="thinking-body">{{ message.thinking }}</div>
      </details>
      <div v-if="message.kind === 'system'" class="system-line">{{ message.text }}</div>
      <div v-else-if="message.text" ref="body" @click="onMarkdownClick"></div>
      <ToolCard v-for="card in message.tools" :key="card.id" :card="card" :compact="compact" />
      <UsageLine v-if="message.usage" :usage="message.usage" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { renderMarkdown, handleCodeFold } from '../amagi-pi/markdown'
import { UiStore } from '../amagi-pi/ui-store'
import type { StreamMessage } from '../state/doc'
import ToolCard from './ToolCard.vue'
import UsageLine from './UsageLine.vue'

const props = defineProps<{ message: StreamMessage; compact?: boolean }>()
const human = computed(() => props.message.kind === 'user' && props.message.isHuman)
const visible = computed(() => Boolean(props.message.text || props.message.thinking || props.message.tools.length || props.message.usage))
const ui = new UiStore()
const body = ref<HTMLElement | null>(null)
watchEffect(() => {
  if (!body.value || !props.message.text) return
  body.value.replaceChildren(renderMarkdown(props.message.text, ui, {
    lineBreaks: 'conversation', scopeKey: props.message.uuid,
  }))
})
function onMarkdownClick(event: MouseEvent) {
  const fold = (event.target as Element).closest<HTMLElement>('[data-toggle="code-fold"]')
  if (fold) handleCodeFold(fold, ui)
}
</script>

<style scoped>
.thinking, .system-line { color: var(--secondary); font-size: 12px; }
.thinking summary { cursor: pointer; }
.thinking-body { white-space: pre-wrap; overflow-wrap: anywhere; padding: 8px; }
.system-line { text-align: center; }
</style>
