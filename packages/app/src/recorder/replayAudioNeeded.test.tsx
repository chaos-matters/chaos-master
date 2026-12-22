// A take that wants an audio file the viewer has not loaded says which one,
// once, as the replay reaches the step that wanted it, and its row keeps the
// file's name: the wiring replays, and reactivity stays off.
import '@/commands/builtins'
import { render } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioNeededStep, useAudioNeededToast, } from '@/components/SessionRecorder/ReplaySkips'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { createSessionPlayer } from './player'
import { missingReplayAudioFile } from './replay'
import { SESSION_FORMAT_VERSION } from './schema'
import type { RecordedAction, RecordedSession } from './schema'
import type { AudioWiringSnapshot } from '@/flame/schema/audioWiring'

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }))
vi.mock('@/contexts/ToastContext', () => ({
  useOptionalToast: () => ({ showToast }),
}))

const wiring = (over: Partial<AudioWiringSnapshot>): AudioWiringSnapshot => ({
  mapping: { preset: 'pulse', mappings: [] },
  enabled: true,
  source: 'file',
  trackName: 'audit-beat.wav',
  ...over,
})

const NOT_LOADED = { hasFileBuffer: false, hasLiveAnalyzer: false }

function take(
  actions: RecordedAction[],
  initialAudio?: AudioWiringSnapshot,
): RecordedSession {
  return {
    version: SESSION_FORMAT_VERSION,
    app: { version: 'test', flameSchemaVersion: '1.0' },
    createdAt: new Date(0).toISOString(),
    initial: deepClone(examples.example1),
    actions,
    unnamedWriteCount: 0,
    ...(initialAudio ? { initialAudio } : {}),
  }
}

/** The audit's take: a preset, the wiring, then reactivity on. */
const audioTake = take([
  { t: 0, id: 'audio.applySnapshot', args: [wiring({ enabled: false })] },
  { t: 100, id: 'flame.setGamma', args: [3] },
  { t: 200, id: 'audio.setEnabled', args: [wiring({})] },
  { t: 300, id: 'audio.setEnabled', args: [wiring({})] },
])

function target() {
  return {
    loadInitial: () => {},
    execute: () => true,
    missingAudio: (audio: AudioWiringSnapshot) =>
      missingReplayAudioFile(audio, NOT_LOADED),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  showToast.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('missingReplayAudioFile', () => {
  it('names a file the take wants on and the viewer has not loaded', () => {
    expect(missingReplayAudioFile(wiring({}), NOT_LOADED)).toBe(
      'audit-beat.wav',
    )
  })

  it('names nothing when that file is loaded, or nothing is wanted on', () => {
    const loaded = {
      hasFileBuffer: true,
      currentTrackName: 'audit-beat.wav',
      hasLiveAnalyzer: false,
    }
    expect(missingReplayAudioFile(wiring({}), loaded)).toBeUndefined()
    expect(
      missingReplayAudioFile(wiring({ enabled: false }), NOT_LOADED),
    ).toBeUndefined()
    expect(
      missingReplayAudioFile(wiring({ source: 'mic' }), NOT_LOADED),
    ).toBeUndefined()
  })
})

describe('a replay of a take that used an audio file', () => {
  it('notes the first step that wanted it, once', () => {
    createRoot((dispose) => {
      const player = createSessionPlayer(audioTake, target())
      player.play()
      vi.advanceTimersByTime(20_000)

      expect(player.isFinished()).toBe(true)
      expect(player.audioNeeded()).toEqual({
        index: 2,
        name: 'audit-beat.wav',
      })
      dispose()
    })
  })

  it('notes a take that starts with it on', () => {
    createRoot((dispose) => {
      const player = createSessionPlayer(
        take([{ t: 0, id: 'flame.setGamma', args: [3] }], wiring({})),
        target(),
      )
      player.play()
      expect(player.audioNeeded()).toEqual({
        index: -1,
        name: 'audit-beat.wav',
      })
      dispose()
    })
  })

  it('says so once on screen, and marks its step', () => {
    // Outside the root that made it: effects run once a root has returned.
    const { player, dispose } = createRoot((dispose) => ({
      player: createSessionPlayer(audioTake, target()),
      dispose,
    }))
    render(() => {
      useAudioNeededToast(player)
      return (
        <>
          <AudioNeededStep player={player} index={2} />
          <AudioNeededStep player={player} index={3} />
        </>
      )
    })
    player.play()
    vi.advanceTimersByTime(20_000)
    player.seek(3)

    expect(showToast).toHaveBeenCalledOnce()
    expect(showToast).toHaveBeenCalledWith(
      'This take used audit-beat.wav. Load that file and replay to see the flame react.',
      expect.any(Number),
    )
    const marks = document.querySelectorAll('[data-replay-audio-needed]')
    expect([...marks].map((mark) => mark.textContent)).toEqual([
      'Not loaded audit-beat.wav',
    ])
    dispose()
  })
})
