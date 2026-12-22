import { describe, expect, it } from 'vitest'
import { autoExposure3D } from './autoExposure3D'
import { examples } from './examples'
import type { FlameDescriptor } from './schema/flameSchema'

/** Auto exposure on, set at exposure 0.5 with the camera 2 away, now 6 away. */
const settings = (
  change: Partial<FlameDescriptor['renderSettings']> = {},
  radius = 6,
): FlameDescriptor['renderSettings'] => {
  const base = examples.example40.renderSettings
  return {
    ...base,
    dimensions: 3,
    camera3D: { ...base.camera3D, radius },
    autoExposure3D: true,
    autoExposure3DBase: 0.5,
    autoExposure3DStrength: 2,
    autoExposure3DRefRadius: 2,
    ...change,
  }
}

describe('autoExposure3D', () => {
  it('raises the exposure it was set at by the distance since then', () => {
    expect(autoExposure3D(settings())).toBeCloseTo(0.5 + 2 * Math.log(3), 10)
  })

  it('is the exposure it was set at where the camera has not moved', () => {
    expect(autoExposure3D(settings({}, 2))).toBe(0.5)
  })

  it.each([
    ['Auto exposure is off', settings({ autoExposure3D: false })],
    ['the flame is 2D', settings({ dimensions: 2 })],
    ['the camera has no distance', settings({}, 0)],
    ['it was set at no distance', settings({ autoExposure3DRefRadius: 0 })],
  ])('leaves the exposure alone where %s', (_, rs) => {
    expect(autoExposure3D(rs)).toBeUndefined()
  })
})
