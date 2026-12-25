// Pins the estimate a build without GPU timestamps paces itself by: the time a
// frame took, over the batches of points it drew.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTimestampQuery } from './createTimestampQuery'

const encoder = {} as GPUCommandEncoder

describe('the estimated time of a batch of points', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** A frame of `batches` that the GPU finishes after `ms`. */
  function frame(
    query: ReturnType<typeof createTimestampQuery<'ifsMs'>>,
    batches: number,
    ms: number,
  ) {
    query.write(encoder, batches)
    vi.advanceTimersByTime(ms)
    void query.read(0)
    return query.average()!.ifsMs
  }

  it('is the frame over its batches', () => {
    const query = createTimestampQuery({} as GPUDevice, ['ifsMs'])
    expect(frame(query, 1, 90)).toBeCloseTo(90, 3)
    expect(frame(query, 4, 200)).toBeCloseTo(50, 3)
  })

  it('stays where it is over redraws without points', () => {
    const query = createTimestampQuery({} as GPUDevice, ['ifsMs'])
    frame(query, 1, 90)
    for (let redraw = 0; redraw < 3; redraw++) {
      expect(frame(query, 0, 4)).toBeCloseTo(90, 3)
    }
    expect(frame(query, 2, 160)).toBeCloseTo(80, 3)
  })
})
