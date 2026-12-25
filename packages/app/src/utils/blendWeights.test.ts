import { createRoot, createSignal } from 'solid-js'
import { describe, expect, it } from 'vitest'
import { createBlendWeights } from './blendWeights'

type Case = {
  picked?: boolean
  hovered?: boolean
  stored?: number
  animated?: boolean
  tracks?: number
  keyed?: number | null
}

/** 0.4 is the weight a hover is shown at in all of these. */
function weights(given: Case) {
  return createRoot((dispose) => {
    const { document, canvas } = createBlendWeights(
      {
        animationEnabled: () => given.animated ?? false,
        tracks: () => Array.from({ length: given.tracks ?? 0 }) as never,
        resolveValueAtPath: (path) =>
          path === 'blendWeight' ? (given.keyed ?? null) : null,
        currentFrame: () => 7,
      },
      {
        picked: () => given.picked ?? false,
        stored: () => given.stored ?? 0,
        hovered: () => given.hovered ?? false,
        preview: 0.4,
      },
    )
    const result = { document: document(), canvas: canvas() }
    dispose()
    return result
  })
}

describe('the weight a blend is mixed at', () => {
  it('is the stored one, on the canvas and in an export alike', () => {
    expect(weights({ picked: true, stored: 0.7 })).toEqual({
      document: 0.7,
      canvas: 0.7,
    })
  })

  it('is the keyframed one while an animation drives it', () => {
    const morph = { picked: true, stored: 1, animated: true, tracks: 1 }
    expect(weights({ ...morph, keyed: 0.25 })).toEqual({
      document: 0.25,
      canvas: 0.25,
    })
    // Tracks for something else leave the stored weight.
    expect(weights({ ...morph, keyed: null })).toEqual({
      document: 1,
      canvas: 1,
    })
    expect(weights({ ...morph, animated: false, keyed: 0.25 })).toEqual({
      document: 1,
      canvas: 1,
    })
  })

  it('shows a hovered partner at its own weight and leaves the export its own', () => {
    expect(weights({ hovered: true })).toEqual({ document: 0, canvas: 0.4 })
    expect(weights({ hovered: true, picked: true, stored: 0.9 })).toEqual({
      document: 0.9,
      canvas: 0.4,
    })
  })

  it('keeps an unblended export out of the keyframes a hover follows', () => {
    expect(
      weights({ hovered: true, animated: true, tracks: 1, keyed: 0.25 }),
    ).toEqual({ document: 0, canvas: 0.25 })
  })

  it('follows a hover that begins and ends', () => {
    createRoot((dispose) => {
      const [hovered, setHovered] = createSignal(false)
      const { canvas } = createBlendWeights(
        {
          animationEnabled: () => false,
          tracks: () => [],
          resolveValueAtPath: () => null,
          currentFrame: () => 0,
        },
        { picked: () => true, stored: () => 0.9, hovered, preview: 0.4 },
      )
      expect(canvas()).toBe(0.9)
      setHovered(true)
      expect(canvas()).toBe(0.4)
      setHovered(false)
      expect(canvas()).toBe(0.9)
      dispose()
    })
  })
})
