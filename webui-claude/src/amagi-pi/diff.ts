/**
 * 共用行级 diff 引擎（Web 显示层：主流工具卡 + agent 会话侧边栏）。
 *
 * - `diffLines`：纯函数、零 DOM——LCS DP 行级对比 + 上下文收敛；
 * - `buildDiffEl`：diff 行 → DOM（textContent 注入，绝不拼 HTML）；
 * - `editBlocksFromArgs`：工具参数 JSON 形态自适应提取编辑块（edits[] / oldText+newText / files[]）。
 *
 * 性能护栏：任一侧行数 > 1500 或两侧行数和 > 3000（LCS DP 最坏 225 万格）时不做 DP，
 * 直接降级为「old 整段 del + new 整段 add」，防大文件在轮询重建路径卡住主线程。
 * 上下文收敛：变更块前/后各保留 ≤3 行 ctx（贴邻变更一侧），其余连续 ctx 折叠为
 * 单行 skip 记号 `⋯ N unchanged`。
 */

export interface DiffLine {
  type: 'ctx' | 'del' | 'add' | 'skip'
  text: string
}

/** 一处编辑（old/new 对照）；path 用于多文件场景的小标题。 */
export interface EditBlock {
  path?: string
  oldText: string
  newText: string
}

export const DIFF_MAX_SIDE_LINES = 1500
export const DIFF_MAX_TOTAL_LINES = 3000
/** 变更块前/后保留的上下文行数（超出折叠为 skip）。 */
const DIFF_CTX_RADIUS = 3

function splitLines(text: string): string[] {
  return text === '' ? [] : text.split('\n')
}

/** 超限降级：old 整段 del + new 整段 add（不做 LCS，无 ctx/skip）。 */
function degradedDiff(oldLines: string[], newLines: string[]): DiffLine[] {
  const out: DiffLine[] = []
  for (const text of oldLines) out.push({ type: 'del', text })
  for (const text of newLines) out.push({ type: 'add', text })
  return out
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = splitLines(oldText)
  const b = splitLines(newText)
  if (
    a.length > DIFF_MAX_SIDE_LINES ||
    b.length > DIFF_MAX_SIDE_LINES ||
    a.length + b.length > DIFF_MAX_TOTAL_LINES
  ) {
    return degradedDiff(a, b)
  }
  return collapseContext(lcsOps(a, b))
}

/** LCS DP（后向回填）+ 左到右回溯：相同行走 ctx，否则按 LCS 长度取 del/add（平手偏 del）。 */
function lcsOps(a: string[], b: string[]): DiffLine[] {
  const n = a.length
  const m = b.length
  const width = m + 1
  const dp = new Int32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    const row = i * width
    const next = (i + 1) * width
    for (let j = m - 1; j >= 0; j--) {
      dp[row + j] = a[i] === b[j]
        ? dp[next + j + 1] + 1
        : Math.max(dp[next + j], dp[row + j + 1])
    }
  }
  const ops: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: 'ctx', text: a[i] })
      i++
      j++
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      ops.push({ type: 'del', text: a[i] })
      i++
    } else {
      ops.push({ type: 'add', text: b[j] })
      j++
    }
  }
  while (i < n) {
    ops.push({ type: 'del', text: a[i] })
    i++
  }
  while (j < m) {
    ops.push({ type: 'add', text: b[j] })
    j++
  }
  return ops
}

/** 上下文收敛：变更块前/后各留 ≤3 行 ctx，其余连续 ctx → 单行 skip（`⋯ N unchanged`）。 */
function collapseContext(ops: DiffLine[]): DiffLine[] {
  // 无任何变更（全 ctx）：没有变更锚点可依附，内容原样保留
  if (!ops.some((op) => op.type !== 'ctx')) return ops
  const out: DiffLine[] = []
  let i = 0
  while (i < ops.length) {
    if (ops[i].type !== 'ctx') {
      out.push(ops[i])
      i++
      continue
    }
    let j = i
    while (j < ops.length && ops[j].type === 'ctx') j++
    const runLen = j - i
    const hasPrevChange = i > 0
    const hasNextChange = j < ops.length
    const head = hasPrevChange ? Math.min(DIFF_CTX_RADIUS, runLen) : 0
    const tail = hasNextChange ? Math.min(DIFF_CTX_RADIUS, runLen - head) : 0
    for (let k = 0; k < head; k++) out.push(ops[i + k])
    const skipped = runLen - head - tail
    if (skipped > 0) out.push({ type: 'skip', text: `⋯ ${skipped} unchanged` })
    for (let k = runLen - tail; k < runLen; k++) out.push(ops[i + k])
    i = j
  }
  return out
}

/** diff 行 → DOM：del `-` 红调 / add `+` 绿调 / ctx 中性 / skip 弱化（配色全走 CSS 变量）。 */
export function buildDiffEl(oldText: string, newText: string): HTMLElement {
  const root = document.createElement('div')
  root.className = 'diff'
  for (const line of diffLines(oldText, newText)) {
    const row = document.createElement('div')
    row.className = `diff-line diff-${line.type}`
    const sign = document.createElement('span')
    sign.className = 'diff-sign'
    sign.setAttribute('aria-hidden', 'true')
    sign.textContent = line.type === 'del' ? '-' : line.type === 'add' ? '+' : line.type === 'skip' ? '' : ' '
    const text = document.createElement('span')
    text.className = 'diff-text'
    text.textContent = line.text
    row.append(sign, text)
    root.appendChild(row)
  }
  return root
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function readEditPair(v: Record<string, unknown>): { oldText: string; newText: string } | null {
  return typeof v.oldText === 'string' && typeof v.newText === 'string'
    ? { oldText: v.oldText, newText: v.newText }
    : null
}

function pathOf(v: Record<string, unknown>): string | undefined {
  const p = v.path ?? v.file_path ?? v.filePath ?? v.file
  return typeof p === 'string' && p ? p : undefined
}

const PATH_KEYS = ['path', 'file_path', 'filePath', 'file'] as const

/** 编辑提取结果：blocks 保持既有形状；coveredKeys=已成功提取且完整覆盖、
 * 可由 diff 代替展示的顶层参数键（方案 §分区与信息保留：隐藏精确化）。 */
export interface EditExtraction {
  blocks: EditBlock[]
  coveredKeys: Set<string>
}

function coverPathKey(args: Record<string, unknown>, covered: Set<string>): void {
  for (const k of PATH_KEYS) {
    if (typeof args[k] === 'string' && args[k]) {
      covered.add(k)
      return
    }
  }
}

/** 单个 edits[] 条目是否可完整提取（record 且携 oldText/newText 对）。 */
function editableItem(item: unknown): boolean {
  return isRecord(item) && readEditPair(item) != null
}

/** files[]/edits[] 混合形态中未识别项仍留在 kv 展示的判定（导出给装配层复用）。 */
export function editPayloadFullyExtracted(items: unknown, kind: 'edits' | 'files'): boolean {
  if (!Array.isArray(items) || items.length === 0) return false
  if (kind === 'edits') return items.every((it) => editableItem(it))
  return items.every((file) => {
    if (!isRecord(file)) return false
    if (readEditPair(file)) return true
    return Array.isArray(file.edits) && file.edits.length > 0 && file.edits.every((it) => editableItem(it))
  })
}

/**
 * 工具参数 → 编辑块清单（JSON 形态自适应）+ 覆盖键记录：
 * - 顶层 oldText+newText（单处 edit）；
 * - 顶层 edits[]（条目可携带 path）——仅当全部条目可提取才覆盖 edits 键；
 * - 顶层 files[]（多文件）——仅当全部文件可提取才覆盖 files 键。
 * 混合形态（edits 中有未识别项等）不覆盖对应键：未覆盖项仍以 kv/原文展示，
 * 防信息静默丢失（尤其 files:['a','b'] 纯字符串数组边界）。
 * 非编辑形态一律返回空（调用方回落到普通参数展示）。
 */
export function extractEditBlocks(args: unknown): EditExtraction {
  const coveredKeys = new Set<string>()
  const ret = (blocks: EditBlock[]): EditExtraction => ({ blocks, coveredKeys })
  if (!isRecord(args)) return ret([])
  const direct = readEditPair(args)
  if (direct) {
    coveredKeys.add('oldText')
    coveredKeys.add('newText')
    coverPathKey(args, coveredKeys)
    return ret([{ path: pathOf(args), ...direct }])
  }
  const blocks: EditBlock[] = []
  if (Array.isArray(args.edits)) {
    let allExtracted = args.edits.length > 0
    for (const item of args.edits) {
      if (!isRecord(item)) {
        allExtracted = false
        continue
      }
      const pair = readEditPair(item)
      if (pair) blocks.push({ path: pathOf(item) ?? pathOf(args), ...pair })
      else allExtracted = false
    }
    if (blocks.length && allExtracted) {
      coveredKeys.add('edits')
      coverPathKey(args, coveredKeys)
      return ret(blocks)
    }
    // 部分可提取：blocks 仍渲染（与既有 editBlocksFromArgs 语义一致），edits 键不覆盖
  }
  if (blocks.length) return ret(blocks)
  if (Array.isArray(args.files)) {
    let allExtracted = args.files.length > 0
    for (const file of args.files) {
      if (!isRecord(file)) {
        allExtracted = false
        continue
      }
      const filePath = pathOf(file)
      const pair = readEditPair(file)
      if (pair) {
        blocks.push({ path: filePath, ...pair })
        continue
      }
      if (Array.isArray(file.edits)) {
        let fileAll = file.edits.length > 0
        for (const item of file.edits) {
          if (!isRecord(item)) {
            fileAll = false
            continue
          }
          const ep = readEditPair(item)
          if (ep) blocks.push({ path: pathOf(item) ?? filePath, ...ep })
          else fileAll = false
        }
        if (!fileAll) allExtracted = false
      } else {
        allExtracted = false
      }
    }
    if (blocks.length && allExtracted) {
      coveredKeys.add('files')
      return ret(blocks)
    }
  }
  return ret(blocks)
}

/** 兼容导出：仅返回编辑块（形状与既有实现一致）。 */
export function editBlocksFromArgs(args: unknown): EditBlock[] {
  return extractEditBlocks(args).blocks
}
