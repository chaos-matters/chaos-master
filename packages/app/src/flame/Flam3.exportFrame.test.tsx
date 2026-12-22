/**
 * The workspace's canvas draws the frame a main-canvas export gives it as it
 * is. The keyframes are in that frame already, with the music of its time,
 * so a playhead held after a seek must not pose it again: that put the
 * keyframe's value back over the music on every setting that had both.
 *
 * Flam3 is the real one, on a stand-in GPU root that keeps every value
 * written to a buffer; the colour grading uniform carries 2 * exp(exposure).
 */
import { cleanup, render } from '@solidjs/testing-library'
import { vec4f } from 'typegpu/data'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimelineContextProvider } from '@/contexts/TimelineContext'
import { CameraContextProvider } from '@/lib/CameraContext'
import { CanvasContextProvider } from '@/lib/CanvasContext'
import { RootContextProvider } from '@/lib/RootContext'
import { createTimelineState } from '@/utils/timeline'
import { examples } from './examples'
import { Flam3 } from './Flam3'
import { setAnimationExportRunning } from './renderStats'
import type { JSX } from 'solid-js'
import type * as ColorGrading from './colorGrading'
import type * as RenderDrivers from './renderDrivers'
import type { FlameDescriptor } from './schema/flameSchema'

vi.mock('./renderDrivers', async (importOriginal) => ({
  ...(await importOriginal<typeof RenderDrivers>()),
  createInteractiveRenderDriver: () => ({ redraw: () => {} }),
  createExportRenderDriver: () => ({
    wake: () => {},
    getExportIterationCount: () => 1,
  }),
}))
vi.mock('./colorGrading', async (importOriginal) => ({
  ...(await importOriginal<typeof ColorGrading>()),
  createColorGradingPipeline: () => inert(),
}))
vi.mock('./densityEstimationPipeline', () => ({
  createDensityEstimationPipeline: () => inert(),
}))
vi.mock('./adaptiveBlurPipeline', () => ({
  createAdaptiveBlurPipeline: () => inert(),
}))

/** An object whose every method does nothing. */
function inert(): never {
  return new Proxy({}, { get: () => () => undefined }) as never
}

/** A GPU root whose buffers keep every value written to them. */
function recordingRoot() {
  const written: unknown[] = []
  const buffer = {
    $usage: () => buffer,
    write: (value: unknown) => {
      written.push(value)
    },
    destroy: () => {},
    buffer: {},
  }
  const createComputePipeline = () => {
    const pipeline = {
      $name: () => pipeline,
      with: () => pipeline,
      dispatchWorkgroups: () => {},
    }
    return pipeline
  }
  const root = {
    createBuffer: () => buffer,
    createBindGroup: () => ({}),
    createComputePipeline,
    with: () => ({ createComputePipeline }),
  }
  return { root, written }
}

const device = {
  queue: {
    onSubmittedWorkDone: () => Promise.resolve(),
    submit: () => {},
    writeBuffer: () => {},
  },
  createCommandEncoder: () => inert(),
}

const camera = { update: () => {}, bindGroup: {}, zoom: () => 1 }

function Providers(props: {
  root: object
  timeline: ReturnType<typeof createTimelineState>
  children: JSX.Element
}) {
  return (
    <RootContextProvider
      value={{
        adapter: {} as never,
        device: device as never,
        root: props.root as never,
        gpuReady: () => false,
      }}
    >
      <CanvasContextProvider
        value={{
          canvas: document.createElement('canvas'),
          pixelRatio: () => 1,
          canvasSize: () => ({ width: 8, height: 8 }),
          context: inert(),
          canvasFormat: 'bgra8unorm',
        }}
      >
        <CameraContextProvider value={camera as never}>
          <TimelineContextProvider value={props.timeline}>
            {props.children}
          </TimelineContextProvider>
        </CameraContextProvider>
      </CanvasContextProvider>
    </RootContextProvider>
  )
}

/** The exposure the colour grading uniform last carried. */
function gradedExposure(written: unknown[]): number | undefined {
  const graded = written.filter(
    (value): value is { exposure: number; paletteMode: number } =>
      typeof value === 'object' &&
      value !== null &&
      'exposure' in value &&
      'paletteMode' in value,
  )
  const last = graded.at(-1)
  return last === undefined ? undefined : Math.log(last.exposure / 2)
}

/** A timeline with a keyframe at 3 on exposure, its playhead held on it. */
function heldOnKeyframe() {
  const timeline = createTimelineState()
  timeline.addKeyframe('exposure', 10, 3)
  timeline.setAnimationEnabled(true)
  timeline.goToFrame(10)
  expect(timeline.isDrivingView()).toBe(true)
  return timeline
}

/** The workspace's canvas, drawing `flame`, as MainWorkspace mounts it. */
function canvas(
  flame: FlameDescriptor,
  timeline: ReturnType<typeof createTimelineState>,
) {
  const { root, written } = recordingRoot()
  render(() => (
    <Providers root={root} timeline={timeline}>
      <Flam3
        quality={1}
        pointCountPerBatch={64}
        renderInterval={1}
        adaptiveFilterEnabled={true}
        animationEnabled={true}
        isExportRenderer
        flameDescriptor={flame}
        edgeFadeColor={vec4f(0)}
      />
    </Providers>
  ))
  return written
}

/** The flame with its exposure at `exposure`. */
const at = (exposure: number): FlameDescriptor => {
  const flame = structuredClone(examples.example1)
  flame.renderSettings.exposure = exposure
  return flame
}

afterEach(() => {
  setAnimationExportRunning(false)
  cleanup()
})

describe('the workspace canvas at a playhead held after a seek', () => {
  it('poses the flame at the held frame while nothing exports', () => {
    const written = canvas(at(0.5), heldOnKeyframe())
    expect(gradedExposure(written)).toBeCloseTo(3, 6)
  })

  it('draws the frame a main-canvas export gives it, keyframe and music, as it is', () => {
    // The export's frame 10: the keyframe's 3, and the music's 0.5 on it.
    setAnimationExportRunning(true)
    const written = canvas(at(3.5), heldOnKeyframe())
    expect(gradedExposure(written)).toBeCloseTo(3.5, 6)
  })
})
