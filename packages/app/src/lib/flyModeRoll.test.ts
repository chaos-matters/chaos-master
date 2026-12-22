import { describe, expect, it } from 'vitest'
import { rollAfterFlyModeChange } from './flyModeRoll'

describe('rollAfterFlyModeChange', () => {
  it('levels the horizon as fly mode ends', () => {
    expect(rollAfterFlyModeChange(true, false)).toBe(0)
  })

  it.each([
    ['fly mode starts', false, true],
    ['the camera keeps flying', true, true],
    ['the camera keeps orbiting', false, false],
  ])('keeps the roll where %s', (_, was, now) => {
    expect(rollAfterFlyModeChange(was, now)).toBeUndefined()
  })
})
