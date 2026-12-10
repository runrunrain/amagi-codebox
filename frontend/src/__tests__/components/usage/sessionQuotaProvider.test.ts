import { describe, expect, it } from 'vitest'
import { sessionQuotaProvider } from '../../../components/usage/quotaModel'

/**
 * v1.3.80 回归：会话 → 额度 provider 名解析。
 *
 * 现场根因：pi 会话的 SessionInfo.Provider 是 AppType 字面量 "pi"（真实
 * provider 名在 Preset 字段），strip 拿 "pi" 探测命中后端「provider 不存在」
 * error（不落盘不留日志），条上常显「额度获取失败」。
 */
describe('sessionQuotaProvider', () => {
  it('pi 会话：真实 provider 名取自 Preset 字段', () => {
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: 'glm' })).toBe('glm')
  })

  it('pi 登录会话：google-ai-ultra 归一为固定键，其余登录来源保持原值', () => {
    // base64url("google-ai-ultra") = "Z29vZ2xlLWFpLXVsdHJh"
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: 'pi-login/Z29vZ2xlLWFpLXVsdHJh' })).toBe('google-ai-ultra')
    // base64url("openai-codex") = "b3BlbmFpLWNvZGV4"
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: 'pi-login/b3BlbmFpLWNvZGV4' })).toBe('pi-login/b3BlbmFpLWNvZGV4')
  })

  it('R1 回归：字面 "pi-login" 与公共 "pi-login/Daily" 不被误判为登录来源', () => {
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: 'pi-login' })).toBe('pi-login')
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: 'pi-login/Daily' })).toBe('pi-login/Daily')
  })

  it('pi 会话未选 provider（preset 空）→ 空串（额度不可查）', () => {
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi', preset: '' })).toBe('')
    expect(sessionQuotaProvider({ appType: 'pi', provider: 'pi' })).toBe('')
  })

  it('codex 会话：preset 有值取该名；空则回落 codex 订阅固定键', () => {
    expect(sessionQuotaProvider({ appType: 'codex', provider: 'codex', preset: 'openai-relay' })).toBe('openai-relay')
    expect(sessionQuotaProvider({ appType: 'codex', provider: 'codex', preset: '' })).toBe('codex')
  })

  it('claudecode/opencode 会话：Provider 字段即 provider 名', () => {
    expect(sessionQuotaProvider({ appType: 'claudecode', provider: 'glm', preset: 'p1' })).toBe('glm')
    expect(sessionQuotaProvider({ appType: 'opencode', provider: 'deepseek', preset: '' })).toBe('deepseek')
  })

  it('字段缺省安全：undefined 全兜底', () => {
    expect(sessionQuotaProvider({})).toBe('')
  })
})
