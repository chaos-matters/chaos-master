// Pins the rows the wiring editor makes: on exposure and zoom they scale the
// flame, and silence leaves it as authored or close to it.
import { describe, expect, it } from 'vitest'
import { newWire, randomWire } from './wiringRows'
import type { FlameTarget } from '@/utils/audioAnalysis'

const exposure: FlameTarget = { kind: 'renderSetting', param: 'exposure' }
const zoom: FlameTarget = { kind: 'renderSetting', param: 'zoom' }
const vibrancy: FlameTarget = { kind: 'renderSetting', param: 'vibrancy' }

describe('newWire', () => {
  it.each([exposure, zoom])('starts %o at the flame as authored', (target) => {
    expect(newWire('bass', target)).toEqual({
      audioFeature: 'bass',
      target,
      sensitivity: 0.3,
      range: [1, 2],
      relative: true,
      attackMs: 40,
      releaseMs: 150,
    })
  })

  it('sets every other target between 0 and 1', () => {
    const wire = newWire('bass', vibrancy)
    expect([wire.range, wire.relative]).toEqual([[0, 1], undefined])
  })
})

describe('randomWire', () => {
  const extremes = [() => 0, () => 0.5, () => 0.999]

  it.each([exposure, zoom])(
    'keeps %o close to the flame in silence',
    (target) => {
      for (const random of extremes) {
        const { range, relative } = randomWire('rms', target, random)
        expect(relative).toBe(true)
        expect(range[0]).toBeGreaterThanOrEqual(0.8)
        expect(range[0]).toBeLessThanOrEqual(1.05)
        expect(range[1]).toBeGreaterThan(range[0])
      }
    },
  )

  it('writes numbers a person can read', () => {
    const { range, sensitivity } = randomWire('rms', vibrancy, () => 1 / 3)
    for (const value of [...range, sensitivity]) {
      expect(String(value).length).toBeLessThanOrEqual(4)
    }
  })
})
