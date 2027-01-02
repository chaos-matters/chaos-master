// The adaptive filter of one canvas: how far each texel spreads, by how
// densely the points around it lie, then the blur that spreads it, from the
// accumulation buffer into the one the colour pass reads. The result depends
// on the points and on the filter's two settings and on nothing else, so a
// redraw that changes neither (exposure, colours, music on either) shows the
// one it has. On a slow GPU the blur is most of a redraw.
import { createAdaptiveBlurPipeline } from './adaptiveBlurPipeline'
import { createDensityEstimationPipeline } from './densityEstimationPipeline'
import type { TgpuRoot } from 'typegpu'
import type { FlameDescriptor } from './schema/flameSchema'

type DensityArgs = Parameters<typeof createDensityEstimationPipeline>
type BlurArgs = Parameters<typeof createAdaptiveBlurPipeline>

type FilterBuffers = {
  textureSize: DensityArgs[1]
  accumulationBuffer: DensityArgs[2] & BlurArgs[2]
  filterParamsBuffer: DensityArgs[3] & BlurArgs[3]
  postprocessBuffer: BlurArgs[4]
}

type FilterSettings = Pick<
  FlameDescriptor['renderSettings'],
  'densityEstimationQuality' | 'estimatorCurve'
>

/**
 * The estimator's K (0.5 = best, 20 = worst) for the quality slider's 0 to 1
 * (1 = best). A stored value over 1 is an older flame's K itself.
 */
export function densityQualityK(
  settings: Partial<Pick<FilterSettings, 'densityEstimationQuality'>>,
): number {
  const stored = settings.densityEstimationQuality ?? 5
  return stored > 1 ? stored : 0.5 + (1 - stored) * 19.5
}

const curveOf = (settings: FilterSettings) => settings.estimatorCurve ?? 0.5

export function createAdaptiveFilter(
  root: TgpuRoot,
  buffers: FilterBuffers,
  settings: FilterSettings,
) {
  const { textureSize, accumulationBuffer, filterParamsBuffer } = buffers
  let qualityK = densityQualityK(settings)
  let curve = curveOf(settings)
  const density = createDensityEstimationPipeline(
    root,
    textureSize,
    accumulationBuffer,
    filterParamsBuffer,
    qualityK,
    curve,
  )
  const blur = createAdaptiveBlurPipeline(
    root,
    textureSize,
    accumulationBuffer,
    filterParamsBuffer,
    buffers.postprocessBuffer,
  )
  /** The points the buffer holds filtered; undefined when it holds none. */
  let filtered: number | undefined
  return {
    /** Takes the filter's settings from a flame without rebuilding a pipeline. */
    update(next: FilterSettings) {
      const nextK = densityQualityK(next)
      const nextCurve = curveOf(next)
      if (nextK === qualityK && nextCurve === curve) return
      qualityK = nextK
      curve = nextCurve
      density.setQualityK(qualityK)
      density.setEstimatorCurve(curve)
      filtered = undefined
    },
    /** Filters a picture of this size from now on, at most the buffers', each texel spreading `reach` times as far. */
    setSize(size: readonly [number, number], reach: number) {
      density.setSize(size, reach)
      blur.setSize(size)
      filtered = undefined
    },
    /**
     * Filters the accumulation buffer, unless `points` were filtered already:
     * a number that is another one whenever the buffer's points are.
     */
    run(
      encoder: GPUCommandEncoder,
      points: number,
      timestampWrites?: GPUComputePassTimestampWrites,
    ) {
      if (points === filtered) return
      filtered = points
      const pass = encoder.beginComputePass(
        timestampWrites ? { timestampWrites } : {},
      )
      density.run(pass)
      blur.run(pass)
      pass.end()
    },
    destroy() {
      density.destroy()
      blur.destroy()
    },
  }
}
