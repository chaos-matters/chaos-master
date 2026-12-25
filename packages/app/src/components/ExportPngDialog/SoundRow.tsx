// The Render Flame dialog's Sound row: the track the video gets, cut or
// looped to the video's length, or None when there is no track or this
// browser can encode no sound (utils/exportSound.ts words it).
import { createSignal } from 'solid-js'
import { exportSoundLabel, exportVideoSeconds } from '@/utils/exportSound'
import { canEncodeSound } from '@/utils/soundEncoder'
import ui from './ExportPngDialog.module.css'

export type SoundRowProps = {
  frameStart: number
  frameEnd: number
  animFps: number
  playCount: number
  /** The loaded track the video gets, if any, and its name. */
  soundTrack: AudioBuffer | undefined
  soundName: string | undefined
}

export function SoundRow(props: SoundRowProps) {
  // Shown as the track until the probe answers, which takes a moment.
  const [encodable, setEncodable] = createSignal(true)
  const track = props.soundTrack
  if (track) void canEncodeSound(track).then(setEncodable)
  const label = () =>
    exportSoundLabel({
      trackName: props.soundName,
      trackSeconds: props.soundTrack?.duration,
      videoSeconds: exportVideoSeconds(
        props.frameStart,
        props.frameEnd,
        props.animFps,
        props.playCount,
      ),
      encodable: encodable(),
    })
  return (
    <div class={ui.field}>
      <span>Sound</span>
      <span class={ui.soundValue}>{label()}</span>
    </div>
  )
}
