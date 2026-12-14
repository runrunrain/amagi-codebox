/** A pasted address may omit scheme and port. A QR must identify a concrete
 * CodeBox origin. Discarding arbitrary paths/fragments can send a code to the
 * wrong application, so only accept the desktop pairing URL or legacy JSON. */
export interface PairingTarget { origin: string; code: string; expiresAt: number | null }

export function normalizeCode(input: string): string {
  const code = input.replace(/[\s-]/g, '').toUpperCase()
  if (code && !/^[A-Z2-7]{26}$/.test(code)) throw new Error('配对码应为 26 位字母或数字 2–7，请核对后重试。')
  return code
}

export function pairingTarget(text: string, scanned = false, now = Date.now()): PairingTarget {
  let raw = text.trim()
  let code = ''
  let expires: unknown
  if (raw.startsWith('{')) {
    let qr
    try { qr = JSON.parse(raw) } catch { throw new Error('二维码内容无法识别，请扫描桌面端的配对二维码。') }
    if (typeof qr.url !== 'string' || typeof qr.code !== 'string') throw new Error('配对信息不完整，请重新扫码。')
    raw = qr.url
    code = qr.code
    expires = qr.expiresAt
    scanned = true
  }
  const invalid = '请输入电脑的局域网地址和端口，例如 192.168.1.8:8680。'
  const explicit = /^https?:\/\//i.test(raw)
  if (!raw || /[\s\\@]/.test(raw) || (scanned && !explicit) || (!explicit && raw.includes('://'))) throw new Error(invalid)
  let url
  try { url = new URL(explicit ? raw : 'http://' + raw) } catch { throw new Error(invalid) }
  if (!url.hostname || url.username || url.password || url.search || url.pathname !== '/' || url.port === '0'
    || url.hostname.endsWith('.') || url.hostname === 'codebox.invalid'
    || /^(0\.0\.0\.0|127\..*|localhost|\[::1?\])$/.test(url.hostname)
    || (!url.hostname.startsWith('[') && !url.hostname.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)))) {
    throw new Error(invalid)
  }
  if (!explicit && !/:\d+\/?$/.test(raw)) url.port = '8680'
  if (url.hash) {
    if (code || !url.hash.startsWith('#/connect?')) throw new Error(invalid)
    const params = new URLSearchParams(url.hash.slice('#/connect?'.length))
    if (params.getAll('code').length !== 1) throw new Error('链接缺少有效的配对码。')
    code = params.get('code') ?? ''
    expires = params.get('expiresAt')
    scanned = true
  }
  code = normalizeCode(code)
  if (scanned && !code) throw new Error('请扫描电脑「设置 → 远程控制」中的配对二维码。')
  let expiresAt = null
  if (expires != null) {
    expiresAt = /^\d+$/.test(String(expires)) ? Number(expires) : Date.parse(String(expires))
    if (!Number.isFinite(expiresAt) || expiresAt <= now) throw new Error('配对码已过期，请在电脑上重新生成。')
  }
  return { origin: url.origin, code, expiresAt }
}
