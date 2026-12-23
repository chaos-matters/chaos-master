import { describe, expect, it } from 'vitest'
import { similarityColor } from './similarityColor'

describe('similarityColor', () => {
  it.each([
    [100, 'close'],
    [85, 'close'],
    [84.9, 'related'],
    [60, 'related'],
    [59.9, 'far'],
    [0, 'far'],
  ])('writes %s percent as a %s match', (percent, match) => {
    expect(similarityColor(percent)).toMatch(`var(--color-match-${match}, #`)
  })
})
