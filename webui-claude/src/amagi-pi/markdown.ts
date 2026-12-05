/**
 * Markdown 白名单渲染（内容显示规格 §4.4-1/2 + 技术方案 §9）。
 * 双层防线：marked 自定义 renderer 降级白名单外节点 → DOM 净化走查（剥离一切非白名单标签/属性）。
 * 原始 HTML 一律转义/降级为纯文本。
 */

import { marked } from 'marked'
import { familyOf, highlightLine, type Family } from './highlight'
import { isJsonLike } from './format'
import type { UiStoreLike } from './ui-store'

export type { UiStoreLike }

/** 消息/结果渲染选项（方案 §消息换行：调用方显式声明口径，默认 machine 维持旧行为）。 */
export interface MarkdownOptions {
  /** machine=breaks:false（默认）；conversation=breaks:true（段内单换行折行，空行才分段） */
  lineBreaks?: 'machine' | 'conversation'
  /** 代码块折叠键作用域：给定时用 `${scopeKey}:k${槽位}` 稳定键（跨重建可恢复）；缺省旧兜底计数键 */
  scopeKey?: string
}

const ALLOWED_TAGS = new Set([
  'h2', 'h3', 'p', 'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'pre', 'code', 'a', 'strong', 'em', 'br', 'span'
])

/** 内容整体丢弃（连文本都不要）的黑名单标签。 */
const DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'svg', 'form', 'input',
  'button', 'textarea', 'select', 'video', 'audio', 'canvas', 'link', 'meta', 'title', 'head'
])

const CODE_FOLD_LINES = 20
/** 折叠/隐藏态代码块的 DOM 建行上限（CSS 只展示 ~20 行；余量给拖选缓冲。
 *  超出部分登记在 WeakMap，展开时经 ensureCodeBlockLines 补全——大输出工具卡
 *  的 DOM 规模与每帧重建成本有界化，2026-10 卡顿回归修复④）。 */
const CODE_RENDER_CAP = 40
export { CODE_FOLD_LINES }

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function safeHref(href: string | undefined): string | null {
  if (!href) return null
  const h = href.trim().toLowerCase()
  if (h.startsWith('javascript:') || h.startsWith('data:') || h.startsWith('vbscript:')) return null
  return href
}

/* marked 白名单 renderer：白名单外节点降级为纯文本（§4.4-1）。 */
marked.use({
  renderer: {
    // h1 → h2、h4-h6 → h3（不跳级放大，视觉风格 §6）
    heading(token: any) {
      const lvl = token.depth <= 2 ? 2 : 3
      const inner = this.parser.parseInline(token.tokens ?? [])
      return `<h${lvl}>${inner}</h${lvl}>`
    },
    // 图片不在白名单：降级为 alt 纯文本
    image(token: any) {
      return esc(token.text || token.href || '')
    },
    // 水平线不在白名单：降级为空
    hr() {
      return ''
    },
    // 删除线不在白名单：保留内容、去掉装饰
    del(token: any) {
      return this.parser.parseInline(token.tokens ?? [])
    },
    html(token: any) {
      // 原始 HTML 一律转义（净化层是第二道防线）
      return esc(token.text ?? '')
    }
  }
})

export function markdownHtml(src: string, options?: MarkdownOptions): string {
  return marked.parse(src, { async: false, gfm: true, breaks: options?.lineBreaks === 'conversation' }) as string
}

/* ---------- 特征探测（显示层 markdown 自动判定的纯文本启发式，零 DOM） ---------- */

const GFM_TABLE_SEPARATOR_RE = /^\s*\|[-: |]+\|\s*$/m
const ATX_HEADING_RE = /^#{1,6} \S/m

/** 文本是否含 GFM 表格分隔行（`| --- |` 形态）。 */
export function hasGfmTable(text: string): boolean {
  return GFM_TABLE_SEPARATOR_RE.test(text)
}

/** 文本是否含 ATX 标题（`#` 后跟空格与非空白字符）。 */
export function hasHeading(text: string): boolean {
  return ATX_HEADING_RE.test(text)
}

/** DOM 净化走查：非白名单标签解开（保留子节点文本），黑名单整体删除，属性仅留 a[href]。 */
export function sanitizeTree(root: Element): void {
  const walk = (node: Element) => {
    const children = Array.from(node.children)
    for (const child of children) {
      const tag = child.tagName.toLowerCase()
      if (DROP_TAGS.has(tag)) {
        child.remove()
        continue
      }
      if (!ALLOWED_TAGS.has(tag)) {
        // 解开：用子节点替换自身（保留文本与白名单后代）
        const parent = child.parentNode!
        while (child.firstChild) parent.insertBefore(child.firstChild, child)
        child.remove()
        continue
      }
      // 属性白名单
      for (const attr of Array.from(child.attributes)) {
        if (tag === 'a' && attr.name === 'href') continue
        if (tag === 'code' && attr.name === 'class') continue
        child.removeAttribute(attr.name)
      }
      walk(child)
    }
  }
  walk(root)
  // 链接安全：剥离危险 scheme，补 target/rel
  root.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href')
    const safe = safeHref(href ?? undefined)
    if (safe == null) {
      a.removeAttribute('href')
    } else {
      a.setAttribute('href', safe)
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noopener noreferrer')
    }
  })
}

/** 共用代码块构造（方案 §代码形态：MD 围栏与工具原文结果同一材质）。 */
export interface CodeBlockOptions {
  /** false=不渲染内部折叠按钮（原文结果的行数限制由结果级「显示更多」统一解除） */
  foldToggle?: boolean
  /** foldToggle=false 时的显式折叠态 */
  folded?: boolean
}

export function buildCodeBlock(
  text: string,
  lang: string | null,
  uiState: UiStoreLike,
  foldKey: string | null,
  options?: CodeBlockOptions
): HTMLElement {
  const lines = text.replace(/\n$/, '').split('\n')
  const foldToggle = options?.foldToggle !== false
  const wrap = document.createElement('div')
  wrap.className = 'codeblock'
  if (foldKey) wrap.dataset.foldKey = foldKey
  const body = document.createElement('pre')
  body.className = 'codeblock-body'
  const codeEl = document.createElement('code')
  const fam = familyOf(lang)
  const foldable = lines.length > CODE_FOLD_LINES
  wrap.dataset.foldable = String(foldable)
  // 折叠态先行判定：隐藏态不建全量行 DOM（大输出卡 DOM 有界化；展开时经
  // ensureCodeBlockLines 补全，文本登记在 WeakMap 与 doc.outputText 同引用零拷贝）。
  let folded: boolean
  if (foldable && foldToggle) {
    // uiState 存展开态（与 aria-expanded 同义）；默认折叠
    const expanded = (foldKey ? uiState.get(foldKey) : undefined) ?? false
    folded = !expanded
    wrap.dataset.folded = String(folded)
  } else {
    folded = foldable ? (options?.folded ?? true) : false
    wrap.dataset.folded = String(folded)
  }
  const cap = folded ? Math.min(lines.length, CODE_RENDER_CAP) : lines.length
  fillCodeLines(codeEl, lines, fam, cap)
  if (cap < lines.length) {
    wrap.dataset.lineTotal = String(lines.length)
    codeBlockSources.set(wrap, { lines, fam, lineTotal: lines.length })
  }
  body.appendChild(codeEl)
  if (lang) {
    const badge = document.createElement('span')
    badge.className = 'codeblock-lang'
    badge.textContent = lang
    wrap.appendChild(badge)
  }
  wrap.appendChild(body)
  if (foldable && foldToggle) {
    const expanded = !folded
    const btn = document.createElement('button')
    btn.className = 'codeblock-toggle'
    btn.type = 'button'
    btn.dataset.toggle = 'code-fold'
    if (foldKey) {
      btn.dataset.uiKey = foldKey
      btn.dataset.fa = foldKey
    }
    btn.setAttribute('aria-expanded', String(expanded))
    updateFoldLabel(btn, expanded, lines.length)
    wrap.appendChild(btn)
  }
  return wrap
}

/** 行段装配（buildCodeBlock 与展开补全共用；upTo 限建行数）。 */
function fillCodeLines(codeEl: HTMLElement, lines: string[], fam: Family | null, upTo: number): void {
  const n = Math.min(upTo, lines.length)
  for (let i = 0; i < n; i++) {
    const lineEl = document.createElement('span')
    if (fam) {
      for (const seg of highlightLine(lines[i], fam)) {
        const s = document.createElement('span')
        s.textContent = seg.text
        if (seg.cls) s.className = `tk-${seg.cls}`
        lineEl.appendChild(s)
      }
    } else {
      lineEl.textContent = lines[i]
    }
    codeEl.appendChild(lineEl)
    codeEl.appendChild(document.createTextNode('\n'))
  }
}

/** 折叠态截断登记的源行（WeakMap：不延长文本生命周期）。 */
interface CodeBlockSource {
  lines: string[]
  fam: Family | null
  lineTotal: number
}
const codeBlockSources = new WeakMap<HTMLElement, CodeBlockSource>()

/** 展开补全：折叠截断态只建了前 CODE_RENDER_CAP 行，展开时补齐全量行 DOM（幂等）。 */
export function ensureCodeBlockLines(wrap: HTMLElement): void {
  const src = codeBlockSources.get(wrap)
  if (!src) return
  const codeEl = wrap.querySelector<HTMLElement>('.codeblock-body code')
  if (!codeEl || codeEl.childElementCount >= src.lineTotal) return
  codeEl.textContent = '' // 替换而非追加：截断前缀不保留重复
  fillCodeLines(codeEl, src.lines, src.fam, src.lineTotal)
  delete wrap.dataset.lineTotal
  codeBlockSources.delete(wrap)
}

/** pre>code → 共用代码块结构（材质回声 + 语言角标 + 三色高亮 + 超行折叠）。 */
export function enhanceCodeBlocks(root: Element, uiState: UiStoreLike, scopeKey?: string): void {
  let slot = 0
  root.querySelectorAll('pre > code').forEach((code) => {
    const pre = code.parentElement!
    const langMatch = /(?:^|\s)language-([\w+#.-]+)/.exec(code.className || '')
    let lang = langMatch ? langMatch[1] : null
    const text = code.textContent ?? ''
    // 无语言围栏：整体合法 JSON 才标 json 角标并高亮（不重新格式化文本）
    if (!lang && isJsonLike(text)) lang = 'json'
    const foldKey = scopeKey ? `${scopeKey}:k${slot++}` : legacyCodeKey(lang, text)
    pre.replaceWith(buildCodeBlock(text, lang, uiState, foldKey))
  })
}

function legacyCodeKey(lang: string | null, text: string): string {
  const lines = text.replace(/\n$/, '').split('\n')
  return `cb${nextIndex()}:${lang ?? ''}:${lines.length}`
}

function updateFoldLabel(btn: HTMLElement, open: boolean, lines: number): void {
  btn.textContent = open ? `收起（共 ${lines} 行）` : `展开全部（共 ${lines} 行）`
}

let cbCounter = 0
function nextIndex(): number {
  return ++cbCounter
}

/** 事件处理：代码块折叠切换（由根容器委托调用；状态写回 uiState 以在重渲染后保持）。 */
export function handleCodeFold(btn: HTMLElement, uiState: UiStoreLike): void {
  const wrap = btn.closest<HTMLElement>('.codeblock')
  if (!wrap) return
  const expanded = wrap.dataset.folded === 'true' // 当前折叠 → 展开
  wrap.dataset.folded = String(!expanded)
  btn.setAttribute('aria-expanded', String(expanded))
  if (wrap.dataset.foldKey) uiState.set(wrap.dataset.foldKey, expanded)
  if (expanded) ensureCodeBlockLines(wrap) // 展开方向：补齐折叠态截断的行
  const total = Number(wrap.dataset.lineTotal)
  const lines = Number.isFinite(total) ? total : wrap.querySelectorAll('.codeblock-body code > span').length
  updateFoldLabel(btn, expanded, lines)
}

/** 完整管线：文本 → 净化 + 代码块增强的容器元素。 */
export function renderMarkdown(src: string, uiState: UiStoreLike, options?: MarkdownOptions): HTMLElement {
  const container = document.createElement('div')
  container.className = 'md'
  container.innerHTML = markdownHtml(src, options)
  sanitizeTree(container)
  enhanceCodeBlocks(container, uiState, options?.scopeKey)
  return container
}

/* ---------- 流式分段（平滑推送渲染） ----------
   把 markdown 源文本切为块级 chunk（段落/围栏代码块为原子单位），供逐段增量渲染：
   稳定前缀段的 DOM 不重建（高亮/图片不闪烁），新增段带入场动画平滑推入。
   切分规则：顶层空行分界；但以下结构跨空行向后合并，保持单一 markdown 块语义：
   - 列表（下一个非空行是列表项）；- 引用块；- 表格行；- 围栏代码块内部（含未闭合的流式代码块，
   尾段持续增长由段级签名处理）。
   追加稳定性：流式只增文本时，已有 chunk 划分不变，仅末 chunk 增长或新 chunk 追加。 */

const CHUNK_LIST_ITEM_RE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])\s+/
const CHUNK_QUOTE_RE = /^ {0,3}>/
const CHUNK_TABLE_RE = /^\s*\|/
const CHUNK_FENCE_RE = /^ {0,3}(`{3,}|~{3,})/

/** 同构延续：空行后一行与当前 chunk 末非空行是同类结构（列表/引用/表格）才合并，
    保持单一 markdown 块语义；异构块（如围栏后接列表）正常分界。 */
function sameConstruct(prev: string | null, next: string): boolean {
  if (prev == null) return false
  return (
    (CHUNK_LIST_ITEM_RE.test(next) && CHUNK_LIST_ITEM_RE.test(prev)) ||
    (CHUNK_QUOTE_RE.test(next) && CHUNK_QUOTE_RE.test(prev)) ||
    (CHUNK_TABLE_RE.test(next) && CHUNK_TABLE_RE.test(prev))
  )
}

export function splitMarkdownChunks(src: string): string[] {
  const lines = src.split('\n')
  const chunks: string[] = []
  let cur: string[] = []
  let fence: string | null = null // 开启围栏的 marker（```` 或 ~~~）

  const lastNonBlank = (): string | null => {
    for (let i = cur.length - 1; i >= 0; i--) {
      if (cur[i].trim() !== '') return cur[i]
    }
    return null
  }

  const flush = () => {
    if (cur.some((s) => s.trim() !== '')) chunks.push(cur.join('\n'))
    cur = []
  }

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]
    const fm = CHUNK_FENCE_RE.exec(ln)
    if (fence != null) {
      cur.push(ln)
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null
      continue
    }
    if (ln.trim() === '') {
      // 向后看第一个非空行：同构延续（列表/引用/表格）→ 空行留在当前 chunk 内
      let j = i + 1
      while (j < lines.length && lines[j].trim() === '') j++
      if (j < lines.length && sameConstruct(lastNonBlank(), lines[j])) {
        cur.push(ln)
        continue
      }
      flush()
      continue
    }
    if (fm) {
      fence = fm[1]
      cur.push(ln)
      continue
    }
    cur.push(ln)
  }
  // 未闭合围栏（流式代码块进行中）：整体留在末 chunk，等闭合后自然稳定
  flush()
  if (!chunks.length && src.trim()) chunks.push(src)
  return chunks
}

/* ---------- thinking 分段（方案 §提示旁注与思考分段：纯文本分段，否决 MD 化） ----------
   空行边界分段，复用 CHUNK_FENCE_RE 的围栏追踪规则（围栏内空行不切段）；
   不拿 Markdown 列表同构合并结果当思考段数。 */

export function splitThinkingSegments(src: string): string[] {
  const lines = src.split('\n')
  const segs: string[] = []
  let cur: string[] = []
  let fence: string | null = null
  const flush = () => {
    if (cur.some((l) => l.trim() !== '')) segs.push(cur.join('\n'))
    cur = []
  }
  for (const ln of lines) {
    const fm = CHUNK_FENCE_RE.exec(ln)
    if (fence != null) {
      cur.push(ln)
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null
      continue
    }
    if (ln.trim() === '') {
      flush()
      continue
    }
    if (fm) {
      fence = fm[1]
      cur.push(ln)
      continue
    }
    cur.push(ln)
  }
  flush()
  return segs
}

/** 首段摘录（完成态 head 用）：首段最多 max 字，超长尾部 …。 */
export function thinkingExcerpt(src: string, max = 160): string {
  const first = splitThinkingSegments(src)[0] ?? ''
  const flat = first.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/** 思考段落 DOM：每段一个 .think-seg（textContent/pre-wrap）；段内围栏范围包 mono 文本节点，
 * 段落其他文字用正文字体，原围栏文字保留（不模拟 MD 高亮）。 */
export function buildThinkingSegments(src: string): HTMLElement[] {
  return splitThinkingSegments(src).map((seg) => {
    const el = document.createElement('div')
    el.className = 'think-seg'
    const lines = seg.split('\n')
    let fence: string | null = null
    let plain: string[] = []
    let code: string[] = []
    const flushPlain = (): void => {
      if (!plain.length) return
      const s = document.createElement('span')
      s.className = 'think-plain'
      s.textContent = plain.join('\n')
      el.appendChild(s)
      plain = []
    }
    const flushCode = (): void => {
      if (!code.length) return
      const s = document.createElement('span')
      s.className = 'think-fence'
      s.textContent = code.join('\n')
      el.appendChild(s)
      code = []
    }
    for (const ln of lines) {
      const fm = CHUNK_FENCE_RE.exec(ln)
      if (fence != null) {
        code.push(ln)
        if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length) {
          fence = null
          flushCode()
        }
        continue
      }
      if (fm) {
        flushPlain()
        fence = fm[1]
        code.push(ln)
        continue
      }
      plain.push(ln)
    }
    flushPlain()
    flushCode()
    return el
  })
}
