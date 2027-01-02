// Pins when a canvas's adaptive filter runs: once for the points it is given,
// again for other points or another setting of its own, and not for anything
// else a redraw brings.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAdaptiveFilter, densityQualityK } from './adaptiveFilter'

const calls = vi.hoisted<string[]>(() => [])

vi.mock('./densityEstimationPipeline', () => ({
  createDensityEstimationPipeline: () => ({
    run: () => calls.push('density'),
    setQualityK: (k: number) => calls.push(`k ${k}`),
    setEstimatorCurve: (curve: number) => calls.push(`curve ${curve}`),
    setSize: (size: number[], reach: number) =>
      calls.push(`widths for ${size.join('x')}, reach ${reach}`),
    destroy: () => calls.push('density gone'),
  }),
}))
vi.mock('./adaptiveBlurPipeline', () => ({
  createAdaptiveBlurPipeline: () => ({
    run: () => calls.push('blur'),
    setSize: (size: number[]) => calls.push(`blur ${size.join('x')}`),
    destroy: () => calls.push('blur gone'),
  }),
}))

const encoder = {
  beginComputePass: () => ({ end: () => calls.push('end') }),
} as unknown as GPUCommandEncoder

const settings = { densityEstimationQuality: 0.8, estimatorCurve: 0.4 }
const filter = () => createAdaptiveFilter({} as never, {} as never, settings)
const ONE_RUN = ['density', 'blur', 'end']

describe('the adaptive filter', () => {
  beforeEach(() => {
    calls.length = 0
  })

  it('filters the points it is given once, however often they are shown', () => {
    const f = filter()
    for (let redraw = 0; redraw < 5; redraw++) f.run(encoder, 7)
    expect(calls).toEqual(ONE_RUN)
  })

  it('filters other points', () => {
    const f = filter()
    f.run(encoder, 0)
    f.run(encoder, 1)
    expect(calls).toEqual([...ONE_RUN, ...ONE_RUN])
  })

  it('filters the same points again after a change to one of its settings', () => {
    const f = filter()
    f.run(encoder, 1)
    f.update({ ...settings, estimatorCurve: 0.6 })
    f.run(encoder, 1)
    f.update({ densityEstimationQuality: 1, estimatorCurve: 0.6 })
    f.run(encoder, 1)
    f.run(encoder, 1)
    expect(calls.filter((c) => c === 'blur')).toHaveLength(3)
    expect(calls).toContain('curve 0.6')
    expect(calls).toContain('k 0.5')
  })

  it('takes a flame with the same settings without filtering or writing again', () => {
    const f = filter()
    f.run(encoder, 1)
    f.update({ ...settings })
    f.run(encoder, 1)
    expect(calls).toEqual(ONE_RUN)
  })

  it('filters the same points again at another size, as far as it is told', () => {
    const f = filter()
    f.run(encoder, 1)
    f.setSize([40, 20], 0.5)
    f.run(encoder, 1)
    expect(calls).toEqual([
      ...ONE_RUN,
      'widths for 40x20, reach 0.5',
      'blur 40x20',
      ...ONE_RUN,
    ])
  })

  it('reads the quality slider, and the K an older flame stored', () => {
    expect(densityQualityK({ densityEstimationQuality: 1 })).toBe(0.5)
    expect(densityQualityK({ densityEstimationQuality: 0 })).toBe(20)
    expect(densityQualityK({ densityEstimationQuality: 8 })).toBe(8)
    expect(densityQualityK({})).toBe(5)
  })
})
