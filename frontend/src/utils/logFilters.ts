export interface LogEntry {
  time: string
  level: string
  source: string
  message: string
  detail?: string
}

export const sourceLabels: Record<string, string> = {
  launch: '会话启动', session: '会话运行', 'ai-proxy': 'AI 代理分流',
  benchmark: 'Terminal-Bench', envcheck: '环境检测', provider: '提供商与预设',
  sharedmarket: '共用市场', sharedmcp: '共用 MCP', wslsupply: 'WSL 同步',
  usage: '使用统计', 'quota-probe': '额度探测', plugin: '插件', app: '应用',
}

export function isRoutineLog(e: LogEntry) {
  if (e.level !== 'INFO') return false
  if (e.source === 'usage' && e.message === '同步完成') return /\berrors=0\b/.test(e.detail || '')
  return e.source === 'quota-probe' && e.message === '额度探测完成' && /\bstatus=ok\b/.test(e.detail || '')
}

export function filterLogs(rows: LogEntry[], level: string, source: string, keyword: string, hideRoutine: boolean) {
  const query = keyword.trim().toLowerCase()
  return rows.filter(e => {
    if (level === 'issues' ? !['WARN', 'ERROR'].includes(e.level) : level && e.level !== level) return false
    if (source && source !== e.source) return false
    if (hideRoutine && isRoutineLog(e)) return false
    return !query || [e.time, e.source, sourceLabels[e.source], e.message, e.detail]
      .some(value => value?.toLowerCase().includes(query))
  })
}
