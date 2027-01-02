// How many batches of points one frame draws: as many as fit the time it has,
// by what the last ones took.

type Timings = {
  ifsMs: number
  adaptiveFilterMs: number
  colorGradingMs: number
}

type Frame = {
  /** A benchmark: the GPU is to be busy all the time. */
  saturate: boolean
  /** The frame also shows the picture. */
  shows: boolean
  /** Showing it takes the adaptive filter. */
  filters: boolean
}

export function estimateIterationCount(timings: Timings, frame: Frame): number {
  const safeIfsMs = Math.max(timings.ifsMs, 0.001)

  // For benchmarks, we want 100% GPU saturation without triggering a TDR crash or completely freezing the UI.
  // 50ms gives ~20 FPS, which keeps the browser alive while maximizing throughput.
  const frameBudgetMs = frame.saturate ? 50 : frame.shows ? 14 : 33

  const filterMs = frame.filters ? timings.adaptiveFilterMs : 0
  const paintTimeMs = frame.shows ? timings.colorGradingMs + filterMs : 0

  // Use Math.round instead of floor to prevent the dead-zone where budget/ifsMs < 2
  // would permanently trap the scaler at 1 iteration.
  const fit = Math.round((frameBudgetMs - paintTimeMs) / safeIfsMs)
  return Math.min(1000, Math.max(1, fit))
}
