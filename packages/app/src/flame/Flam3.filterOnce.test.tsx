/**
 * A finished picture that is only graded anew, as exposure, colours and music
 * on either ask for, keeps the filtered points it has: filtering them again
 * gave the same picture and was most of a redraw on a tablet. New points, or
 * a changed setting of the filter, are filtered before they show.
 *
 * Flam3 is the real one, ticked by hand on a stand-in GPU.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { vec4f } from 'typegpu/data'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimelineContextProvider } from '@/contexts/TimelineContext'
import { CameraContextProvider } from '@/lib/CameraContext'
import { CanvasContextProvider } from '@/lib/CanvasContext'
import { RootContextProvider } from '@/lib/RootContext'
import { createTimelineState } from '@/utils/timeline'
import { examples } from './examples'
import { Flam3 } from './Flam3'
import type * as ColorGrading from './colorGrading'
import type * as RenderDrivers from './renderDrivers'
import type { InteractiveRenderDriverOptions } from './renderDrivers/renderDriverTypes'
import type { FlameDescriptor } from './schema/flameSchema'

const seen = vi.hoisted<{
  passes: string[]
  batches: number[]
  driver: InteractiveRenderDriverOptions | undefined
}>(() => ({ passes: [], batches: [], driver: undefined }))

vi.mock('./renderDrivers', async (importOriginal) => ({
  ...(await importOriginal<typeof RenderDrivers>()),
  createInteractiveRenderDriver: (options: InteractiveRenderDriverOptions) => {
    seen.driver = options
    return { redraw: () => {} }
  },
  createExportRenderDriver: () => ({
    wake: () => {},
    getExportIterationCount: () => 1,
  }),
}))
vi.mock('./colorGrading', async (importOriginal) => ({
  ...(await importOriginal<typeof ColorGrading>()),
  createColorGradingPipeline: () => ({
    setSize: () => {},
    draw: () => seen.passes.push('grade'),
  }),
}))
vi.mock('./ifsPipeline', () => ({
  createIFSPipeline: () => ({
    update: () => {},
    setResetPoints: () => {},
    setStochasticFilterRadius: () => {},
    run: () => seen.passes.push('points'),
  }),
}))
vi.mock('@/utils/createTimestampQuery', () => ({
  createTimestampQuery: () => ({
    timestampWrites: () => ({}),
    write: (_: GPUCommandEncoder, batches: number) => {
      seen.batches.push(batches)
    },
    read: () => {},
    average: () => ({ ifsMs: 1, adaptiveFilterMs: 1, colorGradingMs: 1 }),
  }),
}))
vi.mock('./densityEstimationPipeline', () => ({
  createDensityEstimationPipeline: () => ({
    run: () => {},
    setQualityK: () => {},
    setEstimatorCurve: () => {},
    setSize: () => {},
    destroy: () => {},
  }),
}))
vi.mock('./adaptiveBlurPipeline', () => ({
  createAdaptiveBlurPipeline: () => ({
    run: () => seen.passes.push('blur'),
    setSize: () => {},
    destroy: () => {},
  }),
}))

/** A GPU root that takes everything and does nothing. */
function idleRoot() {
  const buffer = {
    $usage: () => buffer,
    write: () => {},
    destroy: () => {},
    buffer: {},
  }
  return { createBuffer: () => buffer, createBindGroup: () => ({}) }
}

const device = {
  queue: {
    onSubmittedWorkDone: () => Promise.resolve(),
    submit: () => {},
    writeBuffer: () => {},
  },
  createCommandEncoder: () => ({
    beginComputePass: () => ({ end: () => {} }),
    clearBuffer: () => {},
    finish: () => ({}),
  }),
}
const context = { getCurrentTexture: () => ({ createView: () => ({}) }) }
const camera = { update: () => {}, bindGroup: {}, zoom: () => 1 }

/** The workspace's canvas on a flame of its own, which `set` changes. */
function canvas() {
  const [flame, set] = createStore<FlameDescriptor>(
    structuredClone(examples.example1),
  )
  const timeline = createRoot(() => createTimelineState())
  render(() => (
    <RootContextProvider
      value={{
        adapter: {} as never,
        device: device as never,
        root: idleRoot() as never,
        gpuReady: () => true,
      }}
    >
      <CanvasContextProvider
        value={{
          canvas: document.createElement('canvas'),
          pixelRatio: () => 1,
          canvasSize: () => ({ width: 8, height: 8 }),
          context: context as never,
          canvasFormat: 'bgra8unorm',
        }}
      >
        <CameraContextProvider value={camera as never}>
          <TimelineContextProvider value={timeline}>
            <Flam3
              quality={0.9}
              pointCountPerBatch={1}
              renderInterval={1}
              adaptiveFilterEnabled={true}
              animationEnabled={true}
              isExportRenderer
              flameDescriptor={flame}
              edgeFadeColor={vec4f(0)}
            />
          </TimelineContextProvider>
        </CameraContextProvider>
      </CanvasContextProvider>
    </RootContextProvider>
  ))
  return { set }
}

/** One tick of the canvas: the passes it recorded. */
function tick(): string[] {
  seen.passes.length = 0
  seen.driver!.renderTick(0)
  return [...seen.passes]
}

/** Ticks until the picture has all its points. */
function finish() {
  for (let i = 0; i < 100 && tick().length > 0; i++);
  expect(tick()).toEqual([])
}

describe('a picture that has all its points', () => {
  beforeEach(() => {
    seen.driver = undefined
  })
  afterEach(cleanup)

  it('filters each batch of points it shows', () => {
    canvas()
    const passes = tick()
    expect(passes.at(0)).toBe('points')
    expect(passes.slice(-2)).toEqual(['blur', 'grade'])
    expect(tick().slice(-2)).toEqual(['blur', 'grade'])
  })

  it.each<[string, Partial<FlameDescriptor['renderSettings']>]>([
    ['exposure', { exposure: 1.7 }],
    ['vibrancy', { vibrancy: 0.9 }],
    ['the palette', { palettePhase: 0.31 }],
    ['contrast', { contrast: 1.3 }],
    ['the background', { backgroundColor: [0.2, 0.3, 0.4] }],
  ])('is graded anew for %s without being filtered again', (_, settings) => {
    const { set } = canvas()
    finish()
    set('renderSettings', settings)
    expect(tick()).toEqual(['grade'])
    expect(tick()).toEqual([])
  })

  it('tells the estimate of a batch that a redraw drew none', () => {
    const { set } = canvas()
    seen.batches.length = 0
    tick()
    expect(seen.batches[0]).toBeGreaterThan(0)
    finish()
    seen.batches.length = 0
    set('renderSettings', { exposure: 1.7 })
    tick()
    expect(seen.batches).toEqual([0])
  })

  it('is filtered again for a setting of the filter', () => {
    const { set } = canvas()
    finish()
    set('renderSettings', { estimatorCurve: 0.7 })
    expect(tick()).toEqual(['blur', 'grade'])
  })

  it('is filtered from its first new points on after an edit', () => {
    const { set } = canvas()
    finish()
    const id = Object.keys(examples.example1.transforms)[0]!
    set('transforms', id as never, 'probability', 0.123)
    expect(tick().slice(-2)).toEqual(['blur', 'grade'])
    expect(tick().at(0)).toBe('points')
  })
})
