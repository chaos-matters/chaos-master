// The audio panel offers the two bundled demo tracks while nothing is loaded,
// loads them on the same path as a dropped file (one load token, the loading
// and error states, newest wins), and names the loaded track by the
// workspace's own name for it, so the name survives the panel closing and a
// track Beats mode loaded.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioReactivePanel } from './AudioReactivePanel'
import type * as BundledTracksModule from '@/arcade/bundledTracks'
import type { BundledTrack } from '@/arcade/bundledTracks'
import type { AudioMapping } from '@/utils/audioMappingTypes'
import type { TrackLoad } from '@/utils/trackLoads'

vi.mock('@/utils/storage', () => ({
  safeGetItem: () => null,
  safeSetItem: () => true,
  safeRemoveItem: () => undefined,
}))

/** Each fetch and decode the panel starts, answered when the test chooses. */
const fetches = vi.hoisted<{
  pending: {
    track: BundledTrack
    resolve(buffer: AudioBuffer): void
    reject(error: Error): void
  }[]
}>(() => ({ pending: [] }))

vi.mock('@/arcade/bundledTracks', async (importOriginal) => {
  const actual = await importOriginal<typeof BundledTracksModule>()
  return {
    ...actual,
    decodeBundledTrack: (track: BundledTrack) =>
      new Promise<AudioBuffer>((resolve, reject) => {
        fetches.pending.push({ track, resolve, reject })
      }),
  }
})

/** Answers the load of track `id` with a buffer `seconds` long. */
function answer(id: string, seconds: number) {
  const at = fetches.pending.findIndex((f) => f.track.id === id)
  const [fetch] = fetches.pending.splice(at, 1)
  fetch!.resolve({ duration: seconds } as AudioBuffer)
}

/** Lets the load and the panel's handling of it settle. */
async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function renderPanel(options: { buffer?: AudioBuffer; trackName?: string }) {
  const [buffer, setBuffer] = createSignal(options.buffer)
  const [trackName, setTrackName] = createSignal(options.trackName)
  const [mapping] = createSignal<AudioMapping>({
    preset: 'custom',
    mappings: [],
  })
  let newest: TrackLoad | undefined
  const beginAudioLoad = vi.fn(() => {
    const load: TrackLoad = { current: () => newest === load }
    newest = load
    return load
  })
  const onAudioChange = vi.fn(
    (next: AudioBuffer | undefined, name?: string, load?: TrackLoad) => {
      if (load && !load.current()) return
      setBuffer(() => next)
      setTrackName(name)
    },
  )
  const none = () => undefined
  const ignore = () => undefined
  render(() => (
    <AudioReactivePanel
      onClose={ignore}
      audioBuffer={buffer}
      trackName={trackName}
      onAudioChange={onAudioChange}
      beginAudioLoad={beginAudioLoad}
      audioMapping={mapping}
      onMappingChange={ignore}
      audioEnabled={() => true}
      onEnabledChange={ignore}
      audioSource={() => 'file'}
      onSourceChange={ignore}
      onLiveAnalyzerChange={ignore}
      liveAnalyzer={none}
      playbackPaused={() => true}
      onPausedChange={ignore}
      playbackTime={() => 0}
      onSeek={ignore}
      fileAnalyzer={none}
      analysisProgress={() => null}
      keepPlayingWhenClosed={() => false}
      onKeepPlayingChange={ignore}
      transforms={[]}
    />
  ))
  return { beginAudioLoad, onAudioChange }
}

describe('AudioReactivePanel demo tracks', () => {
  beforeEach(() => {
    fetches.pending.length = 0
  })
  afterEach(() => {
    cleanup()
  })

  it('names a loaded track by the name the workspace holds for it', () => {
    // Mounted fresh with a track already loaded: what reopening the panel,
    // or a track Beats mode loaded, looks like to it.
    renderPanel({
      buffer: { duration: 12 } as AudioBuffer,
      trackName: 'Ember Drift',
    })
    // The track row and the status bar.
    expect(screen.getAllByText('Ember Drift')).toHaveLength(2)
    expect(screen.queryByText('Audio Track')).toBeNull()
    expect(screen.queryByText('No track')).toBeNull()
  })

  it('offers both demo tracks while no track is loaded, and none after', async () => {
    renderPanel({})
    expect(
      screen.getByRole('button', { name: 'Load Ember Drift' }).textContent,
    ).toContain('100 BPM')
    expect(
      screen.getByRole('button', { name: 'Load Cyber Pulse' }).textContent,
    ).toContain('120 BPM')

    fireEvent.click(screen.getByRole('button', { name: 'Load Ember Drift' }))
    answer('ember-drift', 12)
    await settle()

    expect(
      screen.queryByRole('button', { name: 'Load Ember Drift' }),
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Load Cyber Pulse' }),
    ).toBeNull()
    expect(screen.getAllByText('Ember Drift')).toHaveLength(2)
    expect(screen.getByText('12.0s')).toBeTruthy()
  })

  it('loads a demo track on the newest-wins path, under its own name', async () => {
    const { beginAudioLoad, onAudioChange } = renderPanel({})

    fireEvent.click(screen.getByRole('button', { name: 'Load Ember Drift' }))
    expect(beginAudioLoad).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Loading Ember Drift…')).toBeTruthy()

    answer('ember-drift', 12)
    await settle()

    expect(onAudioChange).toHaveBeenCalledTimes(1)
    const [buffer, name, load] = onAudioChange.mock.calls[0]!
    expect(buffer?.duration).toBe(12)
    expect(name).toBe('Ember Drift')
    expect(load).toBe(beginAudioLoad.mock.results[0]!.value)
  })

  it('drops a demo track that finishes after a newer one was picked', async () => {
    const { onAudioChange } = renderPanel({})

    fireEvent.click(screen.getByRole('button', { name: 'Load Ember Drift' }))
    fireEvent.click(screen.getByRole('button', { name: 'Load Cyber Pulse' }))
    expect(screen.getByText('Loading Cyber Pulse…')).toBeTruthy()

    answer('cyber-pulse', 10)
    await settle()
    answer('ember-drift', 12)
    await settle()

    expect(onAudioChange.mock.calls.map((call) => call[1])).toEqual([
      'Cyber Pulse',
    ])
    expect(screen.getAllByText('Cyber Pulse')).toHaveLength(2)
    expect(screen.getByText('10.0s')).toBeTruthy()
  })

  it('says why a demo track failed to load, and leaves the loading state', async () => {
    const { onAudioChange } = renderPanel({})

    fireEvent.click(screen.getByRole('button', { name: 'Load Cyber Pulse' }))
    fetches.pending
      .shift()!
      .reject(new Error('Failed to load bundled track "Cyber Pulse": HTTP 404'))
    await settle()

    expect(onAudioChange).not.toHaveBeenCalled()
    expect(
      screen.getByText('Failed to load bundled track "Cyber Pulse": HTTP 404'),
    ).toBeTruthy()
    expect(screen.queryByText('Loading Cyber Pulse…')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Load Cyber Pulse' }),
    ).toBeTruthy()
  })
})
