import * as app from '../../wailsjs/go/main/App'
import { benchmark } from '../../wailsjs/go/models'

export type Mode = 'oracle' | 'pi' | 'amagi' | 'compare'
export interface Catalog {
  revision: string
  tasks: string[]
  total: number
  synced: string
  label: string
  allTasks?: string[]
  versions?: Catalog[]
  warning?: string
}
export interface History {
  id: string
  mode: Mode
  created: string
  status: string
}
export interface Overview {
  amagi?: { source: string; version: string; commit: string } | null
  catalog: Catalog | null
  history: History[]
  distro: string
  docker?: string
  registryProxy?: string
  registryMirror?: string
  containerProxy?: string
  installed: boolean
  version: string
  candidate?: string
}
export interface Plan {
  id: string
  replay?: string
  mode: Mode
  revision: string
  agentPresets?: Record<string, string>
  connections?: Record<string, { model: string; format: string }>
  agents?: string[]
  tasks: string[]
  attempts: number
  parallel: number
  preset: string
  source: string
  commit: string
}
export interface Trial {
  task: string
  agent: string
  attempt: string
  phase: string
  reward: Record<string, number>
  diagnostic?: string
  error: string | null
  billing?: {
    amounts?: Record<string, number>
    source?: 'harbor' | 'pricing' | 'mixed'
    reason?: 'usage' | 'pricing' | 'oracle'
    cacheEstimated?: boolean
  }
  cost: number | null
  started: string | null
  finished: string | null
  trial: string
  input: number | null
  output: number | null
  cached: number | null
  totalTokens: number | null
  cacheHitRate: number | null
  answerSeconds: number | null
  checks: { name: string; status: string }[] | null
  usageSource: 'harbor' | 'observed' | null
  artifact: string
  log: string
  verifier: string
  trajectory: boolean
}
interface Stats {
  metrics?: Record<string, number>[]
}
export interface Detail {
  plan: Plan & {
    total: number
    model?: string
    created: string
    harbor: string
    pi: string
  }
  state: { status: string; error?: string; ended?: string; message?: string }
  rows: Trial[]
  jobs: {
    agent: string
    attempt: string
    stats: { evals?: Record<string, Stats>; cost_usd?: number }
  }[]
  log: string
  directory: string
}
async function decode<T>(payload: Promise<string>): Promise<T> {
  return JSON.parse(await payload) as T
}
export const overview = () => decode<Overview>(app.BenchmarkOverview())
export const syncCatalog = () => decode<Catalog>(app.SyncBenchmarkCatalog())
export const installRuntime = () => app.InstallBenchmarkRuntime()
export const updateRuntime = () => app.UpdateBenchmarkRuntime()
export const start = (plan: Plan) =>
  decode<string>(app.StartBenchmarkRun(benchmark.Plan.createFrom(plan)))
export const detail = (id: string) => decode<Detail>(app.GetBenchmarkRun(id))
export const stop = (id: string) => app.StopBenchmarkRun(id)
export const artifact = (
  id: string,
  job: string,
  trial: string,
  kind: string,
) => decode<string>(app.BenchmarkArtifact(id, job, trial, kind))

export const setRegistryProxy = (url: string) => decode<{ registryProxy: string }>(app.SetBenchmarkRegistryProxy(url))

export const setContainerProxy = (url: string) => decode<{ containerProxy: string }>(app.SetBenchmarkContainerProxy(url))
export const setRegistryMirror = (host: string) => decode<{ registryMirror: string }>(app.SetBenchmarkRegistryMirror(host))
