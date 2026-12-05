import { onMounted, onUnmounted } from 'vue'
import { syncCatalog } from '../api/benchmark'
import { useRemoteClientStore } from '../stores/remoteClient'

const lastSyncKey = 'codebox.terminalBench.lastCatalogSync'
const day = 24 * 60 * 60 * 1000
export function rememberCatalogSync(timestamp: string) {
  localStorage.setItem(lastSyncKey, String(Date.parse(timestamp)))
}

// Begin maintaining the local catalog once the user has opened the benchmark page.
export function useBenchmarkSync() {
  const hosts = useRemoteClientStore()
  let timer: ReturnType<typeof setInterval> | undefined
  let checking = false
  async function check() {
    const last = Number(localStorage.getItem(lastSyncKey))
    if (
      checking ||
      hosts.isRemoteMode ||
      !last ||
      Date.now() - last < day ||
      window.location.hash.startsWith('#/benchmarks/terminal')
    )
      return
    checking = true
    try {
      const catalog = await syncCatalog()
      rememberCatalogSync(catalog.synced)
    } catch {
      // The previous catalog remains available. Retry on the next hourly check.
    } finally {
      checking = false
    }
  }
  onMounted(() => {
    void check()
    timer = setInterval(check, 60 * 60 * 1000)
  })
  onUnmounted(() => clearInterval(timer))
}
