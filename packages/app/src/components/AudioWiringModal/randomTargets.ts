// The transform targets the wiring editor's Randomize may draw for one
// transform: the scale pair, its probability and one of its variation weights.
import type { AudioFeature, FlameTarget, TransformInfo, } from '@/utils/audioAnalysis'

/** Sensible target pools per audio feature for smart randomization. */
export const RANDOMIZE_TARGET_POOLS: Record<AudioFeature, FlameTarget[]> = {
  subBass: [
    { kind: 'renderSetting', param: 'gamma' },
    { kind: 'renderSetting', param: 'vibrancy' },
    { kind: 'renderSetting', param: 'exposure' },
    { kind: 'renderSetting', param: 'contrast' },
  ],
  bass: [
    { kind: 'renderSetting', param: 'vibrancy' },
    { kind: 'renderSetting', param: 'exposure' },
    { kind: 'renderSetting', param: 'gamma' },
    { kind: 'renderSetting', param: 'contrast' },
  ],
  lowMid: [
    { kind: 'renderSetting', param: 'exposure' },
    { kind: 'renderSetting', param: 'contrast' },
    { kind: 'renderSetting', param: 'vibrancy' },
  ],
  mid: [
    { kind: 'renderSetting', param: 'contrast' },
    { kind: 'renderSetting', param: 'palettePhase' },
    { kind: 'renderSetting', param: 'exposure' },
    { kind: 'renderSetting', param: 'vibrancy' },
  ],
  hiMid: [
    { kind: 'renderSetting', param: 'palettePhase' },
    { kind: 'renderSetting', param: 'paletteSpeed' },
    { kind: 'renderSetting', param: 'highlightPower' },
  ],
  presence: [
    { kind: 'renderSetting', param: 'highlightPower' },
    { kind: 'renderSetting', param: 'lightPower' },
    { kind: 'renderSetting', param: 'palettePhase' },
  ],
  brilliance: [
    { kind: 'renderSetting', param: 'lightPower' },
    { kind: 'renderSetting', param: 'depthColorPower' },
    { kind: 'renderSetting', param: 'gamma' },
  ],
  fullSpectrum: [
    { kind: 'renderSetting', param: 'depthColorPower' },
    { kind: 'renderSetting', param: 'vibrancy' },
    { kind: 'renderSetting', param: 'exposure' },
  ],
  rms: [
    { kind: 'renderSetting', param: 'vibrancy' },
    { kind: 'renderSetting', param: 'zoom' },
    { kind: 'renderSetting', param: 'exposure' },
  ],
  centroid: [
    { kind: 'renderSetting', param: 'palettePhase' },
    { kind: 'renderSetting', param: 'paletteSpeed' },
  ],
  flatness: [
    { kind: 'renderSetting', param: 'contrast' },
    { kind: 'renderSetting', param: 'gamma' },
    { kind: 'renderSetting', param: 'exposure' },
  ],
  beat: [
    { kind: 'renderSetting', param: 'zoom' },
    { kind: 'renderSetting', param: 'skipIters' },
    { kind: 'renderSetting', param: 'highlightPower' },
    { kind: 'renderSetting', param: 'contrast' },
  ],
  onset: [
    { kind: 'renderSetting', param: 'contrast' },
    { kind: 'renderSetting', param: 'zoom' },
    { kind: 'renderSetting', param: 'gamma' },
  ],
}

/**
 * `pick(count)` is the caller's random source: an index below `count`.
 *
 * `a` and `e` are the diagonal of x' = a x + b y + c, y' = d x + e y + f, so
 * together they scale the branch; `d` would shear it.
 */
export function transformTargetPool(
  transform: TransformInfo,
  pick: (count: number) => number,
): FlameTarget[] {
  const on = { transformIdx: transform.index, transformId: transform.id }
  const pool: FlameTarget[] = [
    { kind: 'transformAffine', ...on, matrix: 'preAffine', param: 'a' },
    { kind: 'transformAffine', ...on, matrix: 'preAffine', param: 'e' },
    { kind: 'transformProperty', ...on, property: 'probability' },
  ]
  const variation = transform.variations[pick(transform.variations.length)]
  if (variation) {
    pool.push({
      kind: 'variationWeight',
      ...on,
      variationType: variation.type,
      variationId: variation.id,
    })
  }
  return pool
}
