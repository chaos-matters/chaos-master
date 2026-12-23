// The audio panel's track loads, a dropped file and a demo track alike: one
// load token each, the loading and error states, and the newest pick wins
// over an older one that finishes late.
import { createSignal } from 'solid-js'
import { decodeBundledTrack } from '@/arcade/bundledTracks'
import { decodeAudioFile } from '@/utils/audioAnalysis'
import type { BundledTrack } from '@/arcade/bundledTracks'
import type { AdoptTrack, TrackLoad } from '@/utils/trackLoads'

export function createTrackPick(props: {
  beginAudioLoad?: () => TrackLoad
  onAudioChange: AdoptTrack
}) {
  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const [loadingLabel, setLoadingLabel] = createSignal('Decoding audio…')
  let newestPick: object | undefined

  function loadTrack(
    name: string,
    label: string,
    decode: () => Promise<AudioBuffer>,
  ) {
    const pick = {}
    newestPick = pick
    const load = props.beginAudioLoad?.()
    setError(null)
    setLoadingLabel(label)
    setLoading(true)
    decode()
      .then((buffer) => {
        if (pick !== newestPick) return
        setLoading(false)
        if (load && !load.current()) return
        props.onAudioChange(buffer, name, load)
      })
      .catch((e: unknown) => {
        if (pick !== newestPick) return
        setError(e instanceof Error ? e.message : 'Failed to decode audio')
        setLoading(false)
      })
  }

  return {
    loading,
    error,
    loadingLabel,
    pickFile: (file: File) => {
      loadTrack(file.name, 'Decoding audio…', () => decodeAudioFile(file))
    },
    pickDemoTrack: (track: BundledTrack) => {
      loadTrack(track.name, `Loading ${track.name}…`, () =>
        decodeBundledTrack(track),
      )
    },
  }
}
