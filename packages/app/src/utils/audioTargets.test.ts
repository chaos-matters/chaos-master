// Pins the flame writers after their move out of audioAnalysis.ts: what they
// write, the schema hold on render settings, and the re-export.
import { describe, expect, it } from 'vitest'
import * as analysis from './audioAnalysis'
import { flameTargetKey, flameTargetPath } from './audioMapping'
import { applyAudioTargetValues, readTargetValue } from './audioTargets'
import type { FlameTarget } from './audioMapping'

describe('audioTargets', () => {
  it('writes a render setting into the flame it is given', () => {
    const flame: Record<string, unknown> = {
      renderSettings: { exposure: 0.25 },
    }
    applyAudioTargetValues(flame, [
      { target: { kind: 'renderSetting', param: 'exposure' }, value: 0.75 },
    ])
    expect(flame.renderSettings).toEqual({ exposure: 0.75 })
  })

  it('wraps palettePhase the way the shader reads it', () => {
    const flame: Record<string, unknown> = { renderSettings: {} }
    applyAudioTargetValues(flame, [
      { target: { kind: 'renderSetting', param: 'palettePhase' }, value: 1.25 },
    ])
    expect(flame.renderSettings).toEqual({ palettePhase: 0.25 })
  })

  it('is the module audioAnalysis re-exports', () => {
    expect(analysis.applyAudioTargetValues).toBe(applyAudioTargetValues)
  })
})

describe('readTargetValue', () => {
  const flame = {
    renderSettings: { exposure: 0.25, camera: { zoom: 1.5 } },
    transforms: {
      t0: {
        probability: 0.4,
        preAffine: { a: 0.9, b: 0, c: 0.1, d: 0, e: 0.8, f: 0 },
        postAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        color: { x: 0.3, y: 0.6 },
        colorSpeed: 0.45,
        variations: { v0: { type: 'linearVar', weight: 0.7 } },
      },
    },
    finalTransform: { a: 1, b: 0, c: 0.05, d: 0, e: 1, f: 0 },
  }

  it('reads each kind of target from the flame as authored', () => {
    expect([
      readTargetValue(flame, { kind: 'renderSetting', param: 'exposure' }),
      readTargetValue(flame, { kind: 'renderSetting', param: 'zoom' }),
      readTargetValue(flame, {
        kind: 'transformAffine',
        transformIdx: 0,
        matrix: 'preAffine',
        param: 'e',
      }),
      readTargetValue(flame, {
        kind: 'transformProperty',
        transformIdx: 0,
        property: 'probability',
      }),
      readTargetValue(flame, {
        kind: 'transformProperty',
        transformIdx: 0,
        property: 'colorY',
      }),
      readTargetValue(flame, {
        kind: 'transformProperty',
        transformIdx: 0,
        property: 'colorSpeed',
      }),
      readTargetValue(flame, {
        kind: 'variationWeight',
        transformIdx: 0,
        variationType: 'linearVar',
      }),
      readTargetValue(flame, { kind: 'finalAffine', param: 'c' }),
    ]).toEqual([0.25, 1.5, 0.8, 0.4, 0.6, 0.45, 0.7, 0.05])
  })

  it('is undefined for what the flame does not carry', () => {
    expect([
      readTargetValue(flame, { kind: 'renderSetting', param: 'vibrancy' }),
      readTargetValue(flame, {
        kind: 'transformAffine',
        transformIdx: 3,
        matrix: 'preAffine',
        param: 'a',
      }),
      readTargetValue(flame, {
        kind: 'variationWeight',
        transformIdx: 0,
        variationType: 'swirlVar',
      }),
    ]).toEqual([undefined, undefined, undefined])
  })
})

describe('targets that carry ids', () => {
  function flameWithTwoLinear() {
    return {
      transforms: {
        t_first: {
          probability: 0.5,
          variations: {
            v_a: { type: 'linearVar', weight: 1 },
            v_b: { type: 'linearVar', weight: 0.3 },
          },
        },
        t_second: { probability: 0.25, variations: {} },
      },
    }
  }
  const weightOf = (variationId: string, value: number) => ({
    target: {
      kind: 'variationWeight' as const,
      transformIdx: 0,
      transformId: 't_first',
      variationType: 'linearVar',
      variationId,
    },
    value,
  })

  it('drives two variations of one type separately', () => {
    const flame = flameWithTwoLinear()
    applyAudioTargetValues(flame, [weightOf('v_b', 2), weightOf('v_a', 0.5)])
    expect(flame.transforms.t_first.variations.v_a.weight).toBe(0.5)
    expect(flame.transforms.t_first.variations.v_b.weight).toBe(2)
    expect(flameTargetKey(weightOf('v_a', 0).target)).not.toBe(
      flameTargetKey(weightOf('v_b', 0).target),
    )
  })

  it('follows its transform when the flame is reordered', () => {
    const flame = flameWithTwoLinear()
    const probability = {
      kind: 'transformProperty' as const,
      transformIdx: 0,
      transformId: 't_second',
      property: 'probability' as const,
    }
    applyAudioTargetValues(flame, [{ target: probability, value: 0.8 }])
    expect(flame.transforms.t_second.probability).toBe(0.8)
    expect(flame.transforms.t_first.probability).toBe(0.5)
    expect(readTargetValue(flame, probability)).toBe(0.8)
  })

  it('goes inert when its transform or variation is gone', () => {
    const flame = flameWithTwoLinear()
    const before = JSON.stringify(flame)
    const gone = {
      kind: 'transformAffine' as const,
      transformIdx: 0,
      transformId: 't_deleted',
      matrix: 'preAffine' as const,
      param: 'a' as const,
    }
    applyAudioTargetValues(flame, [
      { target: gone, value: 3 },
      weightOf('v_deleted', 3),
    ])
    expect(JSON.stringify(flame)).toBe(before)
    expect(readTargetValue(flame, gone)).toBeUndefined()
  })
})

describe('variation weights stay finite', () => {
  it('keeps the authored weight when the settled value is not a number', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const flame = {
        transforms: {
          t_only: {
            variations: { v_only: { type: 'linearVar', weight: 0.7 } },
          },
        },
      }
      applyAudioTargetValues(flame, [
        {
          target: {
            kind: 'variationWeight',
            transformIdx: 0,
            variationType: 'linearVar',
          },
          value,
        },
      ])
      expect(flame.transforms.t_only.variations.v_only.weight).toBe(0.7)
    }
  })
})

describe('every writer keeps the authored value for a value that is not finite', () => {
  const authoredFlame = () => ({
    transforms: {
      t0: {
        preAffine: { a: 0.9, b: 0, c: 0.1, d: 0, e: 0.8, f: 0 },
        postAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        color: { x: 0.3, y: 0.6 },
      },
    },
    finalTransform: { a: 1, b: 0, c: 0.05, d: 0, e: 1, f: 0 },
  })
  const targets: FlameTarget[] = [
    {
      kind: 'transformAffine',
      transformIdx: 0,
      transformId: 't0',
      matrix: 'preAffine',
      param: 'a',
    },
    {
      kind: 'transformAffine',
      transformIdx: 0,
      transformId: 't0',
      matrix: 'postAffine',
      param: 'c',
    },
    {
      kind: 'transformProperty',
      transformIdx: 0,
      transformId: 't0',
      property: 'colorX',
    },
    {
      kind: 'transformProperty',
      transformIdx: 0,
      transformId: 't0',
      property: 'colorY',
    },
    { kind: 'finalAffine', param: 'c' },
  ]
  const cases = targets.flatMap((target) =>
    [Number.NaN, Infinity, -Infinity].map(
      (value) => [flameTargetPath(target), value, target] as const,
    ),
  )

  it.each(cases)('%s keeps its authored value for %d', (_, value, target) => {
    const flame = authoredFlame()
    applyAudioTargetValues(flame, [{ target, value }])
    expect(flame).toEqual(authoredFlame())
  })
})

describe('values worked out on another value of the flame', () => {
  const exposure = { kind: 'renderSetting', param: 'exposure' } as const
  const zoom = { kind: 'renderSetting', param: 'zoom' } as const

  it('are carried to the one it has now, so an edit shows under a held overlay', () => {
    const flame = { renderSettings: { exposure: -1, camera: { zoom: 4 } } }
    applyAudioTargetValues(flame, [
      { target: exposure, value: 0.5, own: 0 },
      { target: zoom, value: 1.1, own: 1 },
    ])
    expect(flame.renderSettings.exposure).toBeCloseTo(-0.5, 12)
    expect(flame.renderSettings.camera.zoom).toBeCloseTo(4.4, 12)
  })

  it('are carried once when two rows name one setting', () => {
    const flame = { renderSettings: { exposure: -1 } }
    applyAudioTargetValues(flame, [
      { target: exposure, value: 0.2, own: 0 },
      { target: exposure, value: 0.5, own: 0 },
    ])
    expect(flame.renderSettings.exposure).toBeCloseTo(-0.5, 12)
  })
})

describe('a final transform row on a flame that has none', () => {
  const IDENTITY = {
    2: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
    3: {
      a: 1,
      b: 0,
      c: 0,
      d: 0,
      e: 0,
      f: 1,
      g: 0,
      h: 0,
      i: 0,
      j: 0,
      k: 1,
      l: 0,
    },
  }

  it.each([2, 3] as const)(
    'moves the identity a %dD flame renders with, and only its own term',
    (dimensions) => {
      const flame: Record<string, unknown> = { renderSettings: { dimensions } }
      applyAudioTargetValues(flame, [
        { target: { kind: 'finalAffine', param: 'c' }, value: 0.2 },
      ])
      expect(flame.finalTransform).toEqual({ ...IDENTITY[dimensions], c: 0.2 })
    },
  )

  it.each([2, 3] as const)(
    'eases in from the identity a %dD flame renders with',
    (dimensions) => {
      const flame = { renderSettings: { dimensions } }
      const read = (['a', 'b', 'c', 'd', 'e', 'f'] as const).map((param) =>
        readTargetValue(flame, { kind: 'finalAffine', param }),
      )
      const { a, b, c, d, e, f } = IDENTITY[dimensions]
      expect(read).toEqual([a, b, c, d, e, f])
    },
  )
})
