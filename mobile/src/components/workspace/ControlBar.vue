<script setup lang="ts">
import { ref } from 'vue';
import type { ControlSnapshot } from '../../lib/contract';

/** E-06 控制提示（design §7 [R2/M-04]）：kind=lost（被收回/被接管）| conflict（acquire 409）。 */
export interface ControlNoticeView {
  kind: 'lost' | 'conflict';
  /** lost：变迁后的权威控制态；conflict：当前权威控制态（未被 409 改变）。 */
  controlState: 'you' | 'desktop' | 'other' | 'none';
  deviceName: string | null;
  text: string;
}

const props = defineProps<{
  control: ControlSnapshot;
  webplaneHint: string | null;
  busy: boolean;
}>();

const emit = defineEmits<{
  acquire: [];
  release: [];
}>();

const submitting = ref(false);

async function run(action: 'acquire' | 'release'): Promise<void> {
  if (submitting.value || props.busy) return;
  submitting.value = true;
  try {
    if (action === 'acquire') emit('acquire');
    else emit('release');
  } finally {
    // 实际请求由 store 执行；此处只防连点一拍。
    setTimeout(() => (submitting.value = false), 400);
  }
}
</script>

<template>
  <div class="control-bar" :data-testid="webplaneHint ? 'webplane-control-hint' : undefined">
    <span class="sr-only">
      <template v-if="webplaneHint">Web 平面输入需要会话控制权。{{ webplaneHint }}</template>
      <template v-else-if="control.state === 'you'">你正在控制</template>
      <template v-else-if="control.state === 'desktop'">桌面端控制中</template>
      <template v-else-if="control.state === 'other'">由 {{ control.deviceName }} 控制</template>
      <template v-else>无人控制</template>
    </span>
    <button v-if="webplaneHint || control.state === 'none'" type="button" class="control-action"
      :data-testid="webplaneHint ? 'webplane-acquire-btn' : undefined"
      :disabled="submitting || busy" @click="run('acquire')">
      {{ webplaneHint ? '接管控制' : '获取控制权' }}
    </button>
    <button v-else-if="control.state === 'you'" type="button" class="control-action control-action--release"
      :disabled="submitting || busy" @click="run('release')" title="释放控制权" aria-label="释放控制权">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6a8 8 0 0 1-14 5l-4-5a1.8 1.8 0 0 1 2.6-2.4L9 15"/>
      </svg><span class="sr-only">释放控制权</span>
    </button>
    <span v-else class="observer">观察中</span>
  </div>
</template>

<style scoped>
.control-bar { flex: none; }
.control-action {
  display: grid;
  place-items: center;
  min-height: 44px;
  min-width: 44px;
  padding: 0 8px;
  border: none;
  border-radius: 22px;
  background: transparent;
  color: var(--VT-accent-strong);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.control-action--release { color: var(--VT-control); background: var(--VT-surface); }
.control-action:disabled { opacity: 0.5; cursor: not-allowed; }
.observer { font-size: 12px; color: var(--VT-text-secondary); }
</style>
