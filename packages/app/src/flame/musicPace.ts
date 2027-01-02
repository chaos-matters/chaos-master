// When a canvas draws a smaller picture so that it keeps up with the music.
// Music that moves the flame's shape starts the picture over each time, and a
// slow GPU then needs longer for one batch of points than the music leaves
// it. Half the size and a quarter of the points keep the points per pixel,
// and with them the light. The filter reaches half as far, so the glow stays
// as wide as in the full picture. That one comes back when the shape stands:
// drawn unseen until it is no rougher than the small one, then faded in over
// it. Only the decision is here; musicPicture.ts carries it out.

/** The small picture's width and height, as a share of the canvas's. */
export const SMALL_SIDE = 0.5
/** Its points, as a share of a full batch: as many per pixel as the full picture gets. */
export const SMALL_POINTS = SMALL_SIDE ** 2

/** A full picture that takes the GPU longer than this can't follow the music: under 20 a second. */
const SLOW_MS = 50
/** What a full one takes is worked out from the small ones, and not exactly. Where that brought the full picture back and it didn't last this long, the small one stays until the music rests. */
const LASTS_MS = 5000
/** How many pictures say so: one that waited for something else does not. */
const COSTS = 5
/** The music has to move the shape this often, each within MOVING_MS of the last. */
const MOVES = 3
const MOVING_MS = 400
/** The unseen full picture has this many batches before it shows. */
const BACK_BATCHES = 4
export const FADE_MS = 250

/**
 * `full`: as without music. `small`: the small picture shows. `back`: the
 * small one still shows, the full one is drawn unseen. `fade`: the full one
 * comes through.
 */
export type Pace = 'full' | 'small' | 'back' | 'fade'

/** The frame about to be drawn. */
export type PaceFrame = {
  /** False where every picture must be a full one. */
  allowed: boolean
  /** It starts a new picture: the only moment to go small, or back while the music plays. */
  fresh: boolean
  /** The canvas draws one frame for each change and then waits, as behind a dialog: none of them may go by unseen. */
  parked: boolean
  /** Something else about the picture changed, its colours or its light, and waits to be seen. */
  awaited: boolean
}

export function createMusicPace() {
  let pace: Pace = 'full'
  let moves = 0
  let movedMs = -Infinity
  let batches = 0
  let awaited = false
  let fadeStartMs = 0
  let returnedMs = -Infinity
  let mayReturn = true
  /** What a full picture takes the GPU for a batch, by the last ones. */
  const costs: number[] = []

  /** The one in the middle; 0 before there are enough. */
  const fullMs = () =>
    costs.length === COSTS ? [...costs].sort((a, b) => a - b)[COSTS >> 1]! : 0

  function fromFull(nowMs: number, { fresh }: PaceFrame): Pace {
    const moving = nowMs - movedMs <= MOVING_MS && moves >= MOVES
    if (!fresh || !moving || fullMs() <= SLOW_MS) return 'full'
    if (nowMs - returnedMs < LASTS_MS) mayReturn = false
    return 'small'
  }

  function fromSmall(nowMs: number, { fresh, parked }: PaceFrame): Pace {
    if (nowMs - movedMs <= MOVING_MS) {
      if (!fresh || !mayReturn || fullMs() >= SLOW_MS) return 'small'
      returnedMs = nowMs
      return 'full'
    }
    batches = 0
    awaited = false
    mayReturn = true
    // A flame that was not drawn at all yet, as after a page that covered the
    // canvas, shows at once.
    return fresh || parked ? 'full' : 'back'
  }

  function fromBack(nowMs: number, { parked }: PaceFrame): Pace {
    if (parked) return 'full'
    if (batches < (awaited ? 1 : BACK_BATCHES)) return 'back'
    fadeStartMs = nowMs
    return 'fade'
  }

  const fromFade = (nowMs: number, { parked }: PaceFrame): Pace =>
    parked || nowMs - fadeStartMs >= FADE_MS ? 'full' : 'fade'

  const from = {
    full: fromFull,
    small: fromSmall,
    back: fromBack,
    fade: fromFade,
  }

  return {
    pace: () => pace,
    /** The picture starts over: the music moved the shape, or something else changed. */
    restarted(byMusic: boolean, nowMs: number) {
      if (byMusic) {
        moves = nowMs - movedMs <= MOVING_MS ? moves + 1 : 1
        movedMs = nowMs
      }
      // The small picture is an old one now. Music goes on with a new small
      // one; an edit shows at once.
      if (pace === 'back' || pace === 'fade') pace = byMusic ? 'small' : 'full'
    },
    /** A full picture takes the GPU `ms` for a batch: timed, or worked out from a small one. */
    took(ms: number) {
      costs.push(ms)
      if (costs.length > COSTS) costs.shift()
    },
    /** Batches of the unseen full picture drawn. */
    drew(count: number) {
      if (pace === 'back') batches += count
    },
    /** The pace of the frame about to be drawn. */
    next(nowMs: number, frame: PaceFrame): Pace {
      if (!frame.allowed) {
        pace = 'full'
        moves = 0
        return pace
      }
      pace = from[pace](nowMs, frame)
      awaited ||= pace === 'back' && frame.awaited
      return pace
    },
    /** How much of the small picture still shows over the full one, 1 to 0. */
    cover(nowMs: number): number {
      if (pace !== 'fade') return pace === 'full' ? 0 : 1
      return Math.min(1, Math.max(0, 1 - (nowMs - fadeStartMs) / FADE_MS))
    },
  }
}
