// Pins what an exposure or zoom row means: its range is factors on the
// flame's own value, and a row saved before that keeps the look it was saved
// with on the flame it is loaded on.
import { describe, expect, it } from 'vitest'
import { AudioMapping } from '@/flame/schema/audioWiring'
import * as v from '@/valibot'
import { carriedTo, isRelativeRow, rangeOn, relativeRow, restatedRow, withTarget, } from './audioRelativeRows'
import type { AudioMappingEntry, FlameTarget } from './audioMapping'

const exposure: FlameTarget = { kind: 'renderSetting', param: 'exposure' }
const zoom: FlameTarget = { kind: 'renderSetting', param: 'zoom' }
const vibrancy: FlameTarget = { kind: 'renderSetting', param: 'vibrancy' }

function row(
  target: FlameTarget,
  range: [number, number],
  extra: Partial<AudioMappingEntry> = {},
): AudioMappingEntry {
  return { audioFeature: 'rms', target, sensitivity: 1, range, ...extra }
}

describe('rangeOn', () => {
  it('reads an exposure range as factors on the brightness the flame has', () => {
    // Exposure is the ln of a gain, so twice as bright is ln 2 more.
    const [lo, hi] = rangeOn(row(exposure, [1, 2], { relative: true }), -4)
    expect(lo).toBeCloseTo(-4, 12)
    expect(hi).toBeCloseTo(-4 + Math.LN2, 12)
  })

  it('reads a zoom range as factors on the zoom the flame has', () => {
    expect(rangeOn(row(zoom, [1, 1.5], { relative: true }), 8)).toEqual([8, 12])
  })

  it('takes a factor of 0 on brightness as black, not as a value that is not a number', () => {
    const [lo] = rangeOn(row(exposure, [0, 1], { relative: true }), 0)
    expect(lo).toBeCloseTo(Math.log(1e-3), 12)
  })

  it('leaves the range of every other row as it is', () => {
    expect(rangeOn(row(vibrancy, [0.4, 1.9]), 0.7)).toEqual([0.4, 1.9])
    expect(rangeOn(row(exposure, [0.6, 1.9]), -4)).toEqual([0.6, 1.9])
  })

  it('does not scale a target that is not measured in factors, whatever it says', () => {
    const odd = row(vibrancy, [0.4, 1.9], { relative: true })
    expect(isRelativeRow(odd)).toBe(false)
    expect(rangeOn(odd, 0.7)).toEqual([0.4, 1.9])
  })
})

describe('restatedRow', () => {
  it.each([
    [exposure, 0.25, [0.6, 1.9]],
    [exposure, -4.6, [0.6, 1.9]],
    [exposure, 1.5, [0, 1]],
    [exposure, 0.25, [1.45, -0.85]],
    [exposure, 2, [-6, 3]],
    [exposure, 8, [-8, 8]],
    [exposure, -8, [-8, 8]],
    [zoom, 1, [0.85, 1.22]],
    [zoom, 40, [0.85, 1.22]],
  ] as [FlameTarget, number, [number, number]][])(
    'plays a saved row on %o at %d over the values it was saved with, %o',
    (target, authored, range) => {
      const restated = restatedRow(row(target, range), authored)
      expect(isRelativeRow(restated)).toBe(true)
      const played = rangeOn(restated, authored)
      expect(played[0]).toBeCloseTo(range[0], 2)
      expect(played[1]).toBeCloseTo(range[1], 2)
    },
  )

  it('keeps a range far outside what exposure can take one the app can save', () => {
    const restated = restatedRow(row(exposure, [-1000, 1000]), 0.25)
    const wiring = { preset: 'custom', mappings: [restated] }
    const saved: unknown = JSON.parse(JSON.stringify(wiring))
    expect(v.safeParse(AudioMapping, saved).success).toBe(true)
    const [lo, hi] = rangeOn(restated, 0.25)
    expect(lo).toBeLessThan(-8)
    expect(hi).toBeGreaterThan(8)
  })

  it('writes factors a person can read', () => {
    expect(restatedRow(row(exposure, [0.6, 1.9]), 0.25).range).toEqual([
      1.419, 5.207,
    ])
  })

  it('returns a row that is relative already, or never is, itself', () => {
    const relative = row(exposure, [0.6, 1.9], { relative: true })
    const other = row(vibrancy, [0.4, 1.9])
    expect(restatedRow(relative, -4)).toBe(relative)
    expect(restatedRow(other, 0.7)).toBe(other)
  })
})

describe('relativeRow', () => {
  it('marks an exposure or zoom row as written in factors, and no other', () => {
    expect(relativeRow(row(exposure, [1, 2]))).toEqual(
      row(exposure, [1, 2], { relative: true }),
    )
    expect(relativeRow(row(vibrancy, [1, 2]))).toEqual(row(vibrancy, [1, 2]))
  })
})

describe('withTarget', () => {
  it('starts a row moved onto exposure at the flame as authored', () => {
    // [0, 1] is black to authored in factors: the range a vibrancy row had
    // means nothing on brightness.
    expect(withTarget(row(vibrancy, [0, 1]), exposure)).toEqual(
      row(exposure, [1, 2], { relative: true }),
    )
  })

  it('keeps the factors of a row moved between exposure and zoom', () => {
    const from = row(exposure, [0.9, 1.3], { relative: true })
    expect(withTarget(from, zoom)).toEqual({ ...from, target: zoom })
  })

  it('gives a row moved off exposure a plain range again', () => {
    expect(
      withTarget(row(exposure, [1, 2], { relative: true }), vibrancy),
    ).toEqual(row(vibrancy, [0.5, 1.5]))
  })

  it('keeps the range of a row moved between two plain targets', () => {
    const a: FlameTarget = { kind: 'finalAffine', param: 'a' }
    expect(withTarget(row(vibrancy, [0.2, 0.9]), a)).toEqual(row(a, [0.2, 0.9]))
  })
})

describe('carriedTo', () => {
  it('moves a value with the setting the flame has now', () => {
    expect(carriedTo(exposure, 0.5, 0, -2)).toBe(-1.5)
    expect(carriedTo(zoom, 1.2, 1, 10)).toBeCloseTo(12, 12)
  })
})
