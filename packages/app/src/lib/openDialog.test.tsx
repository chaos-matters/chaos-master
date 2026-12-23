// Pins who gets Escape when a dialog is open over a layer that closes on
// Escape too: the dialog. The layers listen on the page, so they hear the key
// wherever it was pressed, and each used to close along with the dialog.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { duelResult, showDuelResult } from '@/arcade/duelResult'
import { AudioReactivePanel } from '@/components/AudioReactivePanel/AudioReactivePanel'
import { AudioWiringModal } from '@/components/AudioWiringModal/AudioWiringModal'
import { DuelResultCard } from '@/components/Duel/DuelResultCard'
import { Modal } from '@/components/Modal/Modal'
import { SonificationPanel } from '@/components/SonificationPanel/SonificationPanel'
import { createTestFlame } from '@/webmcp/testUtils'
import type { DuelResult } from '@/arcade/duelResult'

const noop = () => {}
const escape = (target: Element = document.body) =>
  fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' })

const finishedDuel: DuelResult = {
  verdict: {
    winner: 'player',
    line: 'Your flame wins by 37.',
    playerScore: 342,
    rivalScore: 305,
    components: [],
  },
  reason: 'finished',
  playerName: 'Ember',
  rivalName: 'Cinder',
  winnerFlame: createTestFlame(),
  archetype: 'Chaotic Vortex',
  durationMs: 120_000,
  id: 'abc1234',
  savedTakes: 2,
}

/** Mounts a layer and says whether it has been closed. */
const layers: Record<string, () => () => boolean> = {
  'the audio panel': () => {
    const onClose = vi.fn()
    render(() => (
      <AudioReactivePanel
        onClose={onClose}
        audioBuffer={() => undefined}
        trackName={() => undefined}
        onAudioChange={noop}
        audioMapping={() => ({ preset: 'custom', mappings: [] })}
        onMappingChange={noop}
        audioEnabled={() => false}
        onEnabledChange={noop}
        audioSource={() => 'file'}
        onSourceChange={noop}
        onLiveAnalyzerChange={noop}
        liveAnalyzer={() => undefined}
        playbackPaused={() => true}
        onPausedChange={noop}
        playbackTime={() => 0}
        onSeek={noop}
        fileAnalyzer={() => undefined}
        analysisProgress={() => null}
        keepPlayingWhenClosed={() => false}
        onKeepPlayingChange={noop}
        transforms={[]}
      />
    ))
    return () => onClose.mock.calls.length > 0
  },
  'the sonification panel': () => {
    const onClose = vi.fn()
    render(() => (
      <SonificationPanel
        onClose={onClose}
        enabled={() => false}
        onEnabledChange={noop}
        config={() => ({
          model: 'orchestral',
          volume: 0.3,
          updateRate: 20,
          scale: 'pentatonicMajor',
          voiceCount: 8,
          harmonicDensity: 1,
          triggerRate: 4,
          spatialSpread: 0.7,
          reverbMix: 0.3,
        })}
        onConfigChange={noop}
        keepPlayingWhenClosed={() => false}
        onKeepPlayingChange={noop}
      />
    ))
    return () => onClose.mock.calls.length > 0
  },
  'the duel result card': () => {
    showDuelResult(finishedDuel)
    render(() => (
      <DuelResultCard
        result={finishedDuel}
        quality={0.95}
        adaptiveFilter
        stochasticFilter={false}
      />
    ))
    return () => duelResult() === undefined
  },
}

beforeEach(() => {
  // The wiring editor remembers its view; the test environment has no storage.
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: noop,
    removeItem: noop,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
})

describe('Escape under an open dialog', () => {
  it.each(Object.keys(layers))('leaves %s open', (name) => {
    const closed = layers[name]!()
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.setAttribute('open', '')

    // Not prevented either: closing the dialog is the browser's part.
    expect(escape(dialog)).toBe(true)
    expect(closed()).toBe(false)

    dialog.remove()
    escape()
    expect(closed()).toBe(true)
  })

  it('leaves the wiring editor open under the JSON it could not copy', async () => {
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    const onClose = vi.fn()
    render(() => (
      <Modal>
        <AudioWiringModal
          mappings={[]}
          presets={{}}
          transforms={[]}
          onMappingsChange={() => true}
          onClose={onClose}
        />
      </Modal>
    ))
    fireEvent.click(
      screen.getByTitle('Copy the current wiring to the clipboard as JSON'),
    )
    const box = await screen.findByRole('textbox', { name: 'Copy this JSON' })

    box.focus()
    escape(box)
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
    escape()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
