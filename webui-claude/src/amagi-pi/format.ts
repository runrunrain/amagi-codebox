/** 格式化与脱敏工具（内容显示规格 §4.4-3/4/5）。 */

/** 时长：<1s 显示 "<1s"；<60s 显示 "0.3s"；≥60s 转 "1m12s"。 */
export function fmtDuration(ms: number | undefined | null): string {
  if (ms == null || !isFinite(ms)) return ''
  if (ms < 1000) return '<1s'
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)}s`
  const m = Math.floor(s / 60)
  const rest = Math.round(s - m * 60)
  return `${m}m${String(rest).padStart(2, '0')}s`
}

/** v1.0.22 本轮用时中文格式（顶栏标签专用）：<1秒 / 45秒 / 1分12秒 / 1时02分03秒。
 * 整秒向下取整；非法值回空串，不足一秒（含负时差）显示 <1秒。 */
export function fmtDurationCn(ms: number | undefined | null): string {
  if (ms == null || !isFinite(ms)) return ''
  const total = Math.floor(ms / 1000)
  if (total < 1) return '<1秒'
  const s = total % 60
  const m = Math.floor(total / 60) % 60
  const h = Math.floor(total / 3600)
  if (h > 0) return `${h}时${String(m).padStart(2, '0')}分${String(s).padStart(2, '0')}秒`
  if (m > 0) return `${m}分${String(s).padStart(2, '0')}秒`
  return `${s}秒`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** 轮次时间戳：HH:MM。 */
export function fmtClock(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 页头会话日期：今日/昨日中文化，其余完整格式（内容显示规格 §4.4-5）。 */
export function fmtSessionDate(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (!isFinite(t)) return ''
  const days = Math.round((startOfDay(now) - startOfDay(t)) / 86400000)
  const clock = fmtClock(t)
  if (days === 0) return `今日 ${clock}`
  if (days === 1) return `昨日 ${clock}`
  const d = new Date(t)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${clock}`
}

/** 路径/参数超宽省略中间（保留首尾，§4.4-4）。 */
export function midEllipsis(text: string, max = 72): string {
  if (text.length <= max) return text
  const head = Math.ceil((max - 1) * 0.6)
  const tail = Math.floor((max - 1) * 0.4)
  return `${text.slice(0, head)}…${text.slice(text.length - tail)}`
}

export function basename(p: string): string {
  if (!p) return p
  const i = p.lastIndexOf('/')
  return i >= 0 ? p.slice(i + 1) : p
}

const SECRET_KEY_RE = /token|secret|password|passphrase|api[-_]?key|authorization|credential|(^|[^a-z])key($|[^a-z])/i

export function isSecretKey(key: string): boolean {
  return SECRET_KEY_RE.test(key)
}

/** 参数摘要：密钥类字段值渲染为 ••••（NFR-4 视觉落地，§7.4）。 */
export function maskArgs(args: Record<string, any> | null | undefined): string {
  if (!args || typeof args !== 'object') return ''
  const parts: string[] = []
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined || v === null || v === '') continue
    const shown = isSecretKey(k) ? '••••' : summarizeArgValue(v)
    if (shown) parts.push(`${k}=${shown}`)
  }
  return parts.join(' ')
}

/** 摘要单段文本：空白归一 + 截断。 */
function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/**
 * 工具参数值摘要（修复 [object Object]）：
 * - edit 型对象（oldText/newText）：`N 处编辑（"old" → "new"…）`，一眼看到改什么；
 * - 字符串数组：项拼接前 3 项，多余以 `…×N` 计数；
 * - 对象数组（非 edit 型）：项数 + 首项 JSON 截断；
 * - 普通对象：JSON.stringify 截断（不再 String(v) 产出 [object Object]）。
 */
function summarizeArgValue(v: unknown): string {
  if (typeof v === 'string') return clip(v, 120)
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) {
    if (v.length === 0) return ''
    if (v.length > 0 && isEditEntries(v)) {
      const first = v[0] as { oldText?: unknown; newText?: unknown }
      const old = clip(typeof first.oldText === 'string' ? first.oldText : '', 24)
      const next = clip(typeof first.newText === 'string' ? first.newText : '', 24)
      const ell = v.length > 1 ? '…' : ''
      return `${v.length} 处编辑（"${old}" → "${next}"${ell}）`
    }
    const items = v.slice(0, 3).map((it) => (typeof it === 'string' ? clip(it, 40) : clip(safeJson(it), 40)))
    const more = v.length > 3 ? ` …×${v.length}` : ''
    return `[${items.join(', ')}${more}]`
  }
  if (typeof v === 'object') return clip(safeJson(v), 80)
  return clip(String(v), 120)
}

/** 是否 edit 型条目数组（每项均含 oldText/newText 字符串字段）。 */
function isEditEntries(v: unknown[]): boolean {
  return v.every(
    (it) => it && typeof it === 'object' &&
      typeof (it as any).oldText === 'string' && typeof (it as any).newText === 'string'
  )
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return String(v)
  }
}

/** 结果文本中的密钥类字段脱敏（宽松正则，覆盖 JSON 与 k=v 形态）。 */
export function maskText(text: string): string {
  if (!text) return text
  return text.replace(
    /(["']?[\w.-]*(?:token|secret|password|authorization|credential|api[-_]?key|key)["']?\s*[:=]\s*)("[^"\n]{0,256}"|'[^'\n]{0,256}'|\S{1,256})/gi,
    (_m, lead: string) => `${lead}"••••"`
  )
}

/** 结果首行（失败卡错误摘要）。 */
export function firstLine(text: string | undefined | null, max = 200): string {
  if (!text) return ''
  const line = text.split('\n').find((l) => l.trim().length > 0) ?? ''
  return midEllipsis(line.trim(), max)
}

/** 简单字符串指纹（去重用，非加密）。 */
export function hashSig(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0
  }
  return (h >>> 0).toString(36)
}

export function textOfUserContent(content: string | any[]): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((b) => b && b.type === 'text')
    .map((b) => b.text)
    .join('\n')
}

/** v1.0.18：用户消息 content 数组中的图片块（剪贴板粘贴路径）。非数组/无图片块 → 空数组；
 * 块形状不做深度校验（服务端/历史源已保证），仅过滤出 type==='image' 且 mimeType 为串的项。 */
export function imagesOfUserContent(content: string | any[]): Array<{ data: string; mimeType: string }> {
  if (!Array.isArray(content)) return []
  const out: Array<{ data: string; mimeType: string }> = []
  for (const b of content) {
    if (b && b.type === 'image' && typeof b.mimeType === 'string' && typeof b.data === 'string') {
      out.push({ data: b.data, mimeType: b.mimeType })
    }
  }
  return out
}

export function textOfToolResultContent(content: any[] | undefined): string {
  if (!Array.isArray(content)) return ''
  return content
    .filter((b) => b && b.type === 'text')
    .map((b) => b.text)
    .join('\n')
}

/** 结果渲染文本：JSON → 格式化（内容显示规格 §4.4-3）。 */
export function resultToText(result: unknown): string {
  if (result == null) return ''
  if (typeof result === 'string') return result
  try {
    return JSON.stringify(result, null, 2)
  } catch {
    return String(result)
  }
}

/** 结果是否按 JSON 渲染（用于 json 高亮）。 */
export function isJsonLike(text: string): boolean {
  const t = text.trim()
  if (!t.startsWith('{') && !t.startsWith('[')) return false
  try {
    JSON.parse(t)
    return true
  } catch {
    return false
  }
}
