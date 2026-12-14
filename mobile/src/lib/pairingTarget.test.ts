import { describe, expect, it } from 'vitest'
import { pairingTarget, normalizeCode } from './pairingTarget'

const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const origin = 'http://192.168.1.10:8680'
const expiresAt = '2027-01-01T01:02:03Z'
const time = Date.parse(expiresAt)
const qr = origin + '/#/connect?code=' + code + '&expiresAt=' + encodeURIComponent(expiresAt)

describe('Android 配对输入', () => {
  it.each([
    ['192.168.1.10', origin], ['192.168.1.10:8680', origin],
    ['[fd00::8]', 'http://[fd00::8]:8680'], ['[fd00::8]:8681', 'http://[fd00::8]:8681'],
    ['http://pc.local:80', 'http://pc.local'], ['https://pc.example.net/', 'https://pc.example.net'],
  ])('规范化地址 %s', (text, expected) => {
    expect(pairingTarget(text)).toEqual({ origin: expected, code: '', expiresAt: null })
  })
  it('仅在内存中拆出二维码中的一次性材料，支持粘贴和旧 JSON', () => {
    const target = { origin, code, expiresAt: time }
    expect(pairingTarget(qr, true, time - 1)).toEqual(target)
    expect(pairingTarget(qr, false, time - 1)).toEqual(target)
    expect(pairingTarget(JSON.stringify({ url: origin, code, expiresAt }), true, time - 1)).toEqual(target)
    expect(normalizeCode(' abc-defghijkLMNOPQRSTUVWXYZ ')).toBe(code)
  })
  it.each([
    'codebox.invalid', 'localhost', '[::]', '0.0.0.0:8680', '127.0.0.1', 'http://u:p@pc',
    'javascript:alert(1)', 'file:///etc/', 'ftp://pc', 'https://pc:0', 'https://pc:99999',
    'http://pc/path', 'http://pc?code=secret', 'http://pc/#/login?code=' + code,
    'http://pc/#/connect?code=' + code + '&code=' + code, 'bad host', 'http://_underscore',
  ])('拒绝歧义地址 %s', (value) => expect(() => pairingTarget(value)).toThrow())
  it('拒绝失效、畸形或缺失材料，避免消耗误输次数', () => {
    expect(() => pairingTarget(qr, true, time)).toThrow(/过期/)
    expect(() => pairingTarget(origin, true)).toThrow(/二维码/)
    expect(() => pairingTarget('{"code":"x"}', true)).toThrow()
    expect(() => normalizeCode('0'.repeat(26))).toThrow()
  })
})
