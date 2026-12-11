// One token per audio track load. A load that finishes after a newer one
// began, or after Clear, is dropped, and an analysis lands only on the track
// it was started for: two analyses run interleaved (each yields every 50
// frames), so without the token the older one could hand its features to the
// newer track.
import type { AudioAnalyzer } from './audioAnalysis'

export type TrackLoad = {
  /** Is this still the newest load begun? */
  current(): boolean
}

/** Adopts a decoded track, or clears it with undefined. `fileName` rides
 *  along so a recorded session can name the track; a `load` that is no
 *  longer the newest is dropped. */
export type AdoptTrack = (
  buffer: AudioBuffer | undefined,
  fileName?: string,
  load?: TrackLoad,
) => void

export type TrackLoads = {
  /** Starts a load, from the file pick or the fetch on: every load begun
   *  before it can no longer be adopted. */
  begin: () => TrackLoad
  /**
   * Makes the track `load` brought the loaded one, or nothing for Clear.
   * Returns false, changing nothing, when a newer load has begun. Stops the
   * analysis of the track it replaces and starts this one's.
   */
  adopt(load: TrackLoad, buffer: AudioBuffer | undefined): boolean
}

export type TrackAnalysisDeps = {
  analyze(
    buffer: AudioBuffer,
    onProgress: (current: number, total: number) => void,
    signal: AbortSignal,
  ): Promise<AudioAnalyzer>
  setAnalyzer(analyzer: AudioAnalyzer): void
  /** 0-1 while analysing, null when done. */
  setProgress(progress: number | null): void
}

export function createTrackLoads(deps: TrackAnalysisDeps): TrackLoads {
  let newest: TrackLoad | undefined
  let adopted: TrackLoad | undefined
  let analysis: AbortController | undefined

  function analyze(load: TrackLoad, buffer: AudioBuffer) {
    const controller = new AbortController()
    analysis = controller
    const mine = () => adopted === load
    deps.setProgress(0)
    // Yield first, so the panel paints its progress before the pass starts.
    setTimeout(() => {
      if (!mine()) return
      let lastPercent = -1
      void deps
        .analyze(
          buffer,
          (done, total) => {
            if (total <= 0 || !mine()) return
            const percent = Math.floor((done / total) * 100)
            if (percent === lastPercent) return
            lastPercent = percent
            deps.setProgress(percent / 100)
          },
          controller.signal,
        )
        .then(
          (analyzer) => {
            if (!mine()) return
            deps.setAnalyzer(analyzer)
            deps.setProgress(null)
          },
          (error: unknown) => {
            // Stopped because another track took its place: expected.
            if (!mine()) return
            throw error
          },
        )
    }, 30)
  }

  return {
    begin() {
      const load: TrackLoad = { current: () => newest === load }
      newest = load
      return load
    },
    adopt(load, buffer) {
      if (!load.current()) return false
      analysis?.abort()
      analysis = undefined
      adopted = load
      if (buffer) analyze(load, buffer)
      return true
    },
  }
}
