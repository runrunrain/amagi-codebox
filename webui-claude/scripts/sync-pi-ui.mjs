// Refresh the shared presentation files from a local amagi-pi checkout.
// Normal builds use the vendored files and do not need the checkout or a network.
import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const checkout = process.argv[2]
if (!checkout) throw new Error('Usage: node scripts/sync-pi-ui.mjs <amagi-pi checkout>')
const dest = fileURLToPath(new URL('../src/amagi-pi/', import.meta.url))
mkdirSync(dest, { recursive: true })
for (const name of ['webui.css', 'webui-tokens.css', 'model-picker.css', 'picker-dialog.ts', 'dictation-slot.ts', 'embedded.ts', 'markdown.ts',
  'highlight.ts', 'format.ts', 'ui-store.ts', 'diff.ts', 'tool-content.ts', 'tool-card.ts']) {
  copyFileSync(resolve(checkout, 'webui/src', name), resolve(dest, name))
}
copyFileSync(resolve(checkout, 'LICENSE'), resolve(dest, 'LICENSE'))
