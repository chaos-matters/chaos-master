import { describe, expect, it } from 'vitest'
import { estimateIterationCount } from './iterationBudget'

const timings = { ifsMs: 2, adaptiveFilterMs: 4, colorGradingMs: 1 }
const frame = { saturate: false, shows: false, filters: true }

describe('the batches of points one frame draws', () => {
  it('fill 33 ms of a frame that only draws points', () => {
    expect(estimateIterationCount(timings, frame)).toBe(17)
  })

  it('leave a frame that shows the picture the time to paint it, in 14 ms', () => {
    const shows = { ...frame, shows: true }
    expect(estimateIterationCount(timings, shows)).toBe(5)
    expect(estimateIterationCount(timings, { ...shows, filters: false })).toBe(
      7,
    )
  })

  it('fill 50 ms for a benchmark', () => {
    expect(estimateIterationCount(timings, { ...frame, saturate: true })).toBe(
      25,
    )
  })

  it('are never fewer than one, however slow the GPU, nor more than a thousand', () => {
    const at = (ifsMs: number) =>
      estimateIterationCount({ ...timings, ifsMs }, frame)
    expect(at(96)).toBe(1)
    expect(at(0)).toBe(1000)
  })
})
