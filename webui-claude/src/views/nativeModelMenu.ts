export interface MenuRow { name: string; highlighted: boolean; current: boolean; cell?: [number, number] }
export interface NativeMenu { kind: 'model' | 'effort'; model: string; rows: MenuRow[]; horizontal?: boolean; sessionOnly?: boolean }

export function openCodeStatus(lines: string[]) {
  // The prompt footer is shared by the home screen and active conversations.
  const line = lines.findLast(line => /^\s*┃\s+\S[^┃]*? · /.test(line))
  if (!line) return null
  const [, model, effort] = line.trim().slice(1).split(' · ').map(value => value.trim())
  return model ? { model, effort: effort || '' } : null
}

// OpenCode draws its dialog over the current prompt. Read only the columns
// between its title and "esc". Mouse coordinates refer to that same PTY grid.
export function openCodeMenu(lines: string[], paint: (y: number, x: number) => number): NativeMenu | null {
  const top = lines.findLastIndex(line => /Select (model|variant)\s+esc\b/i.test(line))
  if (top < 0) return null
  const left = lines[top].search(/Select (model|variant)/i)
  const right = lines[top].indexOf('esc', left) + 3
  const kind = /Select variant/i.test(lines[top]) ? 'effort' : 'model'
  const base = paint(top, left)
  let afterSearch = false
  let group = true
  const rows: MenuRow[] = []
  for (let y = top + 1; y < lines.length; y++) {
    const name = lines[y].slice(left, right).trim()
    if (paint(y, left) !== base && paint(y, left + 1) !== base && !name) break
    if (/Connect provider|Favorite ctrl\+|ctrl\+p commands/i.test(name)) break
    if (!afterSearch) { if (/^Search/i.test(name)) afterSearch = true; continue }
    if (!name) { group = true; continue }
    if (kind === 'model' && group) { group = false; continue }
    const highlighted = paint(y, left) !== base
    rows.push({ name, highlighted, current: /●/.test(lines[y].slice(Math.max(0, left - 3), left)), cell: [left + 1, y + 1] })
  }
  if (!rows.length || !rows.some(row => row.highlighted)) return null
  if (kind === 'effort') {
    const order = ['default', 'none', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    rows.sort((a, b) => order.indexOf(a.name.toLowerCase()) - order.indexOf(b.name.toLowerCase()))
  }
  return { kind, model: '', rows }
}

export function nativePromptState(harness: string, lines: string[], cursorY: number, cursorX: number, dimHint: boolean) {
  // Claude can park the real cursor outside its prompt. Inspect the latest
  // prompt, including its contents, so an older empty prompt cannot win.
  const row = harness === 'claudecode' ? lines.findLastIndex(line => /^\s*❯(?:\s|$)/.test(line)) : cursorY
  const line = lines[row] ?? ''
  const marker = /^\s*[›❯](?:\s|$)/.exec(line)
  if (!marker) return 'unknown'
  if ((line.slice(marker[0].length).trim() && !(row === cursorY && cursorX <= marker[0].length && dimHint)) ||
      (row === cursorY && cursorX > marker[0].length + 1)) return 'occupied'
  for (const next of lines.slice(row + 1)) {
    const value = next.trim()
    if (!value) continue
    if (/^(?:─{3,}|━{3,}|\? for shortcuts\b)|\s[·•]\s/i.test(value)) break
    return 'occupied' // a multiline draft with the cursor on its empty first line
  }
  return lines.slice(row).some(l => /esc to (cancel|interrupt)|enter to confirm/i.test(l)) ? 'unknown' : 'empty'
}

// Only interpret numbered rows inside a live harness picker, bounded by its
// navigation footer. Chat prose and previous terminal scrollback are not menus.
export function nativeModelMenu(lines: string[]): NativeMenu | null {
  const text = lines.map(l => l.trim())
  const footer = text.findLastIndex(l => /enter to (confirm|select|set as default).*esc to (go back|cancel|exit)/i.test(l))
  if (footer < 0 || text.slice(footer + 1).some(l => /^[›❯]/.test(l))) return null
  const sessionOnly = /\bs (to use |for )this session only/i.test(text[footer])
  if (text[footer].includes('←/→ to adjust') && text.slice(0, footer).includes('Effort')) {
    const gauge = lines.slice(0, footer).findLastIndex(l => l.includes('▲'))
    if (gauge < 0) return null
    const knob = lines[gauge].indexOf('▲')
    const levels = [...(lines[gauge + 1] || '').matchAll(/\b(low|medium|high|xhigh|max|ultra)\b/gi)]
    if (!levels.length) return null
    const distance = (m: RegExpExecArray) => Math.abs(m.index + (m[0].length - 1) / 2 - knob)
    const active = levels.reduce((a, b) => distance(a) <= distance(b) ? a : b)
    return { kind: 'effort', model: '', horizontal: true, sessionOnly,
      rows: levels.map(m => ({ name: m[0], highlighted: m === active, current: m === active })) }
  }
  const start = text.slice(0, footer).findLastIndex(l => /^(select (a |the )?model\b|select reasoning level\b)/i.test(l))
  if (start < 0) return null
  const rows: MenuRow[] = []
  for (const line of text.slice(start + 1, footer)) {
    const m = /^([›❯>])?\s*\d+[.)]\s+(.+)$/.exec(line)
    if (!m) continue
    const name = m[2].split(/\s{2,}/)[0].replace(/\s*\((current|default)\)\s*$/i, '').replace(/\s*✔$/, '').trim()
    rows.push({ name, highlighted: !!m[1], current: /\(current\)|✔/.test(m[2]) })
  }
  if (!rows.some(r => r.highlighted)) return null
  const effort = /^select reasoning level(?: for (.+))?/i.exec(text[start])
  return { kind: effort ? 'effort' : 'model', model: effort?.[1] || '', rows, sessionOnly }
}

export function nativeLevel(name: string) {
  const levels: Record<string, string> = { 'minimal': '最低', 'low': '低', 'medium': '中', 'high': '高', 'extra high': '极高', 'xhigh': '极高', 'max': '最高', 'ultra': '超高' }
  return name.toLowerCase() === 'default' ? '默认' : levels[name.toLowerCase()] ?? name
}
