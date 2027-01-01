/**
 * Closing the Audio Reactive panel (X) while Live Preview is on must drop the
 * render-time modulation overlay so the flame returns to its authored look,
 * instead of leaving it frozen in its last modulated state with nothing on
 * screen saying why. Pausing while the panel stays open keeps the last look on
 * purpose, and every mode where music plays with the panel hidden on purpose
 * (Keep playing when closed, Show mode, Arcade Beats) keeps modulating.
 */
import { createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFlameXml } from '@/flame/flameXml'
import { deepClone } from './clone'
import { createRenderedFlame } from './renderedFlame'
import { createHiddenAudioPolicy, useAudioReactive } from './useAudioReactive'
import type { AudioAnalyzer, AudioTargetValue } from './audioAnalysis'
import type { AudioMapping } from './audioMappingTypes'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

const storage = new Map<string, string>()
vi.mock('@/utils/storage', () => ({
  safeGetItem: (key: string) => storage.get(key) ?? null,
  safeSetItem: (key: string, value: string) => {
    storage.set(key, value)
    return true
  },
  safeRemoveItem: (key: string) => {
    storage.delete(key)
  },
}))

const AUTHORED_VIBRANCY = 0.2
const parsed = parseFlameXml(`<?xml version="1.0" encoding="UTF-8"?>
<flame name="Authored" version="Apophysis 7X" size="800 600"
       center="0 0" scale="200" oversample="1" filter="0.5"
       quality="100" background="0 0 0" brightness="4" gamma="2.2">
  <xform weight="1" color="0" linear="1" coefs="1 0 0 1 0 0"/>
</flame>`)

const authoredFlame: FlameDescriptor = {
  ...parsed,
  renderSettings: { ...parsed.renderSettings, vibrancy: AUTHORED_VIBRANCY },
}

const MAPPING: AudioMapping = {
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

let audioClock = 0
class FakeAudioContext {
  readonly destination = {}
  get currentTime() {
    return audioClock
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
  suspend() {
    return Promise.resolve()
  }
  resume() {
    return Promise.resolve()
  }
  close() {
    return Promise.resolve()
  }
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

const buffer = { duration: 10 } as AudioBuffer

function mountFileAudioWorkspace(initialPanelVisible = true) {
  let dispose = () => {}
  const [flameDescriptor] = createStore<FlameDescriptor>(
    deepClone(authoredFlame),
  )
  const [panelVisible, setPanelVisible] = createSignal(initialPanelVisible)
  const [keepPlayingWhenClosed, setKeepPlayingWhenClosed] = createSignal(false)
  const [audioEnabled, setAudioEnabled] = createSignal(true)
  const [playbackPaused, setPlaybackPaused] = createSignal(false)
  const [replaySuspended, setReplaySuspended] = createSignal(false)
  const [audioModulation, setAudioModulation] = createSignal<
    AudioTargetValue[] | undefined
  >(undefined)

  let renderedFlame!: ReturnType<typeof createRenderedFlame>
  const audible = () => panelVisible() || keepPlayingWhenClosed()

  createRoot((rootDispose) => {
    dispose = rootDispose
    const modulationSuspended = createHiddenAudioPolicy({
      audible,
      playbackPaused,
      setPlaybackPaused,
      replaySuspended,
    })
    useAudioReactive(
      audioEnabled,
      () => buffer,
      () => MAPPING,
      setAudioModulation,
      () => undefined,
      () => 'file',
      playbackPaused,
      () => null,
      () => {},
      () => analyzer,
      modulationSuspended,
      () => flameDescriptor,
    )
    renderedFlame = createRenderedFlame(() => flameDescriptor, audioModulation)
  })

  const tick = (steps = 5) => {
    for (let i = 0; i < steps; i++) {
      audioClock += 1 / 30
      vi.advanceTimersByTime(34)
    }
  }

  return {
    setPanelVisible,
    setKeepPlayingWhenClosed,
    setAudioEnabled,
    playbackPaused,
    setPlaybackPaused,
    setReplaySuspended,
    vibrancy: () => renderedFlame().renderSettings.vibrancy,
    overlay: () => audioModulation(),
    tick,
    dispose,
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  storage.clear()
  audioClock = 0
})

describe('closing the Audio Reactive panel while Live Preview is on', () => {
  it('pauses playback and drops the overlay back to the authored flame', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const w = mountFileAudioWorkspace(true)
    await Promise.resolve()

    w.tick(10)
    expect(w.vibrancy()).toBeGreaterThan(AUTHORED_VIBRANCY + 0.05)

    // Close the panel (X) with "Keep playing when closed" off.
    w.setPanelVisible(false)
    w.tick(2)

    expect(w.playbackPaused()).toBe(true)
    expect(w.overlay()).toBeUndefined()
    expect(w.vibrancy()).toBe(AUTHORED_VIBRANCY)
    w.dispose()
  })

  it('keeps the last modulated look on purpose when paused while the panel stays open', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const w = mountFileAudioWorkspace(true)
    await Promise.resolve()

    w.tick(10)
    const pausedLook = w.vibrancy()
    expect(pausedLook).toBeGreaterThan(AUTHORED_VIBRANCY + 0.05)

    w.setPlaybackPaused(true)
    w.tick(5)

    expect(w.overlay()).toBeDefined()
    expect(w.vibrancy()).toBeCloseTo(pausedLook, 9)

    // Closing the panel after pausing still drops the hidden overlay.
    w.setPanelVisible(false)
    w.tick(2)

    expect(w.overlay()).toBeUndefined()
    expect(w.vibrancy()).toBe(AUTHORED_VIBRANCY)
    w.dispose()
  })

  it('keeps playing and modulating when "Keep playing when closed" is enabled', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const w = mountFileAudioWorkspace(true)
    await Promise.resolve()

    w.setKeepPlayingWhenClosed(true)
    w.tick(5)
    const beforeClose = w.vibrancy()

    w.setPanelVisible(false)
    w.tick(5)

    expect(w.playbackPaused()).toBe(false)
    expect(w.overlay()).toBeDefined()
    expect(w.vibrancy()).toBeGreaterThan(beforeClose)
    w.dispose()
  })

  it('keeps modulating when playback is started with the panel closed (Arcade Beats)', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    // Panel starts closed and keepPlayingWhenClosed is off; Beats mode starts
    // playback directly via loadBundledTrack -> setPlaybackPaused(false).
    const w = mountFileAudioWorkspace(false)
    await Promise.resolve()

    w.setPlaybackPaused(false)
    w.tick(10)

    expect(w.playbackPaused()).toBe(false)
    expect(w.overlay()).toBeDefined()
    expect(w.vibrancy()).toBeGreaterThan(AUTHORED_VIBRANCY + 0.05)
    w.dispose()
  })

  it('stays clean when the panel reopens paused, then resumes modulating on Play', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const w = mountFileAudioWorkspace(true)
    await Promise.resolve()

    w.tick(10)
    expect(w.vibrancy()).toBeGreaterThan(AUTHORED_VIBRANCY + 0.05)

    w.setPanelVisible(false)
    w.tick(2)
    expect(w.vibrancy()).toBe(AUTHORED_VIBRANCY)

    // Reopening the panel leaves playback paused on the clean authored flame.
    w.setPanelVisible(true)
    w.tick(5)
    expect(w.playbackPaused()).toBe(true)
    expect(w.overlay()).toBeUndefined()
    expect(w.vibrancy()).toBe(AUTHORED_VIBRANCY)

    // Pressing Play resumes modulation cleanly from the authored flame.
    w.setPlaybackPaused(false)
    w.tick(5)
    expect(w.overlay()).toBeDefined()
    expect(w.vibrancy()).toBeGreaterThan(AUTHORED_VIBRANCY)
    w.dispose()
  })
})
