// Pins the comfort presets: the standard caps as numbers, the frame luminance
// ranges of rule 2, and that every cap but the window lengths grows from
// subtle to standard to intense.
import { describe, expect, it } from 'vitest'
import { COMFORT_CAPS, COMFORT_PRESETS } from './comfortPresets'
import type { ComfortCaps } from './comfortPresets'

describe('comfort presets', () => {
  it('orders the presets subtle, standard, intense', () => {
    expect(COMFORT_PRESETS).toEqual(['subtle', 'standard', 'intense'])
  })

  it('pins the standard caps', () => {
    const caps = COMFORT_CAPS.standard
    expect(caps.zoomLogRate).toBe(0.35)
    expect(caps.zoomWindowRange).toBe(0.02)
    expect(caps.zoomWindowSeconds).toBe(5)
    expect(caps.paletteTurnsPerSecond).toBeCloseTo(45 / 360, 12)
    expect(caps.paletteSpeedRate).toBeCloseTo(0.125 / 0.298, 12)
    expect(caps.brightnessWindowRange).toBe(0.18)
    expect(caps.brightnessWindowSeconds).toBe(0.5)
    expect(caps.brightnessRate).toBe(0.6)
    expect(caps.frameLuminanceRange).toBe(0.045)
    expect(caps.frameLuminanceSeconds).toBe(0.5)
    expect(caps.affineLinearRate).toBeCloseTo((10 * Math.PI) / 180, 12)
    expect(caps.affineOffsetRate).toBe(0.35)
    expect(caps.probabilityLogRate).toBe(0.6)
    expect(caps.colorRate).toBeCloseTo(0.1111, 4)
    expect(caps.colorSpeedRate).toBeCloseTo(0.25, 12)
    expect(caps.variationWeightRate).toBe(0.35)
  })

  it('holds the frame to rule 2: 0.03, 0.045 and 0.09 in 500 ms', () => {
    expect(
      COMFORT_PRESETS.map((preset) => COMFORT_CAPS[preset].frameLuminanceRange),
    ).toEqual([0.03, 0.045, 0.09])
  })

  it('grows every cap from subtle to standard to intense', () => {
    const keys = Object.keys(COMFORT_CAPS.standard) as (keyof ComfortCaps)[]
    const growing = keys.filter(
      (key) =>
        COMFORT_CAPS.subtle[key] < COMFORT_CAPS.standard[key] &&
        COMFORT_CAPS.standard[key] < COMFORT_CAPS.intense[key],
    )
    // The window lengths are the shared constants: brightness and the frame
    // are measured over 500 ms and zoom over 5 s, in every preset.
    expect(keys.filter((key) => !growing.includes(key))).toEqual([
      'zoomWindowSeconds',
      'brightnessWindowSeconds',
      'frameLuminanceSeconds',
    ])
  })
})
