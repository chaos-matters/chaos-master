// What a video export covers by default: the frames, the rate and how often
// they play. Keyframes set the length when there are any. Without them, music
// that moves the flame is the video, once and for as long as the track.

import { createSignal } from 'solid-js'
import { defaultExportFrameRange } from '@/utils/exportRequests'
import { persistentSignal } from '@/utils/persistentSignal'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

/** Computed from the timeline every time the dialog opens, rather than
 *  persisting stale values across sessions. The scripted exporter shares the
 *  default, so both open on the same range. */
export function createVideoRange(
  tracks: readonly TimelineTrack[],
  config: TimelineConfig,
  hasAnimation: boolean,
  musicSeconds: number | undefined,
) {
  const [animFps, setAnimFps] = persistentSignal('export/anim-fps', config.fps)
  const defaultRange = (fps: number) =>
    defaultExportFrameRange(
      tracks,
      config,
      musicSeconds === undefined ? undefined : { seconds: musicSeconds, fps },
    )
  const opened = defaultRange(animFps())
  const [frameStart, setFrameStart] = createSignal(opened.frameStart)
  const [frameEnd, setFrameEnd] = createSignal(opened.frameEnd)

  /** An end frame still at its default follows the rate, so a video of the
   *  music alone stays as long as the track. */
  function changeAnimFps(fps: number) {
    const untouched = frameEnd() === defaultRange(animFps()).frameEnd
    setAnimFps(fps)
    if (untouched) setFrameEnd(defaultRange(fps).frameEnd)
  }

  const [playCount, setPlayCount] = hasAnimation
    ? persistentSignal('export/play-count', 1)
    : createSignal(1)

  return {
    animFps,
    changeAnimFps,
    frameStart,
    setFrameStart,
    frameEnd,
    setFrameEnd,
    playCount,
    setPlayCount,
  }
}
