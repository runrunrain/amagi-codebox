/**
 * 嵌入皮肤模式（embedded）：codebox 壳以 sandbox iframe（allow-scripts allow-forms，
 * opaque origin）挂载本页，通道凭证经 `#/t=<capability>` fragment 传入。
 * 命中即在 <html> 上挂 `webui-embedded` class，由 webui.css 的 .webui-embedded 分支
 * 把页面面板化（透明基底 + 半透明深色面板 + backdrop-filter），透出宿主皮肤。
 * 独立浏览器访问（无 fragment）完全不受影响。
 *
 * 浅色变体（webui-embedded-light）：宿主在页面 URL query 携带 skin=light 时叠加
 * （amagi-codebox mobile 是浅色应用，iframe 背后铺浅色 canvas——深色变体的浅色
 * 文字落在浅底上不可读）。webui.css 中深色令牌块以 :not(.webui-embedded-light)
 * 排除，文字层级回到 :root 浅色缺省，面板换浅色半透明；桌面端深底宿主（不带
 * query）行为完全不变。提示走 query 而非 fragment：fragment 契约（#/t=<token>）
 * 冻结不动，且旧版本页面遇到未知 query 自然忽略（向后兼容——老宿主配新页面、
 * 新宿主配老页面均不劣化）。
 */

export function isEmbeddedFragment(hash: string): boolean {
  return hash.startsWith('#/t=')
}

/** 浅色皮肤提示参数（冻结契约：skin=light；宿主侧由 iframe src query 携带）。 */
export const EMBED_SKIN_PARAM = 'skin'
export const EMBED_SKIN_LIGHT = 'light'

/** query 是否请求浅色嵌入变体（skin=light 精确匹配，其余取值/缺失一律深色缺省）。 */
export function isLightSkinSearch(search: string): boolean {
  return new URLSearchParams(search).get(EMBED_SKIN_PARAM) === EMBED_SKIN_LIGHT
}

/** 命中嵌入模式时给 root（默认 documentElement）加 class；返回是否命中。 */
export function applyEmbeddedClass(
  hash: string,
  root?: { classList: { add(c: string): void } },
  search = ''
): boolean {
  const embedded = isEmbeddedFragment(hash)
  if (embedded) {
    const el = root ?? document.documentElement
    el.classList.add('webui-embedded')
    if (isLightSkinSearch(search)) el.classList.add('webui-embedded-light')
  }
  return embedded
}
