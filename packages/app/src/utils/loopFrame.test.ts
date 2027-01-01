import { describe, expect, it } from 'vitest'
import { loopFrameAt } from './loopFrame'
import { defaultConfig } from './timeline'

describe('loopFrameAt', () => {
  it('runs 90 frames at 30fps where the animation has no timeline', () => {
    expect([0, 1000, 2999, 3000].map((ms) => loopFrameAt(ms))).toEqual([
      0, 30, 89, 0,
    ])
  })

  it('runs the whole of a longer loop, at its own rate', () => {
    const config = { ...defaultConfig(), fps: 60, endFrame: 180 }
    expect(
      [1000, 2000, 2999, 3000].map((ms) => loopFrameAt(ms, config)),
    ).toEqual([60, 120, 179, 0])
  })
})
