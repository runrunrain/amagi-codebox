import { describe, expect, it } from 'vitest'
import { filterLogs, isRoutineLog } from '../utils/logFilters'

const sync = { time: '12:00', source: 'usage', level: 'INFO', message: '同步完成', detail: 'errors=0' }
const warning = { ...sync, level: 'WARN', detail: 'errors=1' }
const failure = { ...sync, source: 'launch', level: 'ERROR', message: '启动失败', detail: 'id=ABC' }

describe('系统日志筛选', () => {
  it('仅隐藏明确成功的周期任务，保留旧版 INFO 错误', () => {
    expect(isRoutineLog(sync)).toBe(true)
    expect(isRoutineLog({ ...sync, detail: 'errors=12' })).toBe(false)
    expect(isRoutineLog({ ...sync, level: 'WARN' })).toBe(false)
    const probe = { ...sync, source: 'quota-probe', message: '额度探测完成' }
    expect(isRoutineLog({ ...probe, detail: 'status=ok' })).toBe(true)
    expect(isRoutineLog({ ...probe, detail: 'status=error' })).toBe(false)
  })
  it('按精确级别或异常组合筛选，支持来源名称和会话 ID', () => {
    const rows = [sync, warning, failure]
    expect(filterLogs(rows, 'WARN', '', '', false)).toEqual([warning])
    expect(filterLogs(rows, 'issues', '', '', true)).toEqual([warning, failure])
    expect(filterLogs(rows, '', 'launch', 'abc', true)).toEqual([failure])
    expect(filterLogs(rows, '', '', '会话启动', true)).toEqual([failure])
  })
})
