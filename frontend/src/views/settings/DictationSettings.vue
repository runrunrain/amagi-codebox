<template>
  <section class="voice-settings" aria-labelledby="dictation-heading">
    <h2 id="dictation-heading">语音听写</h2>
    <p>内嵌终端网页视图使用选中的预设转录录音。提供商需支持 OpenAI 文件转录接口。</p>
    <fieldset :disabled="!ready || saving">
      <legend>听写预设</legend>
      <div v-for="(preset, i) in presets" :key="i" class="preset-row">
        <input v-model="active" :value="i" type="radio" name="voice-preset" :aria-label="`使用第 ${i + 1} 个预设`" />
        <select v-model="preset.provider" aria-label="语音服务提供商">
          <option value="" disabled>选择提供商</option>
          <option v-if="preset.provider && !providers.includes(preset.provider)" :value="preset.provider">{{ preset.provider }}（未配置）</option>
          <option v-for="name in providers" :key="name" :value="name">{{ name }}</option>
        </select>
        <input v-model.trim="preset.model" aria-label="转录模型 ID" placeholder="转录模型 ID" spellcheck="false" />
        <button type="button" :disabled="presets.length === 1" @click="remove(i)">移除</button>
      </div>
      <div class="actions">
        <AppButton size="small" variant="outline" @click="add">添加预设</AppButton>
        <AppButton size="small" variant="primary" :disabled="!canSave" @click="save">{{ saving ? '保存中…' : '保存听写设置' }}</AppButton>
      </div>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { GetDictationSettings, SetDictationSettings } from '../../../wailsjs/go/settings/Service'
import { settings } from '../../../wailsjs/go/models'
import { getProvidersByType } from '../../api/provider'
import { useToast } from '../../composables/useToast'
import AppButton from '../../components/ui/AppButton.vue'

const presets = ref<settings.VoicePreset[]>([])
const active = ref(0)
const providers = ref<string[]>([])
const ready = ref(false)
const saving = ref(false)
const error = ref('')
const { showSuccess } = useToast()
const canSave = computed(() => presets.value.every(p => p.provider && p.model.trim()) &&
  providers.value.includes(presets.value[active.value]?.provider))

onMounted(async () => {
  try {
    const [saved, available] = await Promise.all([GetDictationSettings(), getProvidersByType('openai')])
    presets.value = saved.presets
    active.value = saved.active
    providers.value = Object.keys(available).sort()
    ready.value = true
  } catch (err) { error.value = String(err) }
})

function add() {
  presets.value.push(settings.VoicePreset.createFrom({ provider: providers.value[0] ?? '', model: '' }))
}
function remove(i: number) {
  presets.value.splice(i, 1)
  if (active.value === i) active.value = 0
  else if (active.value > i) active.value--
}
async function save() {
  error.value = ''
  saving.value = true
  try {
    await SetDictationSettings(settings.DictationSettings.createFrom({ presets: presets.value, active: active.value }))
    showSuccess('听写预设已保存')
  } catch (err) { error.value = String(err) }
  finally { saving.value = false }
}
</script>

<style scoped>
.voice-settings { background: var(--card); border: 1px solid var(--separator); border-radius: 14px; padding: 20px 24px; box-shadow: var(--shadow); }
h2 { font-size: 17px; font-weight: 600; }
p { margin: 4px 0 16px; font-size: 12px; color: var(--secondary); }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
legend { font-size: 13px; margin-bottom: 6px; }
.preset-row, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
.preset-row select, .preset-row input:not([type=radio]) { flex: 1 1 135px; min-width: 0; padding: 6px 8px; border: 1px solid var(--separator); border-radius: 7px; background: var(--control); color: var(--label); }
.preset-row button { border: 0; background: transparent; color: var(--secondary); cursor: pointer; }
.preset-row button:disabled { opacity: .45; }
.actions { margin-top: 14px; }
.error { color: var(--danger); margin-bottom: 0; }
</style>
