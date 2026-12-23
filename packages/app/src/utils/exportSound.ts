// What a video export does with the loaded track, in the words of the Render
// Flame dialog's Sound row. The export cuts the track to the video's length,
// or loops it to fill a longer video (utils/audioExport.ts), and the row says
// which.

/** The length of a loaded track that moves the flame, undefined when there is
 *  no track or no audio row. Such a track is a video without any keyframes. */
export function drivingTrackSeconds(
  track: Pick<AudioBuffer, 'duration'> | undefined,
  mappings: readonly unknown[] | undefined,
): number | undefined {
  return mappings?.length ? track?.duration : undefined
}

/** Seconds of video an export of these frames renders, every play counted. */
export function exportVideoSeconds(
  frameStart: number,
  frameEnd: number,
  fps: number,
  playCount: number,
): number {
  return ((frameEnd - frameStart + 1) * Math.max(1, playCount)) / fps
}

export type ExportSound = {
  trackName: string | undefined
  /** The loaded track's length, undefined when there is none. */
  trackSeconds: number | undefined
  videoSeconds: number
  /** Whether this browser can encode the track into the video. */
  encodable: boolean
}

export function exportSoundLabel(sound: ExportSound): string {
  if (sound.trackSeconds === undefined) return 'None'
  if (!sound.encodable) return "None, this browser can't encode audio"
  const name = sound.trackName ?? 'Audio track'
  const track = sound.trackSeconds.toFixed(1)
  const video = sound.videoSeconds.toFixed(1)
  if (track === video) return name
  return sound.trackSeconds > sound.videoSeconds
    ? `${name}, cut to ${video} s`
    : `${name}, looped to ${video} s`
}
