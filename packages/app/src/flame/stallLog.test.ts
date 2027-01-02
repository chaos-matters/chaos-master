import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStallLog } from './stallLog'

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

describe('the log of stalled frames', () => {
  afterEach(() => {
    warn.mockClear()
  })

  it('tells a stall at its first frame and then once in sixty', () => {
    const log = createStallLog(true)
    for (let frame = 0; frame < 125; frame++) log.stalled('no size', '0x0')
    expect(warn.mock.calls.flat()).toEqual(
      [1, 60, 120].map(
        (n) =>
          `[Flam3] renderTick bailing: no size (canvasSize: 0x0, ${n} consecutive frames)`,
      ),
    )
  })

  it('counts anew for another reason, and after a frame that drew', () => {
    const log = createStallLog(true)
    log.stalled('gpu')
    log.stalled('size')
    log.drew()
    log.stalled('size')
    expect(warn).toHaveBeenCalledTimes(3)
    expect(warn).toHaveBeenLastCalledWith(
      '[Flam3] renderTick bailing: size (1 consecutive frames)',
    )
  })

  it('says nothing outside a debug build', () => {
    createStallLog(false).stalled('gpu')
    expect(warn).not.toHaveBeenCalled()
  })
})
