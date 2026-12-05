import { expect, type Page } from '@playwright/test'
import type { useWorkspaceStore } from '../../mobile/src/stores/workspace'

// These tests exercise the attached session protocol independently of the embedded Web UI.
// Read the running app's Pinia instance so the same assertions work against release builds.
async function workspace(page: Page) {
  return page.evaluateHandle(() => {
    type Store = ReturnType<typeof useWorkspaceStore>
    const root = document.querySelector('#app') as Element & {
      __vue_app__: {config: {globalProperties: {$pinia: {_s: Map<string, Store>}}}}
    }
    const store = root.__vue_app__.config.globalProperties.$pinia._s.get('remote-workspace')
    if (!store) throw new Error('Workspace store is not mounted')
    return store
  })
}

export async function protocolSnapshot(page: Page) {
  const store = await workspace(page)
  try {
    return await store.evaluate(value => value.continuitySnapshot())
  } finally {
    await store.dispose()
  }
}

export async function sendProtocolInput(page: Page, draft: string) {
  const store = await workspace(page)
  try {
    return await store.evaluate((value, text) => {
      value.draft = text
      return {accepted: value.sendDraft(), draft: value.draft}
    }, draft)
  } finally {
    await store.dispose()
  }
}

export async function waitForSessionAttach(page: Page) {
  await expect.poll(async () => (await protocolSnapshot(page)).attachedCount).toBeGreaterThan(0)
}

export async function sendProtocolResize(page: Page, cols: number, rows: number) {
  const store = await workspace(page)
  try {
    await store.evaluate((value, size) => value.sendResize(size.cols, size.rows), {cols, rows})
  } finally {
    await store.dispose()
  }
}
