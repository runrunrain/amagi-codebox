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
import { computed, nextTick, reactive, ref, watch } from 'vue';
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
  syncError?: boolean;
}>();

const emit = defineEmits<{
  launch: [request: CreateSessionRequest];
  'refresh-settings': [];
}>();

const selectedCLI = ref<CLIType | null>(null);
const form = ref<HTMLFormElement | null>(null);
const grid = ref<HTMLElement | null>(null);
const availableCount = computed(() => CLI_METAS.filter(({ cliType }) => isAvailable(cliType)).length);
const settingsChanged = ref(false);
const explicitDefault = reactive({ workdir: false, shell: false });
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
const launchBlocked = computed(() => presetConflict.value || noPresetsForProvider.value || props.refreshingSettings);

async function openSettings(cliType: CLIType) {
  if (props.launching || !isAvailable(cliType)) return;
  if (selectedCLI.value !== cliType) chooseCLI(cliType);
  await nextTick();
  form.value?.scrollIntoView?.({ block: 'nearest' });
}

function closeSettings(): boolean {
  if (!selectedCLI.value) return false;
  if (props.launching) return true;
  grid.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
  selectedCLI.value = null;
  return true;
}

defineExpose({ closeSettings });

function chooseCLI(cliType: CLIType): void {
  selectedCLI.value = cliType;
  settingsChanged.value = false;
  explicitDefault.workdir = explicitDefault.shell = false;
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
    settingsChanged.value = true;
    return;
  }
  if (!draft.workdir && !explicitDefault.workdir && (props.settings?.workdirs.length ?? 0) > 0) {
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
  if (!draft.shellRef && !explicitDefault.shell && !hasUnlistedDefaultShell.value && (props.settings?.shells.length ?? 0) > 0) {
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
  claudecode: 'M12 2v20M5 5l14 14M19 5 5 19M2 12h20M8.5 3 15 21M21 8l-18 8M16 3 8 21M3 8l18 8',
  // OpenCode：尖括号
  opencode: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  codex: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 9l3 3-3 3M13 15h4',
  // Pi：希腊字母 π 笔触
  pi: 'M3 9c.5-2 2-3 4-3h14M9 6c0 6-.5 11-3 13M15 6v10c0 3 3 4 5 1',
  agy: 'M2 19C8 17 7 5 12 5s4 12 10 14M8 16c2-3 6-3 8 0',
};
const compactLabels: Partial<Record<CLIType, string>> = { claudecode: 'Claude', agy: 'Agy' };

function cliIcon(meta: CliMeta): string {
  return CLI_ICONS[meta.cliType];
}
</script>

<template>
  <section class="cli-launcher" aria-label="启动新会话">
    <div class="launcher-heading">
      <h2 class="launcher-title">启动新会话</h2>
      <span>{{ availableCount }} / {{ CLI_METAS.length }} 可用</span>
    </div>
    <div class="launcher-grid" ref="grid">
      <button
        v-for="meta in CLI_METAS"
        :key="meta.cliType"
        type="button"
        class="cli-card"
        :class="{ 'cli-card--disabled': !isAvailable(meta.cliType) }"
        :disabled="!isAvailable(meta.cliType) || launching !== null"
        :aria-pressed="selectedCLI === meta.cliType"
        @click="openSettings(meta.cliType)"
      >
        <span class="cli-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path :d="cliIcon(meta)" />
          </svg>
        </span>
        <span class="cli-label" :class="{ 'full-label': compactLabels[meta.cliType] }">{{ meta.label }}</span>
        <span v-if="compactLabels[meta.cliType]" class="cli-label short-label" aria-hidden="true">{{ compactLabels[meta.cliType] }}</span>
        <span v-if="launching === meta.cliType" class="sr-only">启动中…</span>
        <span v-else-if="!isAvailable(meta.cliType)" class="sr-only">
          宿主不可用：未安装/未配置，或宿主探测降级中
        </span>
      </button>
    </div>
    <p v-if="availableCount < CLI_METAS.length && !selectedCLI" class="availability-note">
      {{ availableCount ? '灰色工具在电脑上不可用，请检查安装和配置。' : '暂时没有可用工具。请在电脑上检查安装和配置，再刷新。' }}
    </p>
    <form v-if="selectedCLI" ref="form" class="launch-settings" @submit.prevent="submit">
      <div class="settings-heading">
        <strong>{{ CLI_METAS.find((item) => item.cliType === selectedCLI)?.label }} 会话设置</strong>
        <div class="settings-actions">
          <button
            type="button"
            class="settings-refresh"
            :disabled="refreshingSettings || !!launching"
            @click="emit('refresh-settings')"
          >
            {{ refreshingSettings ? '同步中…' : '同步配置' }}
          </button>
          <button type="button" class="settings-close" aria-label="关闭会话设置" :disabled="!!launching" @click="closeSettings">×</button>
        </div>
      </div>
      <small v-if="syncError" role="alert">未能同步配置。当前仍显示上次的选项，请检查连接后重试。</small>
      <small v-else-if="settingsChanged" role="status">原选项已失效。已更新为可用配置，请核对后启动。</small>
      <small v-if="!isAvailable(selectedCLI)" role="alert">该工具在电脑上已不可用，请同步配置或选择其他工具。</small>
      <label>
        工作目录
        <select class="settings-field" name="workdir" v-model="draft.workdir" :disabled="!!launching" @change="explicitDefault.workdir = !draft.workdir">
          <option value="">使用宿主默认目录</option>
          <option v-for="item in settings?.workdirs ?? []" :key="item.path" :value="item.path">{{ item.label && item.label !== item.path ? `${item.label} · ${item.path}` : item.path }}</option>
        </select>
        <span v-if="draft.workdir.length > 20" class="path-preview">{{ draft.workdir }}</span>
      </label>
      <label v-if="(cliSettings?.providers.length ?? 0) > 0">
        服务提供商
        <select class="settings-field" name="providerRef" v-model="draft.providerRef" @change="applyProvider" :disabled="!!launching">
          <option v-if="hasUnlistedDefaultProvider || !draft.providerRef" value="">宿主默认{{ defaults?.providerRef ? ` · ${defaults.providerRef}` : '' }}</option>
          <option v-for="item in cliSettings?.providers ?? []" :key="item.ref" :value="item.ref">{{ item.label || item.ref }}</option>
        </select>
      </label>
      <label v-if="(cliSettings?.presets.length ?? 0) > 0">
        预设配置
        <select class="settings-field" name="presetRef" v-model="draft.presetRef" @change="applyPreset" :disabled="!!launching || !presets.length">
          <option v-if="(hasUnlistedDefaultPreset && canInheritPreset) || !presets.length || !draft.presetRef" value="">{{ presetConflict || noPresetsForProvider ? '暂无匹配预设' : '宿主默认' + (defaults?.presetRef ? ` · ${defaultPreset?.label || defaults.presetRef}` : '') }}</option>
          <option v-for="item in presets" :key="item.ref" :value="item.ref">{{ item.label || item.ref }}</option>
        </select>
      </label>
      <label v-if="showModelOverride">
        模型（可选覆盖）
        <select class="settings-field" name="modelRef" v-model="draft.modelRef" :disabled="!!launching || !models.length">
          <option value="">{{ inheritedModelLabel }}</option>
          <option v-for="model in models" :key="model" :value="model">{{ model }}</option>
        </select>
      </label>
      <label>
        Shell
        <select class="settings-field" name="shellRef" v-model="draft.shellRef" :disabled="!!launching" @change="explicitDefault.shell = !draft.shellRef">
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
  padding-top: 6px;
}

.launcher-heading, .settings-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.launcher-title { font-size: 16px; font-weight: 700; }
.launcher-heading span, .availability-note {
  color: var(--VT-text-secondary);
  font-size: 12px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}

.launcher-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: clamp(4px, 1.6vw, 12px);
}

.cli-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 76px;
  padding: 9px 0;
  background: var(--paper, var(--VT-surface));
  box-shadow: var(--shadow, none);
  color: var(--VT-text);
  border: 1px solid var(--VT-border);
  border-radius: 16px;
  cursor: pointer;
}

.cli-card[aria-pressed="true"] {
  background: var(--VT-accent-strong);
  color: var(--VT-on-accent, #fff);
  border-color: var(--VT-accent-strong);
}
.cli-card[aria-pressed="true"] .cli-icon { color: inherit; }
.cli-icon { display: inline-flex; color: var(--VT-accent-strong); }
.cli-label {
  font-size: clamp(10px, 3vw, 13px);
  font-weight: 600;
  max-width: 100%;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.short-label { display: none; }
@media (max-width: 620px) {
  .full-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .short-label { display: block; }
}
.cli-card--disabled { cursor: not-allowed; background: transparent; border-style: dashed; }
.cli-card--disabled .cli-icon, .cli-card--disabled .cli-label { color: var(--VT-text-secondary); }

.launch-settings {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 10px 14px 14px;
  border: 1px solid var(--VT-border);
  border-radius: 16px;
  background: var(--VT-surface);
  scroll-margin-block: 12px;
}

.settings-heading { font-size: 15px; }
.settings-actions { display: inline-flex; align-items: center; margin-right: -10px; }
.settings-refresh, .settings-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--VT-accent-strong);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.settings-close {
  min-width: 44px;
  font-size: 24px;
  color: var(--VT-text-secondary);
  font-weight: 400;
}
.launch-settings button:disabled { opacity: .6; cursor: not-allowed; }
.launch-settings label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 6px;
  color: var(--VT-text-secondary);
  font-size: 13px;
}

.settings-field {
  width: 100%;
  min-width: 0;
  min-height: 46px;
  padding: 9px 10px;
  border: 1px solid var(--VT-border-strong);
  border-radius: 10px;
  background: var(--VT-canvas);
  color: var(--VT-text);
  font-size: 16px;
  text-overflow: ellipsis;
}
.settings-field:disabled { color: var(--VT-text-secondary); }
.path-preview {
  font: 12px/1.5 ui-monospace, monospace;
  overflow-wrap: anywhere;
}
.launch-settings small { color: var(--VT-warning); font-size: 13px; line-height: 1.5; }
.launch-submit {
  min-height: 48px;
  border: 0;
  border-radius: 12px;
  background: var(--VT-accent-strong);
  color: var(--VT-on-accent, #fff);
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
}

.cli-launcher :focus-visible { outline: 2px solid var(--VT-accent); outline-offset: 2px; }
.cli-card:active:not(:disabled) { border-color: var(--VT-accent); }
@media (hover: hover) {
  .cli-card:hover:not(:disabled, [aria-pressed="true"]) {
    background: var(--VT-surface-raised);
    border-color: var(--VT-border-strong);
  }
}
@media (min-width: 640px) {
  .launch-settings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-heading, .launch-settings small, .launch-submit, .launch-settings label:first-of-type { grid-column: 1 / -1; }
  .cli-card { flex-direction: row; min-height: 62px; }
}
</style>
