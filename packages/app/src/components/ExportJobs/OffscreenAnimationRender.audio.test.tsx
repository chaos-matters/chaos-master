// The start of a background video export with music, and what its end says of
// the sound. The track is analysed first, which takes seconds for a long one,
// while the renderer already shows the first frame. Mounted as the app mounts it, under the boundary the whole
// workspace shares; the renderer stands in as a probe that keeps its props.
import { cleanup, render } from '@solidjs/testing-library'
import { Suspense } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { examples } from '@/flame/examples'
import { relativeRow } from '@/utils/audioRelativeRows'
import { deepClone } from '@/utils/clone'
import { createExportAudioModulation } from '@/utils/exportAudioModulation'
import { defaultConfig } from '@/utils/timeline'
import { OffscreenAnimationRender } from './OffscreenAnimationRender'
import type { JSXElement } from 'solid-js'
import type { Mock } from 'vitest'
import type { ExportImageType } from '@/flame/exportImageType'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { AnimationJob } from '@/utils/exportJobs'

interface Flam3Props {
  flameDescriptor: FlameDescriptor
  exportFrameKey?: number
  onExportImage: ExportImageType
}

const seen = vi.hoisted<{ flam3?: Flam3Props }>(() => ({}))
const analysis = vi.hoisted(() => ({
  finish: () => {},
  fail: (_reason: Error) => {},
  // Full scale throughout; at 48 kHz its frames are the export's 1/30 s.
  analyzer: {
    sampleRate: 48_000,
    totalFrames: 90,
    getFrameData: () => ({
      bands: [1, 1, 1, 1, 1, 1, 1, 1],
      rms: 1,
      centroid: 0,
      flatness: 0,
      onsetStrength: 0,
      isBeat: false,
    }),
  },
}))
const encoder = vi.hoisted<{
  usedFallback: boolean
  sound: string | undefined
  encodeFrame: Mock
  finalize: Mock
  cancel: Mock
}>(() => ({
  usedFallback: false,
  sound: 'opus',
  encodeFrame: vi.fn(() => Promise.resolve()),
  finalize: vi.fn(),
  cancel: vi.fn(),
}))
const setJobError = vi.hoisted(() => vi.fn())
const setJobResult = vi.hoisted(() => vi.fn())

const passThrough = (props: { children: JSXElement }) => props.children
vi.mock('@/lib/Root', () => ({
  Root: (props: { children: JSXElement }) => passThrough(props),
}))
vi.mock('@/lib/AutoCanvas', () => ({
  AutoCanvas: (props: { children: JSXElement }) => passThrough(props),
}))
vi.mock('@/lib/WheelZoomCamera2D', () => ({
  WheelZoomCamera2D: (props: { children: JSXElement }) => passThrough(props),
}))
vi.mock('@/flame/Flam3', () => ({
  Flam3: (props: Flam3Props) => {
    seen.flam3 = props
    return null
  },
}))
vi.mock('@/utils/audioAnalysis', async (original) => ({
  ...(await original<object>()),
  createAudioAnalyzer: () =>
    new Promise((resolve, reject) => {
      analysis.finish = () => {
        resolve(analysis.analyzer)
      }
      analysis.fail = reject
    }),
}))
vi.mock('@/utils/audioExport', () => ({
  createAudioVideoEncoder: () => Promise.resolve(encoder),
}))
vi.mock('@/utils/canvasSnapshot', () => ({
  snapshotCanvas: () => Promise.resolve({ close: () => {} }),
}))
vi.mock('@/utils/exportJobs', async (original) => ({
  ...(await original<object>()),
  jobExists: () => true,
  setJobError,
  setJobResult,
}))

const FPS = 30
const rows = [
  relativeRow({
    audioFeature: 'rms',
    target: { kind: 'renderSetting', param: 'exposure' },
    sensitivity: 1,
    range: [1, 2],
  }),
]

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

async function startExport(motionBlurSamples = 1) {
  const job: AnimationJob = {
    id: 'job',
    type: 'animation',
    status: 'rendering',
    startedAt: 0,
    forceExport: false,
    progress: {
      frame: 0,
      totalFrames: 4,
      phase: 'rendering',
      currentPoints: 0,
      targetPoints: 0,
    },
    name: 'flame',
    flame: deepClone(examples.example1),
    quality: 0.5,
    dimensions: { width: 64, height: 64 },
    fps: FPS,
    frameStart: 0,
    frameEnd: 3,
    playCount: 1,
    codec: 'avc',
    embedMetadata: false,
    palette: undefined,
    blendFlame: undefined,
    blendWeight: 0,
    tracks: [],
    config: defaultConfig(),
    session: undefined,
    audioBuffer: {} as AudioBuffer,
    audioMapping: rows,
    motionBlurSamples,
  }
  const view = render(() => (
    <Suspense fallback={<p>Loading</p>}>
      <p>Workspace</p>
      <OffscreenAnimationRender job={job} />
    </Suspense>
  ))
  await settle()
  return view
}

const exposure = () => seen.flam3?.flameDescriptor.renderSettings.exposure

/** Exposure of the first frame with its own step of the music. */
function firstExposure() {
  const flame = deepClone(examples.example1)
  createExportAudioModulation(analysis.analyzer, rows, FPS, 'standard').applyTo(
    flame,
    0,
  )
  return flame.renderSettings.exposure
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  delete seen.flam3
})

describe('the end of a background video export with music', () => {
  /** Runs the four frames of the job and returns what it reported. */
  async function finished(sound: string | undefined, soundLost: boolean) {
    encoder.sound = sound
    encoder.finalize.mockResolvedValue({
      blob: new Blob(['mp4']),
      mimeType: 'video/mp4',
      usedFallback: false,
      soundLost,
    })
    await startExport()
    analysis.finish()
    await settle()
    const canvas = { toBlob: () => {} } as unknown as HTMLCanvasElement
    for (let i = 0; i < 4; i++) {
      seen.flam3?.onExportImage(canvas, { finalImageReady: true })
      await settle()
    }
    expect(setJobError).not.toHaveBeenCalled()
    expect(setJobResult).toHaveBeenCalledOnce()
    return setJobResult.mock.calls[0]?.[1] as { soundless: boolean }
  }

  it('has its sound', async () => {
    expect((await finished('opus', false)).soundless).toBe(false)
  })

  it('says so when the browser could not take the track', async () => {
    expect((await finished(undefined, false)).soundless).toBe(true)
  })

  it('says so when the track failed to encode in the end', async () => {
    expect((await finished('opus', true)).soundless).toBe(true)
  })
})

describe('a background video export with music', () => {
  it('leaves the workspace on the page while the track is analysed', async () => {
    const view = await startExport()
    expect(view.queryByText('Workspace')).not.toBeNull()
    expect(view.queryByText('Loading')).toBeNull()
  })

  it('draws the first frame again once it knows the music', async () => {
    await startExport()
    const authored = examples.example1.renderSettings.exposure
    expect(exposure()).toBe(authored)
    // A finished picture is not taken yet: it has no music in it.
    seen.flam3?.onExportImage({} as HTMLCanvasElement, {
      finalImageReady: true,
    })
    await settle()
    expect(encoder.encodeFrame).not.toHaveBeenCalled()

    analysis.finish()
    await settle()
    expect(firstExposure()).toBeGreaterThan(authored)
    expect(exposure()).toBe(firstExposure())
  })

  it('starts that frame on an empty buffer where motion blur holds one', async () => {
    await startExport(4)
    const key = seen.flam3?.exportFrameKey
    expect(key).toBeTypeOf('number')
    analysis.finish()
    await settle()
    expect(seen.flam3?.exportFrameKey).not.toBe(key)
  })

  it('puts a failed analysis on the job', async () => {
    const view = await startExport()
    analysis.fail(new Error('Not enough memory for this track'))
    await settle()
    expect(setJobError).toHaveBeenCalledWith(
      'job',
      'Not enough memory for this track',
    )
    expect(view.queryByText('Workspace')).not.toBeNull()
  })
})
