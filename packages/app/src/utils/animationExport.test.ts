import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFlameXml } from '@/flame/flameXml'
import { animationExportRunning, exportFrame, setAccumulatedPointCountGlobal, setAnimationExportProgress, setAnimationExportRunning, setCameraDuringExportEnabled, setQualityPointCountLimit, } from '@/flame/renderStats'
import { createAnimationExport, holdPlayheadOnExportFrame, } from './animationExport'
import { createAudioAnalyzer } from './audioAnalysis'
import { audioBuffer, noise, TEST_SAMPLE_RATE } from './audioAnalysis.testUtils'
import { relativeRow } from './audioRelativeRows'
import { deepClone } from './clone'
import { createExportAudioModulation } from './exportAudioModulation'
import { createMetadataPayload } from './flameInMp4'
import { createTimelineState } from './timeline'
import type { AnimationExportConfig } from './animationExport'
import type { AudioMappingEntry } from './audioMapping'
import type { FlameDescriptor } from './timeline'

const encoder = {
  codec: 'avc1.640028',
  usedFallback: false,
  encodeFrame: vi.fn(() => Promise.resolve()),
  finalize: vi.fn(() =>
    Promise.resolve({
      blob: new Blob(),
      mimeType: 'video/mp4',
      usedFallback: false,
      soundLost: false,
    }),
  ),
  cancel: vi.fn(),
}
vi.mock('./videoEncoder', () => ({
  createVideoEncoder: () => Promise.resolve(encoder),
}))
const snapshot = vi.hoisted(() => ({
  canvasSnapshot: vi.fn(() => Promise.resolve({ close: () => undefined })),
}))
vi.mock('./canvasSnapshot', () => ({
  snapshotCanvas: snapshot.canvasSnapshot,
}))
vi.mock('./audioExport', () => ({
  createAudioVideoEncoder: () => Promise.resolve(encoder),
}))
vi.mock('./flameInMp4', () => ({
  createMetadataPayload: vi.fn(() => Promise.resolve('')),
  injectMetadataIntoMp4: (buffer: ArrayBuffer) => new Uint8Array(buffer),
}))

const flame: FlameDescriptor =
  parseFlameXml(`<?xml version="1.0" encoding="UTF-8"?>
<flame name="Exported" version="Apophysis 7X" size="800 600"
       center="0 0" scale="200" oversample="1" filter="0.5"
       quality="100" background="0 0 0" brightness="4" gamma="2.2">
  <xform weight="1" color="0" linear="1" coefs="1 0 0 1 0 0"/>
</flame>`)

const config: AnimationExportConfig = {
  quality: 4,
  width: 640,
  height: 360,
  fps: 30,
  frameStart: 10,
  frameEnd: 20,
  playCount: 1,
  codec: 'avc',
  embedMetadata: false,
  session: undefined,
  motionBlurSamples: 4,
  shutterAngle: 180,
}

type ExportInfo = { finalImageReady: boolean }
type ExportImage = (canvas: HTMLCanvasElement, info?: ExportInfo) => void

/** The canvas the renderer hands the export each tick. */
const renderedCanvas = {} as HTMLCanvasElement

/**
 * An export over a real timeline, with the renderer's callback in hand. As in
 * the app there is one document: the export reads it, and the writer it is
 * given writes into it. The frames it renders go to `exportFrame` alone.
 */
const startExport = (
  timeline: ReturnType<typeof createTimelineState>,
  overrides: Partial<AnimationExportConfig> = {},
) => {
  let exportImage: ExportImage | undefined
  const document = structuredClone(flame)
  const running = createAnimationExport(
    { ...config, ...overrides },
    { width: 640, height: 360 } as HTMLCanvasElement,
    timeline,
    document,
    (setter) => {
      setter(document)
    },
    (callback) => {
      // Called the way a Solid setter is: with a function that returns the
      // callback, or with nothing to clear it.
      exportImage = callback
        ? (callback as unknown as () => ExportImage)()
        : undefined
    },
  )
  return {
    ...running,
    document,
    renderTick: (info?: ExportInfo) => exportImage?.(renderedCanvas, info),
  }
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  setCameraDuringExportEnabled(false)
  setAccumulatedPointCountGlobal(0)
  setQualityPointCountLimit(() => () => 0)
  vi.clearAllMocks()
})

describe('cancelling an animation export', () => {
  it('puts the playhead back on the frame the user was on', async () => {
    // Motion blur poses sub-frames, so the export leaves the playhead at
    // frame + offset. Left there, the next auto-keyframe landed on a
    // fractional frame, and a file saved afterwards loaded with no tracks.
    const timeline = createTimelineState()
    timeline.setCurrentFrame(7)
    const running = startExport(timeline)
    await settle()
    expect(timeline.currentFrame()).toBe(10)

    // The first sub-frame has its share of points, so the next one is posed.
    setQualityPointCountLimit(() => () => 1000)
    setAccumulatedPointCountGlobal(1000)
    running.renderTick()
    expect(timeline.currentFrame()).toBe(10.125)

    running.cancel()

    // At once: the renderer may never call back again to let the loop see it.
    expect(timeline.currentFrame()).toBe(7)
    // And when it does, the cleanup it runs keeps it there.
    running.renderTick()
    await expect(running.promise).resolves.toBeInstanceOf(Blob)
    expect(timeline.currentFrame()).toBe(7)
    expect(encoder.cancel).toHaveBeenCalledOnce()
  })
})

describe('an animation export that fails', () => {
  it.each([
    { step: 'captured', broken: snapshot.canvasSnapshot },
    { step: 'encoded', broken: encoder.encodeFrame },
  ])('puts everything back when a frame cannot be $step', async (row) => {
    // The app only says that the export failed. What it left behind stayed:
    // the frame in the open flame, the shortcuts off, the music undrawn.
    const timeline = createTimelineState()
    timeline.addKeyframe('exposure', 10, 3)
    timeline.setCurrentFrame(7)
    const running = startExport(timeline, { motionBlurSamples: 1 })
    await settle()
    expect(animationExportRunning()).toBe(true)
    expect(exportFrame()?.renderSettings.exposure).toBe(3)

    row.broken.mockRejectedValueOnce(new Error('Device lost'))
    setQualityPointCountLimit(() => () => 1000)
    setAccumulatedPointCountGlobal(1000)
    running.renderTick({ finalImageReady: true })

    await expect(running.promise).rejects.toThrow('Device lost')
    expect(animationExportRunning()).toBe(false)
    expect(exportFrame()).toBeUndefined()
    expect(running.document).toEqual(structuredClone(flame))
    expect(timeline.currentFrame()).toBe(7)
    expect(encoder.cancel).toHaveBeenCalledOnce()
  })
})

describe('capturing a rendered frame', () => {
  it('encodes a copy of the canvas, never the canvas itself', async () => {
    // A bitmap taken straight from a WebGPU canvas can be a live view of it
    // on some drivers, and the video came out black. The main-canvas path is
    // the one a user gets by default, and it kept the unsafe call longest.
    const timeline = createTimelineState()
    const running = startExport(timeline, { motionBlurSamples: 1 })
    await settle()

    setQualityPointCountLimit(() => () => 1000)
    setAccumulatedPointCountGlobal(1000)
    running.renderTick({ finalImageReady: true })
    await settle()

    expect(snapshot.canvasSnapshot).toHaveBeenCalledExactlyOnceWith(
      renderedCanvas,
      640,
      360,
    )
    expect(encoder.encodeFrame).toHaveBeenCalledOnce()
    running.cancel()
    running.renderTick()
    await running.promise
  })
})

describe('the message once the video is saved', () => {
  it.each([
    { soundLost: false, message: 'Animation exported' },
    {
      soundLost: true,
      message: 'Animation exported without sound. The track did not encode.',
    },
  ])('$message', async ({ soundLost, message }) => {
    encoder.finalize.mockResolvedValueOnce({
      blob: new Blob(['mp4']),
      mimeType: 'video/mp4',
      usedFallback: false,
      soundLost,
    })
    const running = startExport(createTimelineState(), {
      motionBlurSamples: 1,
      frameStart: 0,
      frameEnd: 0,
    })
    await settle()
    setQualityPointCountLimit(() => () => 1000)
    setAccumulatedPointCountGlobal(1000)
    running.renderTick({ finalImageReady: true })
    await settle()
    running.renderTick()

    expect((await running.promise).size).toBe(3)
    expect(running.savedMessage()).toBe(message)
  })
})

describe('the playhead while an export runs', () => {
  /** An export rendering timeline frame 10. */
  const rendering = () => {
    setAnimationExportRunning(true)
    setAnimationExportProgress({
      currentFrame: 0,
      totalFrames: 11,
      currentPointCount: 0,
      targetPointsPerFrame: 1000,
      totalFramesComplete: 0,
      currentTimelineFrame: 10,
      startedAt: 0,
      status: 'rendering',
    })
  }

  afterEach(() => {
    setAnimationExportRunning(false)
    setAnimationExportProgress(undefined)
  })

  it('leaves a motion blur sub-frame where the export posed it', () => {
    // Pinning it back to the whole frame re-posed the rest of the sub-frame
    // at the frame's own pose, and the blur came out unblurred.
    const timeline = createTimelineState()
    rendering()
    timeline.setCurrentFrame(10.125)
    holdPlayheadOnExportFrame(timeline)
    expect(timeline.currentFrame()).toBe(10.125)
  })

  it('brings back a playhead that left the frame being rendered', () => {
    const timeline = createTimelineState()
    rendering()
    timeline.setCurrentFrame(42)
    holdPlayheadOnExportFrame(timeline)
    expect(timeline.currentFrame()).toBe(10)
  })

  it('does nothing when no export is running', () => {
    const timeline = createTimelineState()
    timeline.setCurrentFrame(42)
    holdPlayheadOnExportFrame(timeline)
    expect(timeline.currentFrame()).toBe(42)
  })
})

describe('a main-canvas export with music', () => {
  const FPS = 30
  const loud = () => {
    const next = noise(3)
    const samples = new Float32Array(TEST_SAMPLE_RATE)
    return audioBuffer(samples.map(() => next()))
  }
  const row = (
    param: 'exposure' | 'zoom',
    range: [number, number],
  ): AudioMappingEntry =>
    relativeRow({
      audioFeature: 'rms',
      target: { kind: 'renderSetting', param },
      sensitivity: 1,
      range,
      attackMs: 0,
      releaseMs: 0,
    })

  /**
   * Renders `frames` frames; `each` runs once per frame, while it is drawn,
   * with the frame the canvas draws and the open document.
   */
  async function rendered(
    rows: AudioMappingEntry[],
    frames: number,
    each: (
      drawn: FlameDescriptor,
      frame: number,
      document: FlameDescriptor,
    ) => void,
    overrides: Partial<AnimationExportConfig> = {},
    timeline = createTimelineState(),
  ) {
    const buffer = loud()
    const running = startExport(timeline, {
      motionBlurSamples: 1,
      frameStart: 0,
      frameEnd: frames - 1,
      fps: FPS,
      audioBuffer: buffer,
      audioMapping: rows,
      ...overrides,
    })
    setQualityPointCountLimit(() => () => 1000)
    setAccumulatedPointCountGlobal(1000)
    for (let frame = 0; frame < frames; frame++) {
      await vi.waitFor(() => {
        expect(encoder.encodeFrame).toHaveBeenCalledTimes(frame)
        expect(running.renderTick()).toBeUndefined()
      })
      await settle()
      const drawn = exportFrame()
      expect(drawn).toBeDefined()
      each(drawn!, frame, running.document)
      running.renderTick({ finalImageReady: true })
      await settle()
    }
    return { running, buffer }
  }

  it('scales the flame as authored on every frame, not the frame before', async () => {
    // A frame built on the frame before scaled what the music had already
    // scaled, and exposure ran away to the end of its range within a second.
    const rows = [row('exposure', [1, 2])]
    const drawn: number[] = []
    const { buffer } = await rendered(rows, 12, (frame) => {
      drawn.push(frame.renderSettings.exposure)
    })

    const alone = createExportAudioModulation(
      await createAudioAnalyzer(buffer, FPS),
      rows,
      FPS,
      'standard',
    )
    const expected = drawn.map((_, frame) => {
      const authored = structuredClone(flame)
      alone.applyTo(authored, frame)
      return authored.renderSettings.exposure
    })
    expect(expected.at(-1)).toBeGreaterThan(expected[0]!)
    expect(drawn).toEqual(expected)
  })

  it.each([true, false])(
    'keeps a camera move made while it renders, and only the move, where the user may steer: %s',
    async (steering) => {
      // The user's move lands in the document's camera, which never holds
      // the zoom the music gave a frame, and the next frames take it.
      setCameraDuringExportEnabled(steering)
      const rows = [row('zoom', [1, 1.5])]
      const drawn: number[] = []
      let position: number[] | undefined
      const { buffer } = await rendered(rows, 12, (shown, frame, document) => {
        drawn.push(shown.renderSettings.camera.zoom)
        position = [...shown.renderSettings.camera.position]
        if (frame === 5) {
          const { camera } = document.renderSettings
          camera.zoom *= 2
          camera.position = [0.3, -0.1]
        }
      })

      const alone = createExportAudioModulation(
        await createAudioAnalyzer(buffer, FPS),
        rows,
        FPS,
        'standard',
      )
      const expected = drawn.map((_, frame) => {
        const authored = structuredClone(flame)
        if (steering && frame > 5) authored.renderSettings.camera.zoom *= 2
        alone.applyTo(authored, frame)
        return authored.renderSettings.camera.zoom
      })
      expect(expected[5]).toBeGreaterThan(flame.renderSettings.camera.zoom)
      drawn.forEach((zoom, frame) => {
        expect(zoom).toBeCloseTo(expected[frame]!, 10)
      })
      expect(position).toEqual(
        steering
          ? [0.3, -0.1]
          : deepClone(flame).renderSettings.camera.position,
      )
    },
  )

  it('puts the camera back where it was before the export, where the user steered it', async () => {
    // Steering is for the video. The flame the user goes on editing keeps the
    // camera it had.
    setCameraDuringExportEnabled(true)
    const { running } = await rendered(
      [row('zoom', [1, 1.5])],
      4,
      (_shown, frame, document) => {
        if (frame === 1) {
          document.renderSettings.camera.zoom *= 2
          document.renderSettings.camera.position = [0.3, -0.1]
        }
      },
    )
    await running.promise
    expect(running.document.renderSettings.camera).toEqual(
      deepClone(flame).renderSettings.camera,
    )
  })

  it('draws a row on the final transform, and leaves none behind', async () => {
    // Only the render settings and the transforms went into the document, so
    // a final transform moved in the wiring or by a keyframe never rendered.
    const drawn: (number | undefined)[] = []
    const { running } = await rendered(
      [
        {
          audioFeature: 'rms',
          target: { kind: 'finalAffine', param: 'c' },
          sensitivity: 1,
          range: [0.5, 0.6],
          attackMs: 0,
          releaseMs: 0,
        },
      ],
      6,
      (frame) => {
        drawn.push(frame.finalTransform?.c)
      },
    )
    await running.promise

    expect(drawn[0]).toBeGreaterThan(0)
    expect(drawn.at(-1)).toBeGreaterThan(drawn[0]!)
    expect(running.document).toStrictEqual(structuredClone(flame))
    expect(running.document).not.toHaveProperty('finalTransform')
  })

  it('puts the flame the video shows in the file, as a background export does', async () => {
    const { running } = await rendered(
      [row('exposure', [1, 2])],
      3,
      (_shown, frame, document) => {
        if (frame === 1) document.metadata.name = 'Renamed meanwhile'
      },
      { embedMetadata: true },
    )
    await running.promise

    // The video shows the flame it started with to the end: a rename made
    // meanwhile stays in the document, for the next export.
    expect(vi.mocked(createMetadataPayload).mock.lastCall?.[0]).toEqual(
      deepClone(flame),
    )
    expect(running.document.metadata.name).toBe('Renamed meanwhile')
  })

  it('never writes a frame into the open document, keyframes and music alike', async () => {
    // Everything that reads the document while the render runs (autosave,
    // the closing tab's save, history) got the frame being rendered.
    const timeline = createTimelineState()
    timeline.addKeyframe('exposure', 0, 3)
    timeline.addKeyframe('exposure', 5, 4)
    let untouched: FlameDescriptor['renderSettings'] | undefined
    const exposures: number[] = []
    const { running } = await rendered(
      [row('exposure', [1, 2])],
      6,
      (shown, _frame, document) => {
        untouched ??= document.renderSettings
        expect(document.renderSettings).toBe(untouched)
        expect(document).toStrictEqual(structuredClone(flame))
        exposures.push(shown.renderSettings.exposure)
      },
      {},
      timeline,
    )
    await running.promise
    expect(exposures[0]).toBeGreaterThanOrEqual(3)
    expect(exposures.at(-1)).toBeGreaterThanOrEqual(4)
    expect(running.document.renderSettings).toBe(untouched)
    expect(exportFrame()).toBeUndefined()
  })

  it('keeps an edit made while it renders, and renders the flame it started with', async () => {
    // Putting the authored flame back at the end silently undid the edit.
    const drawn: number[] = []
    const { running } = await rendered([], 4, (shown, frame, document) => {
      drawn.push(shown.renderSettings.vibrancy)
      if (frame === 1) document.renderSettings.vibrancy = 0.123
    })
    await running.promise
    expect(drawn).toEqual(Array(4).fill(flame.renderSettings.vibrancy))
    expect(running.document.renderSettings.vibrancy).toBe(0.123)
  })
})
