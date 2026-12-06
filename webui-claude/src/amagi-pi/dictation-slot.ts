/** Child side of the desktop composer bridge. Only the host can record. */
const REQUEST = 'amagi:dictation-slot-request'
const REPORT = 'amagi:dictation-slot'
const EMPTY = { x: 0, y: 0, width: 0, height: 0 }
const LAYOUT_EVENTS = ['resize', 'scroll', 'toggle', 'transitionrun', 'transitionend', 'transitioncancel',
  'animationstart', 'animationend', 'animationcancel', 'pageshow', 'hashchange']

function visibleRect(slot: HTMLElement, win: Window) {
  const doc = slot.ownerDocument
  if (doc.hidden || slot.hidden || !slot.isConnected ||
      slot.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return EMPTY

  const { left, top, right, bottom, width, height } = slot.getBoundingClientRect()
  if (width <= 0 || height <= 0 || left < 0 || top < 0 || right > win.innerWidth || bottom > win.innerHeight) return EMPTY

  // A host control would sit above the whole iframe. Suppress it if the slot is
  // clipped or lies under a menu, modal backdrop or another hit-testable layer.
  const dx = Math.min(1, width / 2), dy = Math.min(1, height / 2)
  for (const [x, y] of [
    [left + width / 2, top + height / 2],
    [left + dx, top + dy], [right - dx, top + dy],
    [left + dx, bottom - dy], [right - dx, bottom - dy],
  ]) {
    if (doc.elementFromPoint(x, y) !== slot) return EMPTY
  }
  return { x: left, y: top, width, height }
}

/**
 * Install on an empty, aria-hidden, hit-testable span (32×32 when unhidden).
 * The integrator supplies its validated fragment capability, never a token
 * received from a message. Install only in the desktop composer.
 */
export function installDictationSlot(slot: HTMLElement, getOwnToken: () => string | null): () => void {
  const doc = slot.ownerDocument
  const view = doc.defaultView
  slot.hidden = true
  if (!view || view.parent === view) return () => {}
  const win = view
  const parent = win.parent
  const embedded = () => doc.documentElement.classList.contains('webui-embedded')
  const footer = slot.parentElement
  let token: string | null = null
  let frame: number | null = null
  let last: typeof EMPTY | undefined

  const size = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : undefined
  const mutations = new MutationObserver(records => {
    // Ignore text-only churn outside the composer (timers, streamed text).
    // Changes to element structure or visibility can also affect occlusion.
    if (records.some(r => r.type === 'attributes' || footer?.contains(r.target) ||
      [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)].some(node => node.nodeType === 1))) schedule()
  })

  function publish(rect: typeof EMPTY) {
    if (last && rect.x === last.x && rect.y === last.y && rect.width === last.width && rect.height === last.height) return
    last = rect
    parent.postMessage({ type: REPORT, token, ...rect }, '*')
  }
  function stopSampling() {
    if (frame !== null) win.cancelAnimationFrame(frame)
    frame = null
  }
  function schedule() {
    if (frame !== null || !token || doc.hidden) return
    // Coalesce layout signals into one paint-time read; no idle polling.
    frame = win.requestAnimationFrame(() => {
      frame = null
      const own = getOwnToken()
      if (token !== own || !embedded()) {
        if (token === own) publish(EMPTY)
        slot.hidden = true
        token = null
        size?.disconnect()
        mutations.disconnect()
        return
      }
      publish(visibleRect(slot, win))
    })
  }
  function suspend() {
    stopSampling()
    if (token && getOwnToken() === token) publish(EMPTY)
  }
  function visibilityChanged() {
    if (doc.hidden) suspend()
    else schedule()
  }
  function onMessage(event: MessageEvent) {
    if (event.source !== parent || !embedded()) return
    const data: unknown = event.data
    if (typeof data !== 'object' || !data || !('type' in data) || data.type !== REQUEST || Object.keys(data).length !== 1) return
    const own = getOwnToken()
    if (!own) return
    if (!token) {
      // Observe the footer/card/dock chain without tying this module to Pi's CSS.
      for (let el: HTMLElement | null = slot; el; el = el.parentElement) size?.observe(el, { box: 'border-box' })
      mutations.observe(doc.documentElement, {
        subtree: true, childList: true, attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'open', 'inert', 'popover', 'aria-expanded', 'aria-modal', 'disabled'],
      })
    }
    token = own
    last = undefined
    slot.hidden = false
    if (doc.hidden) publish(EMPTY)
    else schedule()
  }
  win.addEventListener('message', onMessage)
  for (const event of LAYOUT_EVENTS) win.addEventListener(event, schedule, true)
  win.addEventListener('pagehide', suspend)
  doc.addEventListener('visibilitychange', visibilityChanged)
  if (embedded() && getOwnToken()) parent.postMessage({ type: 'amagi:dictation-slot-ready' }, '*')
  return () => {
    win.removeEventListener('message', onMessage)
    for (const event of LAYOUT_EVENTS) win.removeEventListener(event, schedule, true)
    win.removeEventListener('pagehide', suspend)
    doc.removeEventListener('visibilitychange', visibilityChanged)
    size?.disconnect()
    mutations.disconnect()
    suspend()
    token = null
    slot.hidden = true
  }
}
