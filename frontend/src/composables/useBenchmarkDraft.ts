import { computed, ref, watch } from 'vue'
import type { Catalog, Mode } from '../api/benchmark'

const storageKey = 'codebox.terminalBench.launch.v1'
const legacyDirectory = 'codebox.terminalBench.amagiDirectory'

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function strings(value: unknown) {
  return Array.isArray(value)
    ? [
        ...new Set(
          value.filter((entry): entry is string => typeof entry === 'string'),
        ),
      ]
    : []
}
function validInt(value: unknown, max: number) {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= max
  )
}
function string(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export function useBenchmarkDraft(
  getCatalog: () => Catalog | null | undefined,
  agentNames: Record<string, string>,
) {
  let data: Record<string, unknown> = {}
  let previousSource = ''
  const storageError = ref(false)
  try {
    previousSource = localStorage.getItem(legacyDirectory) || ''
    data = object(JSON.parse(localStorage.getItem(storageKey) || '{}'))
  } catch {
    /* A missing or unreadable draft can be replaced on the next edit. */
  }
  const mode = ref<Mode>(
    ['oracle', 'amagi', 'pi', 'compare'].includes(string(data.mode))
      ? (data.mode as Mode)
      : 'oracle',
  )
  const attempts = ref(validInt(data.attempts, 10) ? Number(data.attempts) : 1)
  const parallel = ref(validInt(data.parallel, 8) ? Number(data.parallel) : 1)
  const preset = ref(string(data.preset))
  const selectedAgents = ref(
    Array.isArray(data.agents)
      ? strings(data.agents).filter((a) => Object.hasOwn(agentNames, a))
      : ['pi', 'amagi'],
  )
  const agentPresets = ref<Record<string, string>>(
    Object.fromEntries(
      Object.entries(object(data.agentPresets)).filter(
        (entry): entry is [string, string] =>
          Object.hasOwn(agentNames, entry[0]) && typeof entry[1] === 'string',
      ),
    ),
  )
  const chosenSource = ref(
    typeof data.source === 'string' ? data.source : previousSource,
  )
  const dataset = ref(string(data.dataset))
  const selections = ref<Record<string, string[]>>(
    Object.fromEntries(
      Object.entries(object(data.selections))
        .filter(([, v]) => Array.isArray(v))
        .map(([label, v]) => [label, strings(v)]),
    ),
  )
  const catalogs = computed(() => {
    const root = getCatalog()
    return root?.versions?.length ? root.versions : root ? [root] : []
  })
  const catalog = computed(
    () =>
      catalogs.value.find((c) => c.label === dataset.value) ||
      catalogs.value[0],
  )
  const tasks = computed<string[]>({
    get() {
      const c = catalog.value
      if (!c) return []
      const stored = selections.value[c.label]
      return stored
        ? stored.filter((task) => c.tasks.includes(task))
        : c.tasks.includes('fix-git')
          ? ['fix-git']
          : c.tasks.slice(0, 1)
    },
    set(value) {
      const c = catalog.value
      if (c) {
        dataset.value = c.label
        selections.value[c.label] = strings(value).filter((task) =>
          c.tasks.includes(task),
        )
      }
    },
  })
  watch(
    () => ({
      mode: mode.value,
      attempts: attempts.value,
      parallel: parallel.value,
      preset: preset.value,
      agents: selectedAgents.value,
      agentPresets: agentPresets.value,
      source: chosenSource.value,
      dataset: dataset.value,
      selections: selections.value,
    }),
    (value) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value))
        storageError.value = false
      } catch {
        storageError.value = true
      }
    },
    { deep: true, flush: 'sync' },
  )
  return {
    mode,
    attempts,
    parallel,
    preset,
    selectedAgents,
    agentPresets,
    chosenSource,
    dataset,
    catalogs,
    catalog,
    tasks,
    storageError,
  }
}
