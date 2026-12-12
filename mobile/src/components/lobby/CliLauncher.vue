<script setup lang="ts">
/**
 * CliLauncher — PG-02 CLI 启动器（M2-B）
 * ---------------------------------------------------------------------------
 * 契约（Task Contract M2-B / design §5.2 index 4 / §5.4）：
 *   · 五类 frozen CLI 卡片（claudecode/opencode/codex/pi/agy），每类独立图标+文字；
 *   · available=false → 禁用并说明原因（宿主未就绪，不伪装可点）；
 *   · 提交中（launching）禁用防连点；
 *   · 启动失败分类由页面级面板呈现（AC-25），本组件只负责触发。
 * ---------------------------------------------------------------------------
 */
import { computed, reactive, ref, watch } from 'vue';
import { CLI_METAS, type CliMeta } from '../../stores/lobby';
import {
  AGY_NATIVE_PROVIDER_REF,
  type CLIAvailability,
  type CLIType,
  type CreateSessionRequest,
  type LaunchSettings,
} from '../../lib/contract';

const props = defineProps<{
  availability: CLIAvailability[];
  /** 当前正在启动的 CLI（防连点）；null = 空闲。 */
  launching: CLIType | null;
  settings?: LaunchSettings;
  refreshingSettings?: boolean;
}>();

const emit = defineEmits<{
  launch: [request: CreateSessionRequest];
  'refresh-settings': [];
}>();

const selectedCLI = ref<CLIType | null>(null);
const draft = reactive({ workdir: '', providerRef: '', presetRef: '', modelRef: '', shellRef: '' });

const cliSettings = computed(() => props.settings?.clis.find((item) => item.cliType === selectedCLI.value));
const defaults = computed(() => cliSettings.value?.defaults);
const defaultPreset = computed(() => cliSettings.value?.presets.find((p) => p.ref === defaults.value?.presetRef));
const defaultProvider = computed(() => defaultPreset.value?.providerRef || defaults.value?.providerRef);

const hasUnlistedDefaultProvider = computed(() =>
  !!defaults.value?.providerRef && !(cliSettings.value?.providers.some((p) => p.ref === defaults.value?.providerRef)));
const hasUnlistedDefaultPreset = computed(() =>
  !!defaults.value?.presetRef && !(cliSettings.value?.presets.some((p) => p.ref === defaults.value?.presetRef)));
const hasUnlistedDefaultShell = computed(() =>
  !!defaults.value?.shellRef && !(props.settings?.shells.some((s) => s.path === defaults.value?.shellRef)));

const providerRef = computed(() => draft.providerRef || defaultProvider.value);
const presets = computed(() => {
  const all = cliSettings.value?.presets ?? [];
  if (providerRef.value) {
    return all.filter((p) => !p.providerRef || p.providerRef === providerRef.value);
  }
  if ((cliSettings.value?.providers.length ?? 0) > 0) {
    return all.filter((p) => !p.providerRef);
  }
  return all;
});
const selectedPreset = computed(() => presets.value.find((p) => p.ref === draft.presetRef));
const inheritedModelLabel = computed(() => {
  const preset = selectedPreset.value ?? defaultPreset.value;
  const label = draft.presetRef || defaults.value?.presetRef ? '跟随终端预设' : '宿主默认模型';
  const model = preset?.modelRef || (!defaults.value?.presetRef && !draft.presetRef && defaults.value?.modelRef);
  return model ? `${label} · ${model}` : label;
});
const selectedProvider = computed(() =>
  cliSettings.value?.providers.find((p) => p.ref === providerRef.value));
const models = computed(() => {
  const candidates = [selectedProvider.value?.defaultModel, ...presets.value
    .filter((p) => !p.providerRef || p.providerRef === providerRef.value).map((p) => p.modelRef)];
  return [...new Set(candidates.filter((model): model is string => !!model))];
});
const showModelOverride = computed(() =>
  (selectedCLI.value === 'codex' || selectedCLI.value === 'pi' || selectedCLI.value === 'agy') &&
  draft.providerRef !== AGY_NATIVE_PROVIDER_REF &&
  selectedProvider.value?.kind !== 'pi-login');

// Omitting presetRef inherits the host recipe; it cannot clear another provider's preset.
const canInheritPreset = computed(() => !draft.providerRef || !defaults.value?.presetRef ||
  !defaultProvider.value || defaultProvider.value === draft.providerRef);
const presetConflict = computed(() => !draft.presetRef && !canInheritPreset.value);
const noPresetsForProvider = computed(() =>
  !!cliSettings.value &&
  cliSettings.value.providers.length > 0 &&
  !!draft.providerRef &&
  presets.value.length === 0);
const launchBlocked = computed(() => presetConflict.value || noPresetsForProvider.value);

function chooseCLI(cliType: CLIType): void {
  selectedCLI.value = cliType;
  draft.workdir = props.settings?.workdirs[0]?.path ?? '';

  const providers = cliSettings.value?.providers ?? [];
  if (providers.length === 0) {
    draft.providerRef = '';
  } else {
    const matchedDefault = providers.find((p) => p.ref === defaultProvider.value);
    if (matchedDefault) {
      draft.providerRef = matchedDefault.ref;
    } else if (!hasUnlistedDefaultProvider.value && !hasUnlistedDefaultPreset.value) {
      const allPresets = cliSettings.value?.presets ?? [];
      const firstWithPreset = providers.find((prov) =>
        allPresets.some((p) => p.providerRef === prov.ref));
      draft.providerRef = firstWithPreset?.ref ?? providers[0].ref;
    } else {
      draft.providerRef = '';
    }
  }

  if (defaultPreset.value && presets.value.some((p) => p.ref === defaultPreset.value?.ref)) {
    draft.presetRef = defaultPreset.value.ref;
  } else if (!hasUnlistedDefaultPreset.value && presets.value.length > 0) {
    draft.presetRef = presets.value[0].ref;
  } else {
    draft.presetRef = '';
  }

  draft.modelRef = '';

  const matchedShell = props.settings?.shells.find((s) => s.path === defaults.value?.shellRef);
  if (matchedShell) {
    draft.shellRef = matchedShell.path;
  } else if (!hasUnlistedDefaultShell.value && (props.settings?.shells.length ?? 0) > 0) {
    draft.shellRef = props.settings!.shells[0].path;
  } else {
    draft.shellRef = '';
  }
}

function applyPreset(): void {
  const selected = selectedPreset.value;
  // A preset key is authoritative. Do not accidentally keep the model from a
  // previously selected/default recipe; the host resolves the preset model and
  // its parameters from the stable key.
  draft.modelRef = '';
  if (selected?.providerRef) draft.providerRef = selected.providerRef;
}

function applyProvider(): void {
  if (!draft.providerRef) {
    draft.presetRef = defaultPreset.value?.ref ?? '';
  } else {
    draft.presetRef = presets.value[0]?.ref ?? '';
  }
  draft.modelRef = '';
}

// A lobby refresh may remove options while the form is open. Never submit a
// stale ref hidden behind a now-blank native select; keep valid selections intact.
watch(() => props.settings, () => {
  if (!selectedCLI.value) return;
  const stale =
    (draft.workdir && !props.settings?.workdirs.some((p) => p.path === draft.workdir)) ||
    (draft.providerRef && !cliSettings.value?.providers.some((p) => p.ref === draft.providerRef)) ||
    (draft.presetRef && !selectedPreset.value) ||
    (draft.modelRef && !models.value.includes(draft.modelRef)) ||
    (draft.shellRef && !props.settings?.shells.some((p) => p.path === draft.shellRef));
  if (stale) {
    chooseCLI(selectedCLI.value);
    return;
  }
  if (!draft.workdir && (props.settings?.workdirs.length ?? 0) > 0) {
    draft.workdir = props.settings!.workdirs[0].path;
  }
  if (!draft.providerRef && !hasUnlistedDefaultProvider.value && (cliSettings.value?.providers.length ?? 0) > 0) {
    const providers = cliSettings.value!.providers;
    const matchedDefault = providers.find((p) => p.ref === defaultProvider.value);
    if (matchedDefault) {
      draft.providerRef = matchedDefault.ref;
    } else if (!hasUnlistedDefaultPreset.value) {
      const allPresets = cliSettings.value?.presets ?? [];
      const firstWithPreset = providers.find((prov) =>
        allPresets.some((p) => p.providerRef === prov.ref));
      draft.providerRef = firstWithPreset?.ref ?? providers[0].ref;
    }
  }
  if (!draft.presetRef && !hasUnlistedDefaultPreset.value && presets.value.length > 0) {
    if (defaultPreset.value && presets.value.some((p) => p.ref === defaultPreset.value?.ref)) {
      draft.presetRef = defaultPreset.value.ref;
    } else {
      draft.presetRef = presets.value[0].ref;
    }
  }
  if (!draft.shellRef && !hasUnlistedDefaultShell.value && (props.settings?.shells.length ?? 0) > 0) {
    const matchedShell = props.settings!.shells.find((s) => s.path === defaults.value?.shellRef);
    draft.shellRef = matchedShell ? matchedShell.path : props.settings!.shells[0].path;
  }
});

function submit(): void {
  if (!selectedCLI.value || !isAvailable(selectedCLI.value) || props.launching || launchBlocked.value) return;
  const request: CreateSessionRequest = { cliType: selectedCLI.value };
  if (draft.workdir.trim()) request.workdir = draft.workdir.trim();
  if (draft.providerRef) request.providerRef = draft.providerRef;
  if (draft.presetRef) request.presetRef = draft.presetRef;
  if (showModelOverride.value && draft.modelRef.trim()) request.modelRef = draft.modelRef.trim();
  if (draft.shellRef) request.shellRef = draft.shellRef;
  emit('launch', request);
}

function isAvailable(cliType: CLIType): boolean {
  return props.availability.some((a) => a.cliType === cliType && a.available);
}

/** 每类 CLI 的独立图标（图形通道；不依赖颜色区分）。 */
const CLI_ICONS: Record<CLIType, string> = {
  // Claude Code：星号笔触
  claudecode: 'M12 3v18M5.6 7.5l12.8 9M18.4 7.5l-12.8 9',
  // OpenCode：尖括号
  opencode: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  // Codex：方块内光标
  codex: 'M4 4h16v16H4zM9 9h6M9 13h4',
  // Pi：希腊字母 π 笔触
  pi: 'M7 8h10M9 8c0 4-1 7-2 8M15 8c0 4 .5 6.5 2 8M5 8c0-2 1-3 3-3h8c2 0 3 1 3 3',
  // Antigravity CLI：带直径线的圆环（O 风格，与 pi 的 π 笔触区分）
  agy: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM8.5 12h7',
};

function cliIcon(meta: CliMeta): string {
  return CLI_ICONS[meta.cliType];
}
</script>

<template>
  <section class="cli-launcher" aria-label="启动新会话">
    <h2 class="launcher-title">启动新会话</h2>
    <div class="launcher-grid">
      <button
        v-for="meta in CLI_METAS"
        :key="meta.cliType"
        type="button"
        class="cli-card"
        :class="{ 'cli-card--disabled': !isAvailable(meta.cliType) }"
        :disabled="!isAvailable(meta.cliType) || launching !== null"
        :aria-pressed="selectedCLI === meta.cliType"
        @click="chooseCLI(meta.cliType)"
      >
        <span class="cli-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path :d="cliIcon(meta)" />
          </svg>
        </span>
        <span class="cli-label">{{ meta.label }}</span>
        <span v-if="launching === meta.cliType" class="cli-state">启动中…</span>
        <span v-else-if="!isAvailable(meta.cliType)" class="cli-state cli-state--unavailable">
          宿主不可用：未安装/未配置，或宿主探测降级中
        </span>
        <span v-else class="cli-state">{{ selectedCLI === meta.cliType ? '已选择' : '配置会话' }}</span>
      </button>
    </div>
    <form v-if="selectedCLI" class="launch-settings" @submit.prevent="submit">
      <div class="settings-heading">
        <strong>{{ CLI_METAS.find((item) => item.cliType === selectedCLI)?.label }} 会话设置</strong>
        <div class="settings-actions">
          <button
            type="button"
            class="settings-refresh"
            :disabled="refreshingSettings"
            @click="emit('refresh-settings')"
          >
            {{ refreshingSettings ? '同步中…' : '同步配置' }}
          </button>
          <button type="button" class="settings-close" aria-label="关闭会话设置" @click="selectedCLI = null">×</button>
        </div>
      </div>
      <label>
        工作目录
        <select class="settings-field" name="workdir" v-model="draft.workdir">
          <option value="">使用宿主默认目录</option>
          <option v-for="item in settings?.workdirs ?? []" :key="item.path" :value="item.path">{{ item.label && item.label !== item.path ? `${item.label} · ${item.path}` : item.path }}</option>
        </select>
      </label>
      <label v-if="(cliSettings?.providers.length ?? 0) > 0">
        服务提供商
        <select class="settings-field" name="providerRef" v-model="draft.providerRef" @change="applyProvider">
          <option v-if="hasUnlistedDefaultProvider || !draft.providerRef" value="">宿主默认{{ defaults?.providerRef ? ` · ${defaults.providerRef}` : '' }}</option>
          <option v-for="item in cliSettings?.providers ?? []" :key="item.ref" :value="item.ref">{{ item.label || item.ref }}</option>
        </select>
      </label>
      <label v-if="(cliSettings?.presets.length ?? 0) > 0">
        预设配置
        <select class="settings-field" name="presetRef" v-model="draft.presetRef" @change="applyPreset" :disabled="!presets.length">
          <option v-if="(hasUnlistedDefaultPreset && canInheritPreset) || !presets.length || !draft.presetRef" value="">{{ launchBlocked ? '暂无匹配预设' : '宿主默认' + (defaults?.presetRef ? ` · ${defaultPreset?.label || defaults.presetRef}` : '') }}</option>
          <option v-for="item in presets" :key="item.ref" :value="item.ref">{{ item.label || item.ref }}</option>
        </select>
      </label>
      <label v-if="showModelOverride">
        模型（可选覆盖）
        <select class="settings-field" name="modelRef" v-model="draft.modelRef" :disabled="!models.length">
          <option value="">{{ inheritedModelLabel }}</option>
          <option v-for="model in models" :key="model" :value="model">{{ model }}</option>
        </select>
      </label>
      <label>
        Shell
        <select class="settings-field" name="shellRef" v-model="draft.shellRef">
          <option value="">{{ defaults?.shellRef ? `宿主默认 · ${defaults.shellRef}` : '使用宿主默认 Shell' }}</option>
          <option v-for="item in settings?.shells ?? []" :key="item.path" :value="item.path">{{ item.label || item.path }}</option>
        </select>
      </label>
      <small v-if="presetConflict" role="status">宿主默认预设不属于当前提供商。请选择匹配的预设，或切换提供商。</small>
      <small v-else-if="noPresetsForProvider" role="status">当前服务提供商暂无匹配预设，请先在桌面端为其配置预设或切换提供商。</small>
      <button class="launch-submit" type="submit" :disabled="launching !== null || !isAvailable(selectedCLI) || launchBlocked">
        {{ launching === selectedCLI ? '启动中…' : '启动会话' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.cli-launcher {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.launcher-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--VT-text);
}

.launcher-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.cli-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-height: 44px;
  padding: 12px 14px;
  border: 1px solid var(--VT-border);
  border-radius: 10px;
  background: var(--VT-surface);
  color: var(--VT-text);
  cursor: pointer;
  text-align: left;
}

.cli-card:active:not(:disabled) {
  background: var(--VT-surface-raised);
}

.cli-card[aria-pressed="true"] {
  border-color: var(--VT-accent-strong);
  box-shadow: inset 0 0 0 1px var(--VT-accent-strong);
}

.cli-card:focus-visible {
  outline: 2px solid var(--VT-accent);
  outline-offset: 2px;
}

.cli-icon {
  color: var(--VT-accent-strong);
}

.cli-label {
  font-size: 14px;
  font-weight: 700;
}

.cli-state {
  font-size: 12px;
  color: var(--VT-text-secondary);
  line-height: 1.4;
}

.cli-state--unavailable {
  color: var(--VT-text-disabled);
}

.cli-card--disabled {
  cursor: not-allowed;
}

.cli-card--disabled .cli-icon {
  color: var(--VT-text-disabled);
}

.cli-card--disabled .cli-label {
  color: var(--VT-text-disabled);
}

.launch-settings {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--VT-border-strong);
  border-radius: 10px;
  background: var(--VT-surface);
}

.settings-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.settings-actions { display: inline-flex; align-items: center; gap: 4px; }
.settings-refresh { min-height: 44px; padding: 0 10px; border: 1px solid var(--VT-border-strong); border-radius: 8px; background: transparent; color: var(--VT-text-secondary); font-size: 12px; font-weight: 600; cursor: pointer; }
.settings-refresh:disabled { opacity: .5; cursor: not-allowed; }
.settings-close { min-width: 44px; min-height: 44px; border: 0; background: transparent; color: var(--VT-text-secondary); font-size: 24px; }
.launch-settings label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; color: var(--VT-text-secondary); font-size: 13px; }
.settings-field { width: 100%; min-width: 0; box-sizing: border-box; min-height: 44px; padding: 9px 10px; border: 1px solid var(--VT-border); border-radius: 8px; background: var(--VT-canvas); color: var(--VT-text); font: inherit; font-size: 16px; text-overflow: ellipsis; }
.settings-field:disabled { color: var(--VT-text-secondary); }
.launch-submit:disabled { opacity: .6; }
.launch-submit { min-height: 44px; border: 0; border-radius: 8px; background: var(--VT-accent-strong); color: white; font-weight: 700; }
.settings-field:focus-visible, .launch-submit:focus-visible, .settings-close:focus-visible, .settings-refresh:focus-visible { outline: 2px solid var(--VT-accent); outline-offset: 2px; }

@media (hover: hover) {
  .cli-card:hover:not(:disabled) {
    background: var(--VT-surface-raised);
    border-color: var(--VT-border-strong);
  }
}

@media (min-width: 480px) {
  .launcher-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cli-card {
    transition: none;
  }
}
</style>
