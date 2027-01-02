// Why a canvas draws nothing, in the console of a debug build: a race of the
// canvas's size or the GPU's start, as on iOS Safari, stalls it silently.
import { DEBUG_MODE } from '@/defaults'

/** A stall is told at its first frame, then once in this many. */
const EVERY = 60

export function createStallLog(debug = DEBUG_MODE) {
  let last: string | undefined
  let frames = 0
  return {
    /** This frame draws nothing, for `reason`. */
    stalled(reason: string, canvasSize?: string) {
      frames = reason === last ? frames + 1 : 1
      last = reason
      if (!debug || (frames !== 1 && frames % EVERY !== 0)) return
      const size = canvasSize === undefined ? '' : `canvasSize: ${canvasSize}, `
      console.warn(
        `[Flam3] renderTick bailing: ${reason} (${size}${frames} consecutive frames)`,
      )
    },
    drew() {
      last = undefined
    },
  }
}
