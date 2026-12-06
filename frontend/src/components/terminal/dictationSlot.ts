// The iframe only reports layout. Recording always requires a gesture on the
// desktop's own button; never grant microphone or same-origin to the iframe.
export const SLOT_REQUEST = 'amagi:dictation-slot-request'
export const SLOT_REPORT = 'amagi:dictation-slot'

export interface DictationSlot { x: number; y: number; width: number; height: number }

/** null: ignore; zero size: cooperating frame currently has no visible slot. */
export function readDictationSlot(event: MessageEvent, frame: HTMLIFrameElement | null,
  token: string | null): DictationSlot | null {
  if (!token || !frame?.contentWindow || event.source !== frame.contentWindow) return null
  const data = event.data
  if (data?.type !== SLOT_REPORT || data.token !== token) return null
  const { x, y, width, height } = data
  if (![x, y, width, height].every(Number.isFinite)) return null
  if (width === 0 && height === 0) return { x: 0, y: 0, width: 0, height: 0 }
  // A child can describe a mic-sized anchor, not overlay arbitrary host UI.
  if (Math.abs(width - 32) > 0.5 || Math.abs(height - 32) > 0.5 || x < 0 || y < 0 ||
      x + width > frame.clientWidth + 0.5 || y + height > frame.clientHeight + 0.5) return null
  return { x, y, width, height }
}
