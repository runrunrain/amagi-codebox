/**
 * 工具卡共用内容内核（方案 §展示内核与两端适配）。
 *
 * 责任：kv 摘要与展开、参数分区（含编辑对照的精确覆盖）、结果双形态（MD/原文共用材质）、
 * MD 自动判定统一优先级表、提示旁注探测。只做「已收到数据 → DOM」的纯装配，
 * 不取历史、不配对调用、不轮询、不更新执行状态。
 *
 * 安全纪律：所有新增 DOM 构造一律 createElement + textContent；MD 仅经 markdown.ts
 * 白名单双防线管线；密钥值不进 title/data 属性，展开态经 WeakMap 注册表取展示副本。
 */

import { basename, hashSig, isJsonLike, isSecretKey, maskArgs, maskText } from './format'
import { buildCodeBlock, CODE_FOLD_LINES, ensureCodeBlockLines, hasGfmTable, hasHeading, renderMarkdown, type UiStoreLike } from './markdown'
import { buildDiffEl, extractEditBlocks, type EditBlock } from './diff'

/* ---------- MD 自动判定统一（方案 §结果自动 MD 判定：单一优先级表，不留两份规则） ---------- */

/** 命令类工具：表格/标题均不得自动改变（命令输出永不自动 MD 防线）。 */
const COMMAND_TOOLS_RE = /^(bash|shell|sh|exec|run|run_command|execute_command|terminal|cmd)$/i
/** read/view 族（路径门控；源码 `# 注释` 标题误伤防线）。 */
const MD_READ_TOOLS_RE = /^(read|read_file|view_file|view)$/i

export function pathArgOf(args: Record<string, any> | null): string | null {
  if (!args) return null
  const p = args.path ?? args.file_path ?? args.file ?? args.filePath
  return typeof p === 'string' ? p : null
}

/** read/view 族工具且路径参数以 .md/.markdown 结尾 → 自动按 markdown 渲染。 */
export function isMarkdownReadTool(toolName: string, args: Record<string, any> | null): boolean {
  if (!MD_READ_TOOLS_RE.test(toolName)) return false
  const p = pathArgOf(args)
  return p != null && /\.(md|markdown)$/i.test(p)
}

export function isCommandTool(toolName: string): boolean {
  return COMMAND_TOOLS_RE.test(toolName)
}

/** 报告标题判定集合：AS_MD_TOOLS 的 task/amagi 类（read/view 族不参与标题判定）。 */
const REPORT_MD_TOOLS = new Set([
  'task', 'task_query', 'task_submit', 'task_resume', 'task_control', 'task_batch',
  'amagi_resource', 'amagi_handbook', 'amagi_evolution'
])

/**
 * 统一自动判定（优先级：命令排除 > 纯 JSON > read .md 路径 > 非命令表格 > 报告标题 > 原文）。
 * 用户覆盖（UiStore boolean）由调用方在更外层套用，此处只回答「自动策略选什么」。
 */
export function autoMarkdownResult(
  toolName: string,
  args: Record<string, unknown> | null,
  text: string
): boolean {
  if (!text) return false
  if (isCommandTool(toolName)) return false
  if (isJsonLike(text)) return false
  if (isMarkdownReadTool(toolName, args)) return true
  if (hasGfmTable(text)) return true
  if (REPORT_MD_TOOLS.has(toolName) && hasHeading(text)) return true
  return false
}

/** 兼容薄包装（原主视图口径，无 args 参数）：共用统一判定逻辑。 */
export function isMarkdownAutoResult(toolName: string, outputText: string): boolean {
  return autoMarkdownResult(toolName, null, outputText)
}

/** 兼容薄包装（原侧边栏口径，callText 为 JSON 字符串参数）：共用统一判定逻辑。 */
export function isMarkdownAutoTool(toolName: string, callText: string, text: string): boolean {
  let args: Record<string, unknown> | null = null
  try {
    const parsed = JSON.parse(callText) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>
    }
  } catch {
    /* 非 JSON 参数按无路径处理 */
  }
  return autoMarkdownResult(toolName, args, text)
}

/** 模式解析：用户覆盖（boolean，false 也有效）优先于自动判定；undefined=自动。 */
export function resolveResultMode(
  ui: UiStoreLike,
  mdKey: string,
  toolName: string,
  args: Record<string, unknown> | null,
  maskedText: string
): { asMd: boolean; auto: boolean } {
  const auto = autoMarkdownResult(toolName, args, maskedText)
  const user = ui.get(mdKey)
  return { asMd: user ?? auto, auto }
}

/* ---------- 参数摘要与脱敏展示副本 ---------- */

export const ARG_VALUE_MAX = 160
/** 数组折叠计数阈值（项）。 */
const ARG_ARRAY_MAX = 8

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** 深层脱敏展示副本：各层 isSecretKey 键值替换为 ••••（不改变原 args）。 */
export function deepMask<T>(value: T): T {
  const mask = (v: unknown, key: string | null): unknown => {
    if (key != null && isSecretKey(key)) return '••••'
    if (Array.isArray(v)) return v.map((it) => mask(it, null))
    if (isPlainObject(v)) {
      const out: Record<string, unknown> = {}
      for (const [k, val] of Object.entries(v)) out[k] = mask(val, k)
      return out
    }
    return v
  }
  return mask(value, null) as T
}

/** 参数值摘要：长值 >160 字符截断 `…`；数组 >8 项折叠计数；对象 JSON 摘要。 */
export function formatArgValue(value: unknown, depth = 0): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  if (typeof value === 'string') return clipArg(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    if (value.length > ARG_ARRAY_MAX || depth >= 2) return `[${value.length} 项]`
    return `[${value.map((item) => formatArgValue(item, depth + 1)).join(', ')}]`
  }
  if (typeof value === 'object') {
    if (depth >= 2) return '{…}'
    try {
      return clipArg(JSON.stringify(value) ?? String(value))
    } catch {
      return String(value)
    }
  }
  return clipArg(String(value))
}

function clipArg(s: string): string {
  return s.length > ARG_VALUE_MAX ? `${s.slice(0, ARG_VALUE_MAX)}…` : s
}

function clipLine(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

export type ToolInput =
  | { kind: 'structured'; value: Record<string, unknown> }
  | { kind: 'raw'; text: string }
  | { kind: 'missing' }

export type InputExtent = 'complete' | 'legacy-unknown' | 'suspected-truncated'

/** 折叠态参数短摘要（head 下单行）：structured=maskArgs(脱敏副本)；raw=单行脱敏摘录。 */
export function collapsedSummaryOf(input: ToolInput): string {
  if (input.kind === 'structured') return maskArgs(deepMask(input.value))
  if (input.kind === 'raw') return clipLine(maskText(input.text), 120)
  return ''
}

/* ---------- kv 键值行与长值展开 ---------- */

const argRegistry = new WeakMap<HTMLElement, { value: unknown; argKey: string; ui: UiStoreLike }>()

function isExpandable(value: unknown): boolean {
  if (typeof value === 'string') return value.length > ARG_VALUE_MAX
  if (Array.isArray(value)) return value.length > ARG_ARRAY_MAX
  if (isPlainObject(value)) return Object.keys(value).length > 0
  return false
}

function renderArgValue(val: HTMLElement, ctx: { value: unknown; argKey: string; ui: UiStoreLike }, open: boolean): void {
  val.textContent = ''
  if (!open) {
    val.textContent = formatArgValue(ctx.value)
    return
  }
  if (typeof ctx.value === 'string') {
    val.textContent = ctx.value
    return
  }
  // 对象/数组：展开后用代码材质（JSON 展示副本）
  let json: string
  try {
    json = JSON.stringify(ctx.value, null, 2) ?? String(ctx.value)
  } catch {
    json = String(ctx.value)
  }
  val.appendChild(buildCodeBlock(json, 'json', ctx.ui, `${ctx.argKey}:k0`))
}

/** 值类型轻分化（迭代二）：短标量令牌收进 badge（is-scalar），路径/长值/对象保持裸 mono 折行。 */
function kvValClassOf(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return 'tool-kv-val is-scalar'
  }
  if (typeof value === 'string' && value.length > 0 && value.length <= 24 && !/\s/.test(value)) {
    return 'tool-kv-val is-scalar'
  }
  return 'tool-kv-val'
}

function buildKvRow(key: string, value: unknown, ui: UiStoreLike, argKey: string): HTMLElement {
  const row = document.createElement('div')
  row.className = 'tool-kv'
  const k = document.createElement('span')
  k.className = 'tool-kv-key'
  k.textContent = key
  row.appendChild(k)
  const val = document.createElement('span')
  val.className = kvValClassOf(value)
  row.appendChild(val)
  if (isSecretKey(key)) {
    val.className = 'tool-kv-val is-scalar'
    val.textContent = '••••'
    return row
  }
  if (!isExpandable(value)) {
    val.textContent = formatArgValue(value)
    return row
  }
  const open = ui.get(argKey) ?? false
  const ctx = { value, argKey, ui }
  argRegistry.set(row, ctx)
  renderArgValue(val, ctx, open)
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'tool-more tool-arg-toggle'
  btn.dataset.toggle = 'arg-open'
  btn.dataset.uiKey = argKey
  btn.dataset.fa = argKey
  btn.textContent = open ? '[收起值]' : '[展开值]'
  row.appendChild(btn)
  return row
}

/** 长值展开/收起（就地更新：只动该值节点与按钮，不重装卡片）。 */
export function handleArgToggle(btn: HTMLElement): void {
  const row = btn.closest<HTMLElement>('.tool-kv')
  const ctx = row ? argRegistry.get(row) : undefined
  if (!row || !ctx) return
  const open = !(ctx.ui.get(ctx.argKey) ?? false)
  ctx.ui.set(ctx.argKey, open)
  const val = row.querySelector<HTMLElement>('.tool-kv-val')
  if (val) renderArgValue(val, ctx, open)
  btn.textContent = open ? '[收起值]' : '[展开值]'
}

/* ---------- 参数分区 ---------- */

export interface ArgsKeys {
  argOpen(argKey: string): string
}

export interface ArgsSectionInput {
  input: ToolInput
  extent: InputExtent
  ui: UiStoreLike
  keys: ArgsKeys
}

/** 编辑对照块（basename 小标题 + 共用行级 diff）。 */
export function buildDiffBlockEl(block: EditBlock): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'tool-diff'
  if (block.path) {
    const cap = document.createElement('div')
    cap.className = 'tool-diff-cap'
    cap.textContent = basename(block.path)
    cap.title = block.path
    wrap.appendChild(cap)
  }
  wrap.appendChild(buildDiffEl(block.oldText, block.newText))
  return wrap
}

export function buildArgsSection(inp: ArgsSectionInput): HTMLElement {
  const section = document.createElement('section')
  section.className = 'tool-section tool-section-args'
  const label = document.createElement('div')
  label.className = 'tool-section-label'
  label.textContent = '参数'
  section.appendChild(label)

  if (inp.input.kind === 'raw') {
    const raw = document.createElement('div')
    raw.className = 'tool-args-raw'
    raw.textContent = maskText(inp.input.text)
    section.appendChild(raw)
  } else if (inp.input.kind === 'missing') {
    const empty = document.createElement('div')
    empty.className = 'tool-args-empty'
    empty.textContent = '参数未提供'
    section.appendChild(empty)
  } else {
    const copy = deepMask(inp.input.value)
    const { blocks, coveredKeys } = extractEditBlocks(copy)
    const rows = Object.entries(copy).filter(([k]) => !coveredKeys.has(k))
    /* 空盒防残缺（迭代二）：参数已全部被编辑对照承接时不再渲染空 kv 盒（空容器 chrome） */
    if (rows.length > 0 || blocks.length === 0) {
      const box = document.createElement('div')
      box.className = 'tool-kv-box'
      if (rows.length === 0) {
        const empty = document.createElement('div')
        empty.className = 'tool-args-empty'
        empty.textContent = '参数未提供'
        box.appendChild(empty)
      } else {
        for (const [k, v] of rows) box.appendChild(buildKvRow(k, v, inp.ui, inp.keys.argOpen(k)))
      }
      section.appendChild(box)
    } else {
      /* 纯编辑对照（迭代二）：去掉孤悬的「参数」标签，由「编辑对照」标签直领，避免双标签相邻 */
      label.remove()
    }
    if (blocks.length > 0) {
      const diffs = document.createElement('div')
      diffs.className = 'tool-diffs'
      const cap = document.createElement('div')
      cap.className = 'tool-section-label tool-diffs-label'
      cap.textContent = '编辑对照'
      diffs.appendChild(cap)
      for (const block of blocks) diffs.appendChild(buildDiffBlockEl(block))
      section.appendChild(diffs)
    }
  }

  if (inp.extent === 'suspected-truncated') {
    const note = document.createElement('div')
    note.className = 'tool-truncated-note'
    note.textContent = '参数可能被服务端截断'
    section.appendChild(note)
  }
  return section
}

/* ---------- 提示旁注探测（方案 §提示旁注与思考分段：保守行探测，不剪原文） ---------- */

export type NoticeKind = 'warning' | 'amagi' | 'stderr'

export interface NoticeHit {
  kind: NoticeKind
  startLine: number
  endLine: number
  text: string
}

export const NOTICE_GROUP_LABELS: Record<NoticeKind, string> = {
  warning: '⚠ 警告',
  amagi: 'ℹ amagi 提示',
  stderr: '⚡ stderr 文本段'
}

const NOTICE_FENCE_RE = /^ {0,3}(`{3,}|~{3,})/
const WARN_LINE_RE = /^ {0,3}(?:⚠\uFE0F?|〔警告〕)/
const AMAGI_LINE_RE = /^ {0,3}(?:amagi\s*(?:提示|警告)|\[amagi\]\s*(?:提示|警告))\s*[:：]/i
const STDERR_START_RE = /^ {0,3}(?:stderr:|\[stderr\])/i
const STDOUT_MARK_RE = /^ {0,3}(?:stdout:|\[stdout\])/i
const EXIT_MARK_RE = /^ {0,3}(?:exit code:|退出码\s*[:：]?)/i

const noticeCache = new Map<string, NoticeHit[]>()

/**
 * 提示旁注行级探测（输入为 maskText 后的结果文本；保守规则，未命中内容留在原结果）：
 * - 显式警告：行首（≤3 空格）⚠（含变体选择符）或〔警告〕；
 * - amagi 提示：行首 `amagi 提示/警告:`（含 `[amagi] 提示/警告:` 同形，amagi 大小写不敏感）；
 * - stderr 文本段：行首 `stderr:`/`[stderr]`，冒号后同行内容 + 后续连续非空行；
 *   空行 / stdout 标记 / exit code / 退出码标记 / 围栏边界结束。
 * 排除：合法 JSON 整体不探测；围栏内不探测（前缀 ≤3 空格天然排除缩进/引用/表格行）。
 * 相邻命中行合为一组；接收中（final=false）只扫换行已闭合的行。
 */
export function detectNotices(text: string, opts?: { final?: boolean }): NoticeHit[] {
  if (!text) return []
  if (isJsonLike(text)) return []
  const cacheKey = `${opts?.final ? 'f' : 'r'}:${hashSig(text)}`
  const cached = noticeCache.get(cacheKey)
  if (cached) return cached
  let scan = text
  if (!opts?.final && !text.endsWith('\n')) {
    const cut = text.lastIndexOf('\n')
    scan = cut >= 0 ? text.slice(0, cut + 1) : ''
  }
  const lines = scan.split('\n')
  const hits: NoticeHit[] = []
  let fence: string | null = null
  let i = 0
  while (i < lines.length) {
    const ln = lines[i]
    const fm = NOTICE_FENCE_RE.exec(ln)
    if (fence != null) {
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null
      i++
      continue
    }
    if (fm) {
      fence = fm[1]
      i++
      continue
    }
    if (ln.trim() === '') {
      i++
      continue
    }
    if (STDERR_START_RE.test(ln)) {
      let j = i + 1
      for (; j < lines.length; j++) {
        const l2 = lines[j]
        if (l2.trim() === '') break
        if (STDOUT_MARK_RE.test(l2) || EXIT_MARK_RE.test(l2)) break
        if (NOTICE_FENCE_RE.test(l2)) break
      }
      hits.push({ kind: 'stderr', startLine: i, endLine: j - 1, text: lines.slice(i, j).join('\n') })
      i = j
      continue
    }
    const isAmagi = AMAGI_LINE_RE.test(ln)
    if (isAmagi || WARN_LINE_RE.test(ln)) {
      const kind: NoticeKind = isAmagi ? 'amagi' : 'warning'
      let j = i + 1
      for (; j < lines.length; j++) {
        const l2 = lines[j]
        if (NOTICE_FENCE_RE.test(l2)) break
        if (!(WARN_LINE_RE.test(l2) || AMAGI_LINE_RE.test(l2))) break
      }
      hits.push({ kind, startLine: i, endLine: j - 1, text: lines.slice(i, j).join('\n') })
      i = j
      continue
    }
    i++
  }
  if (noticeCache.size > 200) noticeCache.clear()
  noticeCache.set(cacheKey, hits)
  return hits
}

/* ---------- 提示旁注 UI ---------- */

const warningRegistry = new WeakMap<HTMLElement, { hits: NoticeHit[]; ui: UiStoreLike; key: string }>()

function warningGroupEl(hit: NoticeHit): HTMLElement {
  const group = document.createElement('div')
  group.className = 'tool-warning-group'
  group.dataset.kind = hit.kind
  const lab = document.createElement('div')
  lab.className = 'tool-warning-group-label'
  lab.textContent = NOTICE_GROUP_LABELS[hit.kind]
  const text = document.createElement('div')
  text.className = 'tool-warning-group-text'
  if (hit.kind === 'stderr') text.classList.add('is-mono')
  text.textContent = hit.text
  group.append(lab, text)
  return group
}

export function buildWarningSection(hits: NoticeHit[], ui: UiStoreLike, key: string): HTMLElement {
  const root = document.createElement('div')
  root.className = 'tool-warning'
  const kinds = new Set(hits.map((h) => h.kind))
  if (kinds.size === 1) {
    const kind = hits[0].kind
    root.dataset.kind = kind === 'warning' ? 'warn' : kind
  }
  const open = ui.get(key) ?? false
  root.dataset.open = String(open)
  warningRegistry.set(root, { hits, ui, key })

  const head = document.createElement('button')
  head.type = 'button'
  head.className = 'tool-warning-head'
  head.dataset.toggle = 'warnings-open'
  head.dataset.uiKey = key
  head.dataset.fa = key
  head.setAttribute('aria-expanded', String(open))
  const mark = document.createElement('span')
  mark.className = 'tool-warning-mark'
  mark.textContent = '⚠'
  const count = document.createElement('span')
  count.className = 'tool-warning-count'
  count.textContent = `提示 ${hits.length} 组`
  const excerpt = document.createElement('span')
  excerpt.className = 'tool-warning-excerpt'
  const first = hits[0].text.split('\n')[0] ?? ''
  excerpt.textContent = ` · ${first.length > 200 ? `${first.slice(0, 200)}…` : first}`
  const chev = document.createElement('span')
  chev.className = 'tool-warning-chev'
  chev.setAttribute('aria-hidden', 'true')
  chev.textContent = '▾'
  head.append(mark, count, excerpt, chev)
  root.appendChild(head)

  const body = document.createElement('div')
  body.className = 'tool-warning-body'
  body.hidden = !open
  if (open) for (const hit of hits) body.appendChild(warningGroupEl(hit))
  root.appendChild(body)
  return root
}

/** 提示旁注展开/收起（就地更新；展开显示已收到的全部提示，无第二层折叠）。 */
export function handleWarningsToggle(btn: HTMLElement): void {
  const root = btn.closest<HTMLElement>('.tool-warning')
  const ctx = root ? warningRegistry.get(root) : undefined
  if (!root || !ctx) return
  const open = !(ctx.ui.get(ctx.key) ?? false)
  ctx.ui.set(ctx.key, open)
  root.dataset.open = String(open)
  btn.setAttribute('aria-expanded', String(open))
  const body = root.querySelector<HTMLElement>('.tool-warning-body')
  if (body) {
    body.textContent = ''
    body.hidden = !open
    if (open) for (const hit of ctx.hits) body.appendChild(warningGroupEl(hit))
  }
}

/* ---------- 结果双形态 ---------- */

export type ResultPhase = 'receiving' | 'final'
export type ResultExtent = 'complete' | 'legacy-unknown' | 'suspected-truncated'

export interface ResultKeys {
  md: string
  more: string
  resultScope: string
}

export interface ResultContext {
  /** maskText 后的展示文本（原文本留在适配层，不写回） */
  maskedText: string
  toolName: string
  args: Record<string, unknown> | null
  phase: ResultPhase
  extent: ResultExtent
  ui: UiStoreLike
  keys: ResultKeys
  compact: boolean
}

const resultRegistry = new WeakMap<HTMLElement, ResultContext>()

function lineCount(text: string): number {
  return text.replace(/\n$/, '').split('\n').length
}

function fillResultContent(holder: HTMLElement, ctx: ResultContext, asMd: boolean): void {
  holder.textContent = ''
  if (asMd) {
    const md = renderMarkdown(ctx.maskedText, ctx.ui, { scopeKey: ctx.keys.resultScope })
    md.classList.add('tool-md')
    holder.appendChild(md)
    return
  }
  const more = ctx.ui.get(ctx.keys.more) ?? false
  const lines = lineCount(ctx.maskedText)
  const lang = isJsonLike(ctx.maskedText) ? 'json' : null
  holder.appendChild(buildCodeBlock(ctx.maskedText, lang, ctx.ui, null, { foldToggle: false, folded: lines > CODE_FOLD_LINES && !more }))
}

function moreButtonOf(ctx: ResultContext, more: boolean): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'tool-more tool-result-more'
  btn.dataset.toggle = 'tool-more'
  btn.dataset.uiKey = ctx.keys.more
  btn.dataset.fa = ctx.keys.more
  btn.textContent = more ? '收起结果 ▴' : '显示更多 ▸'
  return btn
}

function syncModeButtons(result: HTMLElement, asMd: boolean): void {
  result.querySelectorAll<HTMLElement>('.tool-mode button').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(asMd === (btn.dataset.mdValue === 'true')))
  })
}

/**
 * 结果分区：标签行（结果 + Markdown/原文两项按钮组）+ 视口（240px 预览）+ 内容 + 更多 + 截断尾注。
 * - 原文形态：代码块行数限制与结果更多是同一展开态的两个表现（唯一入口同时解除两限）；
 * - MD 形态：围栏代码自身 20 行折叠独立保留（稳定 scopeKey 槽位键）。
 */
export function buildResultSection(ctx: ResultContext): HTMLElement {
  const result = document.createElement('section')
  result.className = 'tool-result'
  resultRegistry.set(result, ctx)
  const { asMd, auto } = resolveResultMode(ctx.ui, ctx.keys.md, ctx.toolName, ctx.args, ctx.maskedText)
  const more = ctx.ui.get(ctx.keys.more) ?? false
  result.dataset.md = String(asMd)
  result.dataset.mdAuto = String(auto)
  result.dataset.more = String(more)

  const head = document.createElement('div')
  head.className = 'tool-result-head'
  const label = document.createElement('span')
  label.className = 'tool-section-label'
  label.textContent = '结果'
  const mode = document.createElement('div')
  mode.className = 'tool-mode'
  mode.setAttribute('role', 'group')
  mode.setAttribute('aria-label', '结果显示模式')
  for (const value of [true, false]) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.dataset.toggle = 'tool-md'
    btn.dataset.mdValue = String(value)
    btn.dataset.uiKey = ctx.keys.md
    btn.dataset.fa = `${ctx.keys.md}:${value}`
    btn.textContent = value ? 'Markdown' : '原文'
    btn.setAttribute('aria-pressed', String(asMd === value))
    mode.appendChild(btn)
  }
  head.append(label, mode)
  result.appendChild(head)

  const viewport = document.createElement('div')
  viewport.className = 'tool-result-viewport'
  const holder = document.createElement('div')
  holder.className = 'tool-result-content'
  fillResultContent(holder, ctx, asMd)
  viewport.appendChild(holder)
  result.appendChild(viewport)

  // 更多候选：>900 字符或 >20 行（实际溢出由挂载后合批检查补显，不在每帧读布局）
  if (ctx.maskedText.length > 900 || lineCount(ctx.maskedText) > CODE_FOLD_LINES) {
    result.appendChild(moreButtonOf(ctx, more))
  }
  scheduleOverflowCheck(result, ctx)

  if (ctx.extent === 'suspected-truncated') {
    const note = document.createElement('div')
    note.className = 'tool-truncated-note'
    note.textContent = '内容可能被服务端截断'
    result.appendChild(note)
  }
  return result
}

/** 挂载后合批检查：候选未命中但实际内容超过视口（长表格/自动折行）也补「显示更多」入口。 */
function scheduleOverflowCheck(result: HTMLElement, ctx: ResultContext): void {
  if (typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() => {
    if (!result.isConnected) return
    if (result.querySelector('.tool-more')) return
    const vp = result.querySelector<HTMLElement>('.tool-result-viewport')
    if (!vp) return
    if (vp.scrollHeight > vp.clientHeight + 4) {
      result.insertBefore(moreButtonOf(ctx, ctx.ui.get(ctx.keys.more) ?? false), result.querySelector('.tool-truncated-note') ?? null)
    }
  })
}

/** MD/原文切换（就地更新内容；点击已选项不翻转由调用方保证）。 */
export function applyResultMode(result: HTMLElement, asMd: boolean): void {
  const ctx = resultRegistry.get(result)
  if (!ctx) return
  result.dataset.md = String(asMd)
  syncModeButtons(result, asMd)
  const holder = result.querySelector<HTMLElement>('.tool-result-content')
  if (holder) fillResultContent(holder, ctx, asMd)
}

/** 结果更多翻转（就地更新：解除/恢复视口与原文行数限制；模式与其他卡状态不动）。 */
export function applyResultMore(result: HTMLElement, more: boolean): void {
  const ctx = resultRegistry.get(result)
  result.dataset.more = String(more)
  const btn = result.querySelector<HTMLElement>('.tool-more')
  if (btn) btn.textContent = more ? '收起结果 ▴' : '显示更多 ▸'
  if (ctx && result.dataset.md !== 'true') {
    const cb = result.querySelector<HTMLElement>('.codeblock')
    if (cb && cb.dataset.foldable === 'true') {
      cb.dataset.folded = String(!more)
      // 展开方向：补齐折叠态截断的行（行源登记在 buildCodeBlock 的 WeakMap）
      if (more) ensureCodeBlockLines(cb)
    }
  }
}

/** MD 结果内围栏代码展开时解除所属结果高度（避免双重纵向滚动；重新收代码不收回结果）。 */
export function liftResultByCodeExpand(result: HTMLElement): void {
  const ctx = resultRegistry.get(result)
  if (!ctx || result.dataset.more === 'true') return
  ctx.ui.set(ctx.keys.more, true)
  applyResultMore(result, true)
}
