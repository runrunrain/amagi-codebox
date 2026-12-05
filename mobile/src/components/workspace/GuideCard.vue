<script setup lang="ts">
const emit = defineEmits<{ 'open-diagnostic': [] }>();
</script>

<template>
  <details class="guide-card">
    <summary class="guide-summary">工作区指南</summary>
    <p>时间线会整理终端输出。取得控制权后，可以输入指令、确认操作和选择选项。其他设备控制时，可以实时阅读。</p>
    <button type="button" class="guide-diagnostic" @click="emit('open-diagnostic')">查看原始终端</button>
  </details>
</template>

<style scoped>
.guide-card { margin-top: 8px; font-size: 14px; }
.guide-summary { min-height: 44px; padding: 12px 4px; cursor: pointer; }
p { color: var(--VT-text-secondary); line-height: 1.6; }
.guide-diagnostic {
  min-height: 44px;
  padding: 4px;
  background: transparent;
  border: none;
  color: var(--VT-accent);
  cursor: pointer;
}
</style>
