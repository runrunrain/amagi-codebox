import { describe, expect, it } from 'vitest'
import { readDictationSlot, SLOT_REPORT } from '../../../components/terminal/dictationSlot'

const frame = { contentWindow: {}, clientWidth: 600, clientHeight: 400 } as HTMLIFrameElement
const rect = { x: 502.5, y: 354, width: 32, height: 32 }
const data = { type: SLOT_REPORT, token: 'own', ...rect }
function parse(change = {}, source: unknown = frame.contentWindow) {
  return readDictationSlot({ data: { ...data, ...change }, source } as MessageEvent, frame, 'own')
}

describe('desktop dictation anchor', () => {
  it('accepts a visible slot or a cooperating but obscured slot', () => {
    expect(parse()).toEqual(rect)
    expect(parse({ width: 0, height: 0 })).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })
  it('ignores sibling windows, stale credentials, malformed and out-of-frame coordinates', () => {
    expect(parse({}, {})).toBeNull()
    for (const change of [{ token: '' }, { type: 'amagi:start-recording' }, { x: NaN },
      { y: '20' }, { x: -2 }, { x: 573 }, { y: 400 }, { width: 600 }, { height: -1 }]) {
      expect(parse(change)).toBeNull()
    }
  })
})
