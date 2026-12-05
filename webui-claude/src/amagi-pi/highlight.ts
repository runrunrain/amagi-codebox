/**
 * 轻量三色高亮（内容显示规格 §4.4-2）：关键字 termBlue / 字符串 termGreen / 注释 termGray。
 * 未知语言返回 null（不高亮）。行级扫描，够用即止——不是完整语法分析器。
 */

export interface Seg {
  text: string
  cls: 'kw' | 'str' | 'com' | undefined
}

export type Family = {
  kw: ReadonlySet<string>
  comment: ReadonlyArray<'//' | '#'>
}

const KW = (words: string): ReadonlySet<string> => new Set(words.split(/\s+/))

const JS_KW = KW(`const let var function return if else for while class new import from export async await
  try catch throw typeof interface type enum extends implements static get set yield delete in of do
  switch case break continue default void null true false undefined this super as`)
const GO_KW = KW(`func package import return if else for range switch case break continue type struct
  interface map chan go defer select var const nil true false make new len cap append print println
  error string int int8 int16 int32 int64 uint uint64 float32 float64 bool byte rune`)
const RS_KW = KW(`fn let mut const struct enum impl trait pub use mod match if else for while loop return
  Some None Ok Err self Self crate as dyn move ref where type unsafe true false`)
const PY_KW = KW(`def class return if elif else for while import from as try except finally raise with
  lambda pass break continue None True False and or not in is yield async await global nonlocal del assert`)
const SH_KW = KW(`if then else elif fi for do done while case esac function return local export echo exit
  set source cd ls cat grep sed awk mkdir rm cp mv touch which`)
const JSON_KW = KW(`true false null`)

const FAMILIES: Record<string, Family> = {
  js: { kw: JS_KW, comment: ['//'] },
  ts: { kw: JS_KW, comment: ['//'] },
  tsx: { kw: JS_KW, comment: ['//'] },
  jsx: { kw: JS_KW, comment: ['//'] },
  mjs: { kw: JS_KW, comment: ['//'] },
  cjs: { kw: JS_KW, comment: ['//'] },
  javascript: { kw: JS_KW, comment: ['//'] },
  typescript: { kw: JS_KW, comment: ['//'] },
  go: { kw: GO_KW, comment: ['//'] },
  rs: { kw: RS_KW, comment: ['//'] },
  rust: { kw: RS_KW, comment: ['//'] },
  py: { kw: PY_KW, comment: ['#'] },
  python: { kw: PY_KW, comment: ['#'] },
  sh: { kw: SH_KW, comment: ['#'] },
  bash: { kw: SH_KW, comment: ['#'] },
  zsh: { kw: SH_KW, comment: ['#'] },
  shell: { kw: SH_KW, comment: ['#'] },
  json: { kw: JSON_KW, comment: [] },
  jsonc: { kw: JSON_KW, comment: ['//'] }
}

const STRING_RE = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g

export function familyOf(lang: string | null | undefined): Family | null {
  if (!lang) return null
  return FAMILIES[lang.toLowerCase()] ?? null
}

/** 字符串区间（用于避免把字符串内的 // 或 # 误判为注释）。 */
function stringRanges(line: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  STRING_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = STRING_RE.exec(line)) != null) ranges.push([m.index, m.index + m[0].length])
  return ranges
}

function findCommentStart(line: string, fam: Family): number {
  const ranges = stringRanges(line)
  for (const marker of fam.comment) {
    let idx = line.indexOf(marker)
    while (idx >= 0) {
      if (!ranges.some(([a, b]) => idx >= a && idx < b)) return idx
      idx = line.indexOf(marker, idx + 1)
    }
  }
  return -1
}

/** 单行 → 三色分段。 */
export function highlightLine(line: string, fam: Family): Seg[] {
  const segs: Seg[] = []
  const commentIdx = findCommentStart(line, fam)
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : ''
  // 1) 字符串
  let last = 0
  const pushPlain = (s: string) => {
    if (!s) return
    // 2) 关键字（词边界；跳过字符串区间已在上方处理）
    const parts = s.split(/\b/)
    let buf = ''
    for (const p of parts) {
      if (fam.kw.has(p)) {
        if (buf) {
          segs.push({ text: buf, cls: undefined })
          buf = ''
        }
        segs.push({ text: p, cls: 'kw' })
      } else {
        buf += p
      }
    }
    if (buf) segs.push({ text: buf, cls: undefined })
  }
  let m: RegExpExecArray | null
  while ((m = STRING_RE.exec(codePart)) != null) {
    if (m.index > last) pushPlain(codePart.slice(last, m.index))
    segs.push({ text: m[0], cls: 'str' })
    last = m.index + m[0].length
  }
  if (last < codePart.length) pushPlain(codePart.slice(last))
  if (commentPart) segs.push({ text: commentPart, cls: 'com' })
  return segs.length ? segs : [{ text: line, cls: undefined }]
}
