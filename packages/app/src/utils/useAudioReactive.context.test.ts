// Pins the file transport's AudioContext against release scan M6: Chrome
// rejects a pending resume() with "AudioContext is closed." when the context
// closes under it, and the hook let that reach the page as an uncaught error
// whenever Beats turned audio on while its track was starting.
import { createRoot, createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAudioReactive } from './useAudioReactive'
import type { AudioAnalyzer } from './audioAnalysis'
import type { AudioMapping } from '@/components/AudioReactivePanel/AudioReactivePanel'

vi.mock('@/utils/storage', () => ({
  safeGetItem: () => null,
  safeSetItem: () => true,
  safeRemoveItem: () => undefined,
}))

const mapping: AudioMapping = {
  preset: 'custom',
  mappings: [
    {
      audioFeature: 'bass',
      target: { kind: 'renderSetting', param: 'vibrancy' },
      sensitivity: 1,
      range: [0.5, 1.5],
    },
  ],
}

const analyzer: AudioAnalyzer = {
  totalFrames: 300,
  duration: 10,
  sampleRate: 48_000,
  getFrameData: () => ({
    bands: [0, 0.5, 0, 0, 0, 0, 0, 0],
    rms: 0.25,
    centroid: 0,
    flatness: 0,
    onsetStrength: 0,
    isBeat: false,
  }),
}

/** Transitions the test settles by hand, across every context. */
let unsettled: (() => void)[] = []
const settleTransitions = () => {
  const now = unsettled
  unsettled = []
  now.forEach((settle) => {
    settle()
  })
}

/** Chrome's behaviour that matters here: suspend() and resume() settle
 *  later, and close() counts the transitions it cuts off. */
class ChromeLikeAudioContext {
  static made: ChromeLikeAudioContext[] = []
  state: 'running' | 'suspended' | 'closed' = 'running'
  currentTime = 0
  destination = {}
  pending = 0
  /** Transitions still pending when close() was called on this context. */
  cutOff = 0
  constructor() {
    ChromeLikeAudioContext.made.push(this)
  }
  private transition(to: 'running' | 'suspended') {
    this.pending++
    return new Promise<void>((resolve) => {
      unsettled.push(() => {
        this.pending--
        if (this.state !== 'closed') this.state = to
        resolve()
      })
    })
  }
  resume() {
    return this.transition('running')
  }
  suspend() {
    return this.transition('suspended')
  }
  close() {
    this.cutOff += this.pending
    this.state = 'closed'
    return Promise.resolve()
  }
  createBufferSource() {
    return {
      buffer: null as unknown,
      loop: false,
      connect: () => {},
      disconnect: () => {},
      start: () => {},
      stop: () => {},
    }
  }
}

function mount() {
  const [enabled, setEnabled] = createSignal(false)
  const [track, setTrack] = createSignal<AudioBuffer | undefined>({
    duration: 10,
  } as AudioBuffer)
  const [paused, setPaused] = createSignal(true)
  const [fileAnalyzer, setFileAnalyzer] = createSignal<AudioAnalyzer>()
  let dispose = () => {}
  createRoot((rootDispose) => {
    dispose = rootDispose
    useAudioReactive(
      enabled,
      track,
      () => mapping,
      () => {},
      () => undefined,
      () => 'file',
      paused,
      () => null,
      () => {},
      fileAnalyzer,
    )
  })
  return { setEnabled, setTrack, setPaused, setFileAnalyzer, dispose }
}

describe('the file transport context', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    ChromeLikeAudioContext.made = []
    unsettled = []
  })

  it('outlives turning audio on and the analysis landing, as Beats does both', async () => {
    vi.stubGlobal('AudioContext', ChromeLikeAudioContext)
    const audio = mount()
    await Promise.resolve()
    // The track loads while the panel is hidden, so paused; Beats then plays
    // it, turns audio on and the analysis lands, before the resume settles.
    audio.setPaused(false)
    audio.setEnabled(true)
    audio.setFileAnalyzer(analyzer)
    expect(ChromeLikeAudioContext.made).toHaveLength(1)
    expect(ChromeLikeAudioContext.made[0]!.state).not.toBe('closed')
    settleTransitions()
    await Promise.resolve()
    audio.dispose()
  })

  it('closes a context only once its pending resume has settled', async () => {
    vi.stubGlobal('AudioContext', ChromeLikeAudioContext)
    const audio = mount()
    await Promise.resolve()
    audio.setPaused(false)
    // A new track, then Clear, while the first context is still resuming.
    audio.setTrack({ duration: 20 } as AudioBuffer)
    audio.setTrack(undefined)
    const [first, second] = ChromeLikeAudioContext.made
    expect(first!.state).not.toBe('closed')
    for (let i = 0; i < 4; i++) {
      settleTransitions()
      await Promise.resolve()
      await Promise.resolve()
    }
    expect(first!.state).toBe('closed')
    expect(second!.state).toBe('closed')
    expect(ChromeLikeAudioContext.made.map((c) => c.cutOff)).toEqual([0, 0])
    audio.dispose()
  })
})
