/**
 * A canvas that is too slow for the music, from the flame that the music moves
 * to what each part of the renderer draws at: small while new frames of music
 * move the shape, and full for everything else, an edit, a capture and a
 * pipeline built anew.
 *
 * Flam3 is the real one, ticked by hand on a stand-in GPU and clock.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { vec4f } from 'typegpu/data'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimelineContextProvider } from '@/contexts/TimelineContext'
import { Camera3DContextProvider } from '@/lib/Camera3DContext'
import { CameraContextProvider } from '@/lib/CameraContext'
import { CanvasContextProvider } from '@/lib/CanvasContext'
import { RootContextProvider } from '@/lib/RootContext'
import { createTimelineState } from '@/utils/timeline'
import { examples } from './examples'
import { Flam3 } from './Flam3'
import type * as ColorGrading from './colorGrading'
import type { ExportImageType } from './exportImageType'
import type { MusicFrame } from './musicFrame'
import type * as RenderDrivers from './renderDrivers'
import type { InteractiveRenderDriverOptions } from './renderDrivers/renderDriverTypes'
import type { FlameDescriptor } from './schema/flameSchema'

type Size = readonly [number, number]

const seen = vi.hoisted<{
  passes: string[]
  /** The width each part draws at. */
  widths: Record<string, number>
  spread: number
  /** What the slopes of the 3D light are weighed by. */
  slope: number
  /** One over the points a pixel has on average: what its light is divided by. */
  light: number
  driver: InteractiveRenderDriverOptions | undefined
}>(() => ({
  passes: [],
  widths: {},
  spread: 0,
  slope: 0,
  light: 0,
  driver: undefined,
}))

/** Keeps the width `part` is built for, and each it is told later. */
const sized = vi.hoisted(() => (part: string, built: Size) => {
  seen.widths[part] = built[0]
  return (size: Size) => {
    seen.widths[part] = size[0]
  }
})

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
  createColorGradingPipeline: (_root: unknown, _u: unknown, size: Size) => ({
    setSize: sized('colours', size),
    draw: (_encoder: unknown, view: unknown) =>
      seen.passes.push(view === 'small' ? 'grade small' : 'grade'),
  }),
}))
vi.mock('./ifsPipeline', () => ({
  createIFSPipeline: (...args: unknown[]) => ({
    setOutputSize: sized('points', args[7] as Size),
    update: () => {},
    setResetPoints: () => {},
    setStochasticFilterRadius: (radius: number) => {
      seen.spread = radius
    },
    run: () => seen.passes.push('points'),
  }),
}))
vi.mock('./smallPicture', () => ({
  createSmallPicture: () => ({
    view: 'small',
    show: () => seen.passes.push('show small'),
    destroy: () => {},
  }),
}))
vi.mock('@/utils/createTimestampQuery', () => ({
  createTimestampQuery: () => ({
    timestampWrites: () => ({}),
    write: () => {},
    read: () => {},
    average: () => ({ ifsMs: 100, adaptiveFilterMs: 9, colorGradingMs: 1 }),
  }),
}))
vi.mock('./densityEstimationPipeline', () => ({
  createDensityEstimationPipeline: (_root: unknown, size: Size) => ({
    setSize: sized('filter', size),
    run: () => {},
    setQualityK: () => {},
    setEstimatorCurve: () => {},
    destroy: () => {},
  }),
}))
vi.mock('./adaptiveBlurPipeline', () => ({
  createAdaptiveBlurPipeline: (_root: unknown, size: Size) => ({
    setSize: sized('blur', size),
    run: () => {},
    destroy: () => {},
  }),
}))

const widths = (points: number, picture = points) => ({
  points,
  filter: picture,
  blur: picture,
  colours: picture,
})

/** A full picture takes this GPU 120 ms: too slow for any music. */
let now = 0
const device = {
  queue: {
    onSubmittedWorkDone: () =>
      Promise.resolve().then(() => {
        now += seen.widths.points === 8 ? 120 : 30
      }),
    submit: () => {},
    writeBuffer: () => {},
  },
  createCommandEncoder: () => ({
    beginComputePass: () => ({ end: () => {} }),
    clearBuffer: () => {},
    finish: () => ({}),
  }),
}
const buffer = {
  $usage: () => buffer,
  write: (
    values:
      | {
          lightDirection?: { w: number }
          averagePointCountPerBucketInv: number
        }
      | undefined,
  ) => {
    if (!values?.lightDirection) return
    seen.slope = values.lightDirection.w
    seen.light = values.averagePointCountPerBucketInv
  },
  destroy: () => {},
  buffer: {},
}
const root = { createBuffer: () => buffer, createBindGroup: () => ({}) }
const context = { getCurrentTexture: () => ({ createView: () => 'canvas' }) }
const [view, setView] = createSignal(1)
const camera = { update: () => void view(), bindGroup: {}, zoom: () => 1 }
const pan = () => setView((now) => now + 0.01)
const first = Object.keys(examples.example1.transforms)[0]!

function canvas({ stochastic = false, orbits = false } = {}) {
  const [flame, set] = createStore<FlameDescriptor>(
    structuredClone(examples.example1),
  )
  const [capture, setCapture] = createSignal<ExportImageType>()
  const [parked, setParked] = createSignal(false)
  const [blendWeight, setBlendWeight] = createSignal(0)
  let frame: MusicFrame | undefined
  const timeline = createRoot(() => createTimelineState())
  render(() => (
    <RootContextProvider
      value={{
        adapter: {} as never,
        device: device as never,
        root: root as never,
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
          <Camera3DContextProvider
            value={(orbits ? camera : undefined) as never}
          >
            <TimelineContextProvider value={timeline}>
              <Flam3
                quality={0.9999}
                pointCountPerBatch={4 * 4096}
                renderInterval={parked() ? Infinity : 1}
                adaptiveFilterEnabled={!stochastic}
                stochasticFilterEnabled={stochastic}
                animationEnabled={true}
                isExportRenderer
                musicFrame={() => frame}
                onExportImage={capture()}
                flameDescriptor={flame}
                blendWeight={blendWeight()}
                edgeFadeColor={vec4f(0)}
              />
            </TimelineContextProvider>
          </Camera3DContextProvider>
        </CameraContextProvider>
      </CanvasContextProvider>
    </RootContextProvider>
  ))
  let weight = 0.1
  let zoom = 1
  const edit = () => {
    set('transforms', first as never, 'probability', (weight += 0.001))
  }
  return {
    set,
    setCapture,
    setParked,
    edit,
    blend: () => setBlendWeight((now) => now + 0.01),
    /** `frames` new frames of music, each moving the shape, the zoom or the light. */
    music: async (
      frames: number,
      moves: 'shape' | 'zoom' | 'light' = 'shape',
    ) => {
      for (let i = 0; i < frames; i++) {
        if (moves === 'zoom') zoom += 0.01
        frame = [
          {
            target: { kind: 'renderSetting', param: 'exposure' },
            value: weight,
          },
          { target: { kind: 'renderSetting', param: 'zoom' }, value: zoom },
        ]
        if (moves === 'shape') edit()
        else if (moves === 'zoom') pan()
        else set('renderSettings', 'exposure', (weight += 0.001))
        await tick()
      }
    },
  }
}

/** One tick of the canvas, and the GPU done with it: the passes it recorded. */
async function tick(): Promise<string[]> {
  seen.passes.length = 0
  seen.driver!.renderTick(0)
  const passes = [...seen.passes]
  await new Promise((done) => setTimeout(done, 0))
  return passes
}

async function ticks(count: number) {
  const all: string[][] = []
  for (let i = 0; i < count; i++) all.push(await tick())
  return all
}

describe('a canvas too slow for the music', () => {
  beforeEach(() => {
    now = 1000
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('draws every part small while the music moves the shape, and full again after it', async () => {
    const { music } = canvas()
    expect(await tick()).toEqual(['points', 'grade'])
    await music(12)
    expect(seen.widths).toEqual(widths(4))
    now += 500
    const after = await ticks(12)
    // Unseen at first, then under the small picture that fades off it.
    expect(after[0]).toEqual(['points'])
    expect(after).toContainEqual(['grade', 'show small'])
    expect(after.at(-1)).toEqual(['points', 'grade'])
    expect(seen.widths).toEqual(widths(8))
  })

  it('draws every part full once its pipeline is built anew, the music off', async () => {
    const { music, set } = canvas()
    await music(12)
    expect(seen.widths).toEqual(widths(4))
    const variation = Object.keys(
      examples.example1.transforms[first as never]!['variations'],
    )[0]!
    set(
      'transforms',
      first as never,
      'variations',
      variation as never,
      'type' as never,
      'sinusoidal' as never,
    )
    await ticks(3)
    expect(seen.widths).toEqual(widths(8))
  })

  it.each([
    ['small', 0],
    ['drawn unseen', 1],
  ])('hands a capture the full picture while it is %s', async (_, unseen) => {
    const { music, setCapture } = canvas()
    await music(12)
    now += 500 * unseen
    await ticks(unseen)
    let handed: string[] | undefined
    setCapture(() => () => {
      handed ??= [...seen.passes]
    })
    await tick()
    expect(handed).toEqual(['points', 'grade'])
  })

  it('draws every part small while the music moves the zoom alone', async () => {
    const { music } = canvas()
    await music(12, 'zoom')
    expect(seen.widths).toEqual(widths(4))
  })

  it('stays full for an orbit, which the zoom of the music does not reach', async () => {
    const { music } = canvas({ orbits: true })
    await music(12, 'zoom')
    expect(seen.widths).toEqual(widths(8))
  })

  it.each(['an edit', 'a pan', 'a blend'])(
    'stays full for %s while the music only moves the light',
    async (by) => {
      const { music, edit, blend } = canvas()
      for (let i = 0; i < 12; i++) {
        await music(1, 'light')
        if (by === 'an edit') edit()
        else if (by === 'a pan') pan()
        else blend()
        await tick()
        expect(seen.widths).toEqual(widths(8))
      }
    },
  )

  it('shows a flame it could not draw yet at once, as after a page over the canvas', async () => {
    const { music, edit } = canvas()
    await music(12)
    now += 5000
    edit()
    expect(await tick()).toEqual(['points', 'grade'])
  })

  it('keeps the light of the full picture', async () => {
    const { music } = canvas()
    await music(1)
    const full = seen.light
    expect(full).toBeGreaterThan(0)
    await music(12)
    expect(seen.widths).toEqual(widths(4))
    expect(seen.light / full).toBeCloseTo(1)
  })

  it('shows a change of the colours after one batch of the full picture', async () => {
    const { music, set } = canvas()
    await music(12)
    now += 500
    expect(await tick()).toEqual(['points'])
    set('renderSettings', 'exposure', 0.7)
    await tick()
    expect(await tick()).toEqual(['grade', 'show small'])
  })

  it('draws each change behind a dialog once, and in full', async () => {
    const { music, set, setParked } = canvas()
    await music(12)
    setParked(true)
    now += 500
    for (const exposure of [0.7, 0.8]) {
      set('renderSettings', 'exposure', exposure)
      expect((await tick()).at(-1)).toBe('grade')
    }
  })

  it('weighs the slopes of the 3D light by the size it draws at', async () => {
    const { music } = canvas()
    await tick()
    expect(seen.slope).toBe(1)
    await music(12)
    expect(seen.slope).toBe(0.5)
    now += 500
    await ticks(12)
    expect(seen.slope).toBe(1)
  })

  it('spreads the points of the stochastic filter half as far', async () => {
    const { music } = canvas({ stochastic: true })
    await tick()
    const full = seen.spread
    expect(full).toBeGreaterThan(0)
    await music(12)
    expect(seen.spread).toBeCloseTo(full / 2)
    now += 500
    await tick()
    expect(seen.spread).toBeCloseTo(full)
  })
})
