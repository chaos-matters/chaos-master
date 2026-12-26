import type { TimelineState } from '@/utils/timeline'

/** Stops a playing animation: an export reads a keyframed blend strength at
 *  the playhead, which must not run on under it. */
export function pausePlayback(timeline: TimelineState | undefined): void {
  if (timeline?.isPlaying()) timeline.pause()
}

/** The same once the command that opened the dialog is over. A take logs no
 *  Pause from inside a command, and its replay, where the command opens
 *  nothing, would play on. */
export function pauseAfterCommand(timeline: TimelineState | undefined): void {
  queueMicrotask(() => {
    pausePlayback(timeline)
  })
}
