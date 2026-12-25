/** The timeline the artwork export keeps for a take: its keyframe edits, and
 *  the flame posed at its playhead. */
import { deepClone } from '@/utils/clone'
import { applyTracksToFlame, loopOptsFromConfig, resolveLoopValue, } from '@/utils/timeline'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'

export type TimelineSnapshotKeyframe =
  TimelineSnapshot['tracks'][number]['keyframes'][number]
type TimelineSnapshotValue = TimelineSnapshotKeyframe['value']

export type MutableTimeline = {
  snapshot: TimelineSnapshot
}

export function findKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
): TimelineSnapshotKeyframe | undefined {
  return timeline.snapshot.tracks
    .find((track) => track.parameterPath === path)
    ?.keyframes.find((keyframe) => keyframe.frame === frame)
}

export function setKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
  value: TimelineSnapshotValue,
  easing?: string,
  interp?: string,
): void {
  const tracks = timeline.snapshot.tracks
  let track = tracks.find((candidate) => candidate.parameterPath === path)
  if (!track) {
    track = { parameterPath: path, keyframes: [] }
    tracks.push(track)
  }
  const existing = track.keyframes.find((keyframe) => keyframe.frame === frame)
  if (existing) {
    existing.value = deepClone(value)
    if (easing !== undefined) {
      existing.easing = easing as TimelineSnapshotKeyframe['easing']
    }
    if (interp !== undefined) {
      existing.interp = interp as TimelineSnapshotKeyframe['interp']
    }
  } else {
    track.keyframes.push({
      frame,
      value: deepClone(value),
      easing: easing as TimelineSnapshotKeyframe['easing'],
      interp: interp as TimelineSnapshotKeyframe['interp'],
    })
  }
}

export function removeKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
): void {
  timeline.snapshot.tracks = timeline.snapshot.tracks
    .map((track) =>
      track.parameterPath === path
        ? {
            ...track,
            keyframes: track.keyframes.filter(
              (keyframe) => keyframe.frame !== frame,
            ),
          }
        : track,
    )
    .filter((track) => track.keyframes.length > 0)
}

export function writeTimelineValue(
  flame: FlameDescriptor,
  path: string,
  value: TimelineSnapshotValue,
): void {
  // A few first-level settings are intentionally generic in the editor and
  // are newer than applyTracksToFlame's explicit list. Preserve those too.
  if (path === 'blendWeight' && typeof value === 'number') {
    flame.renderSettings.blendWeight = value
  } else if (!path.includes('.') && path in flame.renderSettings) {
    ;(flame.renderSettings as unknown as Record<string, unknown>)[path] =
      deepClone(value)
  }

  // Reuse the renderer's canonical path application for camera, transform,
  // variation and final-transform tracks. Last, so that its schema projection
  // holds the write above to the domain the live write-through keeps.
  applyTracksToFlame(
    [
      {
        parameterPath: path,
        keyframes: [{ frame: 0, value: deepClone(value) }],
      },
    ],
    flame,
    0,
  )
}

export function applyTimelinePose(
  base: FlameDescriptor,
  timeline: TimelineSnapshot,
): FlameDescriptor {
  const posed = deepClone(base)
  if (!timeline.animationEnabled || !timeline.previewHeld) return posed
  const frame = timeline.currentFrame ?? timeline.config.startFrame
  // Keep generic first-level render settings and blendWeight in sync with the
  // live editor. applyTracksToFlame owns the structured path vocabulary, and
  // runs last so its schema projection covers these writes too.
  for (const track of timeline.tracks) {
    if (track.parameterPath.includes('.')) continue
    const value = resolveLoopValue(
      track.keyframes,
      frame,
      loopOptsFromConfig(timeline.config, timeline.tracks),
    )
    if (
      value !== null &&
      (track.parameterPath === 'blendWeight' ||
        track.parameterPath in posed.renderSettings)
    ) {
      ;(posed.renderSettings as unknown as Record<string, unknown>)[
        track.parameterPath
      ] = deepClone(value)
    }
  }
  applyTracksToFlame(
    timeline.tracks,
    posed,
    frame,
    loopOptsFromConfig(timeline.config, timeline.tracks),
  )
  return posed
}
