// The one reader for the animation a flame carries in from outside: a share
// link, a dropped or picked file (JSON, PNG, MP4) and a backup entry. Every
// way in validates it against the timeline schema here, so a track with no
// keyframes or a config out of range never reaches the timeline, and the
// caller learns that the animation was there but damaged.
import { TimelineSnapshotConfig, TimelineTrack } from '@/flame/schema/timeline'
import * as v from '@/valibot'
import type { TimelineConfig } from './timeline'

/** What a load says when it opened the flame and left the animation out. */
export const ANIMATION_DAMAGED_MESSAGE =
  'The flame opened without its animation: the animation data is damaged.'

/** A validated animation: tracks the timeline can load, and its config
 *  where the source carried one. */
export type LoadedAnimation = {
  tracks: TimelineTrack[]
  config?: TimelineConfig
}

/**
 * The animation `raw` holds, read whole or not at all.
 *
 * `animation` is absent when there was none to read, or when the source held
 * one that failed the schema; `damaged` tells the two apart. A damaged part
 * takes the rest with it (tracks without their timing, or timing without its
 * tracks, would open as something the author never made), so the message a
 * caller shows can say plainly that the animation was left out.
 */
export function readAnimation(raw: unknown): {
  animation?: LoadedAnimation
  damaged: boolean
} {
  if (raw === undefined || raw === null) return { damaged: false }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { damaged: true }
  const { tracks: rawTracks, config: rawConfig } = raw as {
    tracks?: unknown
    config?: unknown
  }
  const tracks = readTracks(rawTracks)
  const config =
    rawConfig === undefined || rawConfig === null
      ? undefined
      : readConfig(rawConfig)
  if (tracks === 'damaged' || config === 'damaged') return { damaged: true }
  if (tracks.length === 0 && config === undefined) return { damaged: false }
  return {
    animation: { tracks, ...(config === undefined ? {} : { config }) },
    damaged: false,
  }
}

/** Keyframe tracks ride along with a flame: validate them against the
 *  timeline schema so a hand-edited file can't inject junk into the timeline. */
function readTracks(raw: unknown): TimelineTrack[] | 'damaged' {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) return 'damaged'
  if (raw.length === 0) return []
  const result = v.safeParse(v.array(TimelineTrack), raw.map(onWholeFrames))
  return result.success ? result.output : 'damaged'
}

/**
 * A track whose keyframes sit between frames, put back on whole ones.
 *
 * Development builds of the motion blur export left the playhead on a
 * sub-frame, and the next auto-keyframe landed there (utils/animationExport.ts
 * now puts it back). The schema holds a keyframe's frame to an integer, so one
 * such keyframe failed the whole array and the file opened with no animation.
 * A rounded keyframe that lands on a frame the track already has gives way to
 * the one placed there. Anything else malformed still fails the schema.
 */
function onWholeFrames(track: unknown): unknown {
  if (track === null || typeof track !== 'object') return track
  const keyframes: unknown = (track as { keyframes?: unknown }).keyframes
  if (!Array.isArray(keyframes)) return track
  const frameOf = (kf: unknown): number | undefined => {
    if (kf === null || typeof kf !== 'object') return undefined
    const frame: unknown = (kf as { frame?: unknown }).frame
    return typeof frame === 'number' && Number.isFinite(frame)
      ? frame
      : undefined
  }
  const fractional = (kf: unknown) => {
    const frame = frameOf(kf)
    return frame !== undefined && !Number.isInteger(frame)
  }
  if (!keyframes.some(fractional)) return track
  const taken = new Set(keyframes.filter((kf) => !fractional(kf)).map(frameOf))
  const repaired: unknown[] = []
  for (const kf of keyframes) {
    const frame = frameOf(kf)
    if (frame === undefined || Number.isInteger(frame)) {
      repaired.push(kf)
      continue
    }
    const whole = Math.round(frame)
    if (taken.has(whole)) continue
    taken.add(whole)
    repaired.push({ ...(kf as object), frame: whole })
  }
  return { ...track, keyframes: repaired }
}

/**
 * The timeline an animation was authored at, validated like its tracks: fps,
 * the speed and the end frame all decide what playback does, so a value from
 * an older build or a hand-edited file cannot be trusted straight in. The
 * snapshot schema is the one that carries `timeScale`.
 */
function readConfig(raw: unknown): TimelineConfig | 'damaged' {
  if (typeof raw !== 'object') return 'damaged'
  const result = v.safeParse(TimelineSnapshotConfig, raw)
  // Pinned at the call site: valibot's inferred output widens in ways that
  // differ between a local typecheck and CI.
  return result.success ? result.output : 'damaged'
}
