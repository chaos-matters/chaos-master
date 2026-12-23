// The bundled CC0 demo tracks, offered under the audio panel's drop zone
// while no track is loaded: one button each, with its tempo.
import { For } from 'solid-js'
import { BUNDLED_TRACKS } from '@/arcade/bundledTracks'
import ui from './AudioReactivePanel.module.css'
import type { BundledTrack } from '@/arcade/bundledTracks'

export function DemoTracks(props: { onPick: (track: BundledTrack) => void }) {
  return (
    <div>
      <div class={ui.sectionLabel}>Demo tracks</div>
      <div class={ui.presetRow}>
        <For each={BUNDLED_TRACKS}>
          {(track) => (
            <button
              type="button"
              class={ui.presetBtn}
              onClick={() => {
                props.onPick(track)
              }}
              aria-label={`Load ${track.name}`}
            >
              {track.name}
              <span class={ui.demoTrackBpm}>{track.bpm} BPM</span>
            </button>
          )}
        </For>
      </div>
    </div>
  )
}
