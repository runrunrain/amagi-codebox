import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
vi.mock('../../lib/api',async(importOriginal)=>({...await importOriginal<typeof import('../../lib/api')>(),listSessions:vi.fn(),stopSession:vi.fn(),getHostSummary:vi.fn()}))
import * as api from '../../lib/api'
import { useLobbyStore } from '../../stores/lobby'
import type { HostSummary, SessionSummary } from '../../lib/contract'
const session:SessionSummary={id:'s',title:'Test',cliType:'pi',state:'running',control:{state:'you'},lastActivityAt:'2026-11-11T00:00:00Z'}
const hostV1:HostSummary={apiVersion:'v1',serverVersion:'1.0.0',cliAvailability:[{cliType:'pi',available:true}]}
const hostV2:HostSummary={apiVersion:'v1',serverVersion:'1.0.1',cliAvailability:[{cliType:'pi',available:true}]}
beforeEach(()=>{setActivePinia(createPinia());vi.clearAllMocks()})
it('keeps a failed operation visible after a successful list refresh',async()=>{
 vi.mocked(api.stopSession).mockRejectedValue(new Error('connection failed'))
 vi.mocked(api.listSessions).mockResolvedValue([session])
 const store=useLobbyStore();expect(await store.runDangerousOperation('stop',session)).toBe(false)
 expect(store.operationError).not.toBeNull();await store.refreshSessions();expect(store.operationError).not.toBeNull()
 store.dismissOperationError();expect(store.operationError).toBeNull()
})
it('late list responses cannot restore an already removed session',async()=>{
 let resolve!:(value:SessionSummary[])=>void
 vi.mocked(api.listSessions).mockReturnValueOnce(new Promise(r=>{resolve=r})).mockResolvedValueOnce([])
 const store=useLobbyStore();const old=store.refreshSessions();await store.refreshSessions();resolve([session]);await old
 expect(store.sessions).toEqual([])
})

it('clears the last session list and ignores stale requests after leaving a paired lobby', async () => {
  const store = useLobbyStore()
  vi.mocked(api.getHostSummary).mockResolvedValueOnce(hostV1)
  vi.mocked(api.listSessions).mockResolvedValueOnce([session])
  await store.load()
  let resolveList!: (sessions: SessionSummary[]) => void
  vi.mocked(api.listSessions).mockReturnValueOnce(new Promise(resolve => { resolveList = resolve }))
  const pending = store.refreshSessions()
  store.leave()
  expect(store.loaded).toBe(false)
  expect(store.sessions).toEqual([])
  expect(store.host).toBeNull()
  vi.mocked(api.getHostSummary).mockResolvedValueOnce(hostV2)
  vi.mocked(api.listSessions).mockResolvedValueOnce([])
  await store.load()
  resolveList([session])
  await pending
  expect(store.sessions).toEqual([])
  expect(store.host).toEqual(hostV2)
})

it('refreshHostSummary silently updates host without clearing data or triggering loadError on failure',async()=>{
 vi.mocked(api.getHostSummary).mockResolvedValueOnce(hostV1).mockRejectedValueOnce(new Error('network blip')).mockResolvedValueOnce(hostV2)
 vi.mocked(api.listSessions).mockResolvedValue([session])
 const store=useLobbyStore()
 await store.load()
 expect(store.host).toEqual(hostV1)
 await store.refreshHostSummary()
 expect(store.host).toEqual(hostV1)
 expect(store.loadError).toBeNull()
 expect(store.loading).toBe(false)
 await store.refreshHostSummary()
 expect(store.host).toEqual(hostV2)
 expect(store.refreshingHost).toBe(false)
})

it('late refreshHostSummary responses cannot overwrite newer host summary',async()=>{
 let resolveOld!:(value:HostSummary)=>void
 vi.mocked(api.getHostSummary).mockReturnValueOnce(new Promise(r=>{resolveOld=r})).mockResolvedValueOnce(hostV2)
 const store=useLobbyStore()
 const old=store.refreshHostSummary()
 await store.refreshHostSummary()
 expect(store.host).toEqual(hostV2)
 resolveOld(hostV1)
 await old
 expect(store.host).toEqual(hostV2)
})

it('resets refreshingHost to false when load() supersedes an in-flight refreshHostSummary()',async()=>{
 let resolveRefresh!:(value:HostSummary)=>void
 vi.mocked(api.getHostSummary)
  .mockReturnValueOnce(new Promise(r=>{resolveRefresh=r}))
  .mockResolvedValueOnce(hostV2)
 vi.mocked(api.listSessions).mockResolvedValue([session])
 const store=useLobbyStore()
 const pendingRefresh=store.refreshHostSummary()
 expect(store.refreshingHost).toBe(true)
 await store.load()
 expect(store.refreshingHost).toBe(false)
 expect(store.host).toEqual(hostV2)
 resolveRefresh(hostV1)
 await pendingRefresh
 expect(store.refreshingHost).toBe(false)
 expect(store.host).toEqual(hostV2)
})
