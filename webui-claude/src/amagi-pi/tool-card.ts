/**
 * 工具卡展示内核（方案 §展示内核与两端适配）。
 *
 * `ToolCardView` 是客户端内部展示模型（不进 protocol wire 类型）：数据源能力
 * （时长/children/参数完整度）只能由适配层声明，内核不用占位值开启。
 * `buildToolCardView` 只构造 DOM；`handleToolCardClick` 只处理已存在卡片的动作
 * （就地更新优先，不自行驱动全会话重绘）。两者都不读协议响应或全局 DOM。
 *
 * 主会话（render.ts）与侧边栏（agent-sidebar.ts）各自适配数据与键形，共用本装配。
 */

import { firstLine, fmtDuration, maskText } from './format'
import { handleCodeFold, type UiStoreLike } from './markdown'
import {
  applyResultMode,
  applyResultMore,
  buildArgsSection,
  buildResultSection,
  buildWarningSection,
  collapsedSummaryOf,
  deepMask,
  detectNotices,
  handleArgToggle,
  handleWarningsToggle,
  liftResultByCodeExpand,
  type InputExtent,
  type ResultExtent,
  type ResultPhase,
  type ToolInput
} from './tool-content'

export type ToolCardStatus = 'pending' | 'running' | 'success' | 'failed' | 'interrupted'

/** B4（十月迭代 §5.1）：服务端语义投影的最小结构面（两个适配层共用；不 import protocol 类型）。 */
export interface PresentationLike {
  outcome?: string
  facts?: Array<{ label: string; value: string }>
}

/** 语义卡状态文案：三轴 fact（axisLabelOf 同口径）入 chip；无三轴不出（保持缺省 chip）。 */
export function presentationChipLabel(p: PresentationLike | undefined | null): string | undefined {
  if (!p || !Array.isArray(p.facts)) return undefined
  const axis = p.facts.find((f) => f.label === '三轴')?.value
  if (!axis) return undefined
  const head = p.outcome === 'error' ? '✗ 失败' : '✓ 完成'
  return `${head} · ${axis}`
}

/** UiStore 键形由适配层提供（主视图保持既有 `tool:${callId}` 等键兼容）。 */
export interface ToolCardKeys {
  open: string
  md: string
  more: string
  kids?: string
  warningsOpen: string
  argOpen(argKey: string): string
  /** 结果内容（MD 围栏代码折叠键）作用域 */
  resultScope: string
}

export interface ToolCardView {
  /** 稳定调用展示键（结果增长不换身份；侧边栏按配对身份规则生成） */
  key: string
  toolName: string
  /** 目标摘要（short 可见；full 仅用于已脱敏 tooltip） */
  target: { short: string; full: string }
  status: ToolCardStatus
  /** null=数据源无时长能力（不伪造） */
  timing: { startMs: number; endMs?: number } | null
  input: ToolInput
  inputExtent: InputExtent
  result: { text: string; phase: ResultPhase; extent: ResultExtent } | null
  /** null=数据源无父子能力；空数组=有能力无子调用 */
  children: ToolCardView[] | null
  /** main/compact 只改密度与容器样式 */
  presentation: 'main' | 'compact'
  /** 状态文案覆盖（如侧边栏无结果片段「运行中 · 尚无结果」）；缺省用内核 CHIP_TEXT */
  statusLabel?: string
  keys: ToolCardKeys
}

const CHIP_TEXT: Record<ToolCardStatus, string> = {
  pending: '· 等待中',
  running: '◐ 执行中',
  success: '✓ 完成',
  failed: '✗ 失败',
  interrupted: '⏹ 已中断'
}

export function toolFamily(name: string): string {
  if (name === 'read') return 'm-read'
  if (name === 'bash') return 'm-bash'
  if (name === 'edit') return 'm-edit'
  return 'm-other'
}

const kidsRegistry = new WeakMap<HTMLElement, { view: ToolCardView; ui: UiStoreLike; depth: number }>()

function el(tag: 'div' | 'span' | 'section' | 'article', className: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  return node
}

/** 构造完整工具卡 DOM（head → 折叠摘要/提示 → 失败摘要 → 参数 → 提示旁注 → 结果 → kids）。 */
export function buildToolCardView(view: ToolCardView, ui: UiStoreLike, depth = 0): HTMLElement {
  const compact = view.presentation === 'compact'
  const card = el('article', `toolcard${compact ? ' as-toolcard' : ''}`)
  card.dataset.cardKey = view.key
  // data-call-id 承载稳定调用展示键（主流=callId；侧边栏=配对身份），便于测试/调试定位
  card.dataset.callId = view.key
  card.dataset.status = view.status
  card.dataset.depth = String(depth)
  const open = ui.get(view.keys.open) ?? view.status === 'failed'
  card.dataset.open = String(open)

  // ---- head（唯一开合入口；正文/链接/子控件不触发整卡 toggle）----
  const head = document.createElement('button')
  head.type = 'button'
  head.className = 'toolcard-head'
  head.dataset.toggle = 'tool'
  head.dataset.uiKey = view.keys.open
  head.dataset.fa = view.keys.open
  head.setAttribute('aria-expanded', String(open))
  const nameEl = el('span', `tool-name ${toolFamily(view.toolName)}`)
  nameEl.textContent = view.toolName || 'tool'
  head.appendChild(nameEl)
  if (view.target.short) {
    const targetEl = el('span', 'tool-target')
    targetEl.textContent = view.target.short
    if (view.target.full) targetEl.title = view.target.full
    head.appendChild(targetEl)
  }
  const chip = el('span', `tool-chip c-${view.status}`)
  if (view.status === 'running') {
    const dot = el('span', 'chip-dot')
    chip.appendChild(dot)
  }
  const chipText = el('span', 'chip-text')
  chipText.textContent = view.statusLabel ?? CHIP_TEXT[view.status]
  chip.appendChild(chipText)
  if (view.timing && view.timing.startMs != null &&
      (view.status === 'running' || view.status === 'success' || view.status === 'failed')) {
    const dur = el('span', 'dur')
    dur.dataset.durStart = String(view.timing.startMs)
    dur.dataset.durPrefix = ' · '
    if (view.timing.endMs != null) dur.dataset.durEnd = String(view.timing.endMs)
    dur.textContent = ` · ${fmtDuration((view.timing.endMs ?? Date.now()) - view.timing.startMs)}`
    chip.appendChild(dur)
  }
  head.appendChild(chip)
  const chev = el('span', 'tool-chev')
  chev.setAttribute('aria-hidden', 'true')
  chev.textContent = '▾'
  head.appendChild(chev)
  card.appendChild(head)

  // ---- 折叠摘要（脱敏单行；不渲染隐藏长值 tooltip）----
  const summary = collapsedSummaryOf(view.input)
  const argsEl = el('div', 'tool-args')
  argsEl.textContent = summary
  card.appendChild(argsEl)

  // ---- body：失败摘要 → 参数 → 提示旁注 → 结果 ----
  const maskedResult = view.result ? maskText(view.result.text) : ''
  const notices = maskedResult
    ? detectNotices(maskedResult, { final: view.result!.phase === 'final' })
    : []
  const body = el('div', 'toolcard-body')
  body.inert = !open
  const inner = el('div', 'toolcard-body-inner')
  if (view.status === 'failed' && maskedResult) {
    const err = el('div', 'tool-error')
    err.textContent = firstLine(maskedResult)
    inner.appendChild(err)
  }
  inner.appendChild(
    buildArgsSection({ input: view.input, extent: view.inputExtent, ui, keys: { argOpen: view.keys.argOpen } })
  )
  if (notices.length > 0) {
    inner.appendChild(buildWarningSection(notices, ui, view.keys.warningsOpen))
  }
  if (maskedResult) {
    inner.appendChild(
      buildResultSection({
        maskedText: maskedResult,
        toolName: view.toolName,
        args: view.input.kind === 'structured' ? deepMask(view.input.value) : null,
        phase: view.result!.phase,
        extent: view.result!.extent,
        ui,
        keys: { md: view.keys.md, more: view.keys.more, resultScope: view.keys.resultScope },
        compact
      })
    )
  } else if (view.result && view.result.phase === 'final') {
    // 空文本终态：分区在场、模式组缺席，不生成空代码块
    const empty = el('section', 'tool-result tool-result-empty')
    const label = el('span', 'tool-section-label')
    label.textContent = '结果'
    const note = el('div', 'tool-result-none')
    note.textContent = '无文本结果'
    empty.append(label, note)
    inner.appendChild(empty)
  }
  body.appendChild(inner)
  card.appendChild(body)

  // ---- 折叠提示行（有结果或失败才出现；带提示组数）----
  if (maskedResult || view.status === 'failed') {
    const hint = el('div', 'tool-folded-hint')
    hint.textContent =
      notices.length > 0 ? `▸ 结果已折叠 · 提示 ${notices.length} 组` : '▸ 结果已折叠'
    card.appendChild(hint)
  }

  // ---- kids（数据源有能力才声明；深度>2 计数折叠；父卡收起不隐式关闭子调用）----
  if (view.children && view.children.length > 0) {
    const wrap = el('div', 'tool-kids')
    appendKids(wrap, view, ui, depth)
    card.appendChild(wrap)
  }
  return card
}

function appendKids(wrap: HTMLElement, view: ToolCardView, ui: UiStoreLike, depth: number): void {
  const kids = view.children!
  const childDepth = depth + 1
  kidsRegistry.set(wrap, { view, ui, depth })
  if (childDepth > 2 && view.keys.kids && !ui.get(view.keys.kids)) {
    const more = document.createElement('button')
    more.type = 'button'
    more.className = 'tool-kids-more'
    more.dataset.toggle = 'kids'
    more.dataset.uiKey = view.keys.kids
    more.dataset.fa = view.keys.kids
    more.textContent = `还有 ${kids.length} 个调用 ▸`
    wrap.appendChild(more)
    return
  }
  for (const kid of kids) wrap.appendChild(buildToolCardView(kid, ui, childDepth))
}

/* ---------- 已存在卡片的动作处理（就地更新优先） ---------- */

export interface ToolCardClickResult {
  handled: boolean
}

/** 根容器事件委托入口：先命中 .toolcard 内 button[data-toggle] 才处理；无 button 不进卡片开合。 */
export function handleToolCardClick(event: Event, ui: UiStoreLike): ToolCardClickResult {
  const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>('.toolcard button[data-toggle]')
  if (!btn) return { handled: false }
  const kind = btn.dataset.toggle
  if (kind === 'tool') {
    const card = btn.closest<HTMLElement>('.toolcard')
    if (!card) return { handled: true }
    const open = card.dataset.open !== 'true'
    card.dataset.open = String(open)
    btn.setAttribute('aria-expanded', String(open))
    const bodyEl = card.querySelector<HTMLElement>('.toolcard-body')
    if (bodyEl) bodyEl.inert = !open
    if (btn.dataset.uiKey) ui.set(btn.dataset.uiKey, open)
    return { handled: true }
  }
  if (kind === 'tool-md') {
    // 两项按钮组：点击已选项不翻转、不重装；写明确 boolean 覆盖（false 也有效）
    const result = btn.closest<HTMLElement>('.tool-result')
    if (!result) return { handled: true }
    const next = btn.dataset.mdValue === 'true'
    if ((result.dataset.md === 'true') === next) return { handled: true }
    if (btn.dataset.uiKey) ui.set(btn.dataset.uiKey, next)
    applyResultMode(result, next)
    return { handled: true }
  }
  if (kind === 'tool-more') {
    const result = btn.closest<HTMLElement>('.tool-result')
    if (!result) return { handled: true }
    const more = result.dataset.more !== 'true'
    if (btn.dataset.uiKey) ui.set(btn.dataset.uiKey, more)
    applyResultMore(result, more)
    return { handled: true }
  }
  if (kind === 'arg-open') {
    handleArgToggle(btn)
    return { handled: true }
  }
  if (kind === 'warnings-open') {
    handleWarningsToggle(btn)
    return { handled: true }
  }
  if (kind === 'code-fold') {
    handleCodeFold(btn, ui)
    const wrap = btn.closest<HTMLElement>('.codeblock')
    const result = btn.closest<HTMLElement>('.tool-result')
    // MD 结果内围栏代码展开 → 同时解除所属结果高度限制（避免双重纵滚；收代码不收回结果）
    if (wrap && result && wrap.dataset.folded === 'false' && result.dataset.md === 'true') {
      liftResultByCodeExpand(result)
    }
    return { handled: true }
  }
  if (kind === 'kids') {
    // 就地展开：替换计数按钮为子卡（子卡数据已在 ToolCardView.children）
    const wrap = btn.closest<HTMLElement>('.tool-kids')
    const ctx = wrap ? kidsRegistry.get(wrap) : undefined
    if (!wrap || !ctx) return { handled: true }
    if (btn.dataset.uiKey) ui.set(btn.dataset.uiKey, true)
    wrap.textContent = ''
    appendKids(wrap, ctx.view, ctx.ui, ctx.depth)
    return { handled: true }
  }
  return { handled: false }
}
