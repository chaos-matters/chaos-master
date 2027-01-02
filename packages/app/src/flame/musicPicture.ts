// The picture of one canvas while music moves its flame: the full one, or the
// small one of a canvas that can't keep up (musicPace.ts decides which). It
// tells each part of the renderer the size to draw at, times what the GPU
// takes, and lays the small picture over the canvas.
import { onCleanup } from 'solid-js'
import { createMusicPace, SMALL_POINTS, SMALL_SIDE } from './musicPace'
import { createSmallPicture } from './smallPicture'
import type { Pace, PaceFrame } from './musicPace'

const { performance } = globalThis

type Size = readonly [number, number]

/** What draws a picture, in the order of the work. A new draw mode or palette comes as a new colour pass, at full size. */
type Parts = {
  points: { setOutputSize: (size: Size) => void }
  filter: { setSize: (size: Size, reach: number) => void } | undefined
  grading: {
    setSize: (size: Size) => void
    draw: (
      encoder: GPUCommandEncoder,
      view: GPUTextureView,
      timestampWrites?: GPURenderPassTimestampWrites,
    ) => void
  }
}

/** Batches are whole multiples of this many points. */
const BATCH_STEP = 4096

export function createMusicPicture(
  device: GPUDevice,
  canvasFormat: GPUTextureFormat,
  canvasSize: Size,
) {
  const pacing = createMusicPace()
  const smallSize = [
    Math.max(1, Math.floor(canvasSize[0] * SMALL_SIDE)),
    Math.max(1, Math.floor(canvasSize[1] * SMALL_SIDE)),
  ] as const
  let small: ReturnType<typeof createSmallPicture> | undefined
  onCleanup(() => {
    const unused = small
    if (!unused) return
    void device.queue
      .onSubmittedWorkDone()
      .then(() => {
        unused.destroy()
      })
      .catch(() => {})
  })

  let pace: Pace = 'full'
  /** The size the points are drawn at, and the one the filter and the colours are. */
  let pointsSmall = false
  /** Not known at first: the filter and the colour pass outlive a rebuild of the points' pipeline, at the size they had. */
  let pictureSmall: boolean | undefined
  let sized: Partial<Parts> = {}
  let lastDoneMs = 0

  const cover = () => (small ? pacing.cover(performance.now()) : 0)

  function sizePicture(next: boolean, { filter, grading }: Parts): boolean {
    const asBefore = filter === sized.filter && grading === sized.grading
    if (next === pictureSmall && (!next || asBefore)) return false
    const known = pictureSmall !== undefined
    pictureSmall = next
    sized = { filter, grading }
    const size = next ? smallSize : canvasSize
    filter?.setSize(size, next ? SMALL_SIDE : 1)
    grading.setSize(size)
    return known
  }

  return {
    /** The picture starts over: the music moved the shape, or something else changed. */
    restarted(byMusic: boolean) {
      pacing.restarted(byMusic, performance.now())
    },
    /**
     * Takes the pace of the frame about to be drawn; `complete`: the picture
     * has all its points. Answers whether the points start over, at another
     * size, and whether the canvas has to be drawn whatever is due.
     */
    follow(
      frame: PaceFrame & { complete: boolean },
      parts: Parts,
    ): { restart: boolean; redraw: boolean } {
      // A picture that has all its points needs no more of them to show.
      if (pace === 'back' && frame.complete) pacing.drew(Infinity)
      const before = pace
      pace = pacing.next(performance.now(), frame)
      if (pace === 'small') {
        small ??= createSmallPicture(
          device,
          canvasFormat,
          smallSize,
          canvasSize,
        )
      }
      const restart = (pace === 'small') !== pointsSmall
      if (restart) {
        pointsSmall = !pointsSmall
        parts.points.setOutputSize(pointsSmall ? smallSize : canvasSize)
      }
      // The full picture is drawn unseen first: what shows is still the small one.
      const resized = sizePicture(pace === 'small' || pace === 'back', parts)
      // Once more after the fade, with nothing of the small picture over it.
      const fades = pace === 'fade' || before === 'fade'
      return { restart, redraw: resized || fades }
    },
    /** Is there anything left to draw for the change back, points or not? */
    changing: () => pace !== 'full',
    /** Is the picture drawn now not the one that shows? */
    unseen: () => pace === 'back',
    /** A fade shows the full picture as it is: a batch of points would leave a slow GPU two or three steps of it. */
    fading: () => pace === 'fade',
    /** The points of a batch that has `full` of them in the full picture. */
    batch: (full: number) =>
      pointsSmall
        ? Math.max(1, Math.floor((full * SMALL_POINTS) / BATCH_STEP)) *
          BATCH_STEP
        : full,
    /** How far a point spreads over its neighbours, as a share of what it does in the full picture. */
    spread: () => (pointsSmall ? SMALL_SIDE : 1),
    /** The height of the picture that shows, as a share of the canvas's. */
    side: () => (pictureSmall ? smallSize[1] / canvasSize[1] : 1),
    /** Grades the picture and shows it on `canvas`. */
    draw(
      encoder: GPUCommandEncoder,
      canvas: GPUTextureView,
      grading: Parts['grading'],
      timestampWrites?: GPURenderPassTimestampWrites,
    ) {
      const over = cover()
      grading.draw(
        encoder,
        pictureSmall ? small!.view : canvas,
        timestampWrites,
      )
      if (over > 0) small!.show(encoder, canvas, over)
    },
    /** Shows on `canvas` what it showed last. */
    repeat(
      encoder: GPUCommandEncoder,
      canvas: GPUTextureView,
      grading: Parts['grading'],
    ) {
      const over = cover()
      if (over < 1) grading.draw(encoder, canvas)
      if (over > 0) small!.show(encoder, canvas, over)
    },
    /** `batches` of points went to the GPU just now. Call what comes back when it is done with them. */
    submitted(batches: number): () => void {
      const submittedMs = performance.now()
      if (pace === 'back') pacing.drew(batches)
      const share = pace === 'full' ? 1 : pace === 'small' ? SMALL_POINTS : 0
      return () => {
        // What the GPU worked on this frame alone: not before the one ahead
        // of it was done.
        const doneMs = performance.now()
        const startMs = Math.max(submittedMs, lastDoneMs)
        lastDoneMs = doneMs
        if (batches > 0 && share > 0) {
          pacing.took((doneMs - startMs) / batches / share)
        }
      }
    },
  }
}
