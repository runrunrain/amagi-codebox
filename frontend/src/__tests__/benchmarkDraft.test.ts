import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import type { Catalog } from '../api/benchmark'
import { useBenchmarkDraft } from '../composables/useBenchmarkDraft'

const names = { pi: 'Pi', amagi: 'Amagi', codex: 'Codex' }
const createCatalog = (label: string, tasks: string[]): Catalog => ({
  label,
  tasks,
  total: tasks.length,
  synced: '',
  revision: label + '-1',
})
const a = createCatalog('Terminal-Bench 2', ['fix-git', 'task-b'])
const b = createCatalog('Terminal-Bench 4.1', ['task-c', 'task-d'])
const root = ref<Catalog | null>(null)
const scopes: ReturnType<typeof effectScope>[] = []
function open() {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => useBenchmarkDraft(() => root.value, names))!
}

describe('local benchmark launch draft', () => {
  beforeEach(() => {
    const map = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
    })
    root.value = { ...a, versions: [a, b] }
  })
  afterEach(() => {
    scopes.splice(0).forEach((scope) => scope.stop())
    vi.unstubAllGlobals()
  })

  it('restores edits before launch and maintains independent task selections, even an empty one', () => {
    const d = open()
    d.mode.value = 'compare'
    d.selectedAgents.value = ['amagi', 'codex']
    d.agentPresets.value.codex = 'openai::other'
    d.preset.value = 'openai::common'
    d.parallel.value = 2
    d.attempts.value = 3
    d.chosenSource.value = '/work/amagi'
    d.tasks.value = []
    d.dataset.value = b.label
    d.tasks.value = ['task-d']
    scopes[0].stop()
    root.value = null
    const fresh = open()
    expect(fresh.tasks.value).toEqual([])
    root.value = { ...a, versions: [a, b] }
    expect(fresh.catalog.value?.label).toBe(b.label)
    expect(fresh.tasks.value).toEqual(['task-d'])
    fresh.dataset.value = a.label
    expect(fresh.tasks.value).toEqual([])
    expect(fresh.selectedAgents.value).toEqual(['amagi', 'codex'])
    expect(fresh.agentPresets.value.codex).toBe('openai::other')
    expect([
      fresh.mode.value,
      fresh.attempts.value,
      fresh.parallel.value,
      fresh.preset.value,
      fresh.chosenSource.value,
    ]).toEqual(['compare', 3, 2, 'openai::common', '/work/amagi'])
  })

  it('retains available selections across a revision change and handles damaged stored JSON', () => {
    localStorage.setItem('codebox.terminalBench.launch.v1', '{')
    localStorage.setItem('codebox.terminalBench.amagiDirectory', '/old')
    const d = open()
    expect(d.chosenSource.value).toBe('/old')
    d.tasks.value = ['fix-git', 'task-b']
    root.value = { ...a, revision: 'new', tasks: ['task-b', 'task-new'] }
    expect(d.tasks.value).toEqual(['task-b'])
    d.chosenSource.value = ''
    expect(open().chosenSource.value).toBe('')
  })
})
