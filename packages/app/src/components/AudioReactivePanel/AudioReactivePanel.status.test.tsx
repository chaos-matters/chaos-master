// The audio panel's status bar and track row name the loaded track by the
// workspace's own name for it, so a panel mounted with a track already loaded
// (reopened, or after Beats mode loaded one) names it, and each fact in the
// bar says what it is.
import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioReactivePanel } from './AudioReactivePanel'

vi.mock('@/utils/storage', () => ({
  safeGetItem: () => null,
  safeSetItem: () => true,
  safeRemoveItem: () => undefined,
}))

function renderPanel(buffer?: AudioBuffer, trackName?: string) {
  const none = () => undefined
  const ignore = () => undefined
  render(() => (
    <AudioReactivePanel
      onClose={ignore}
      audioBuffer={() => buffer}
      trackName={() => trackName}
      onAudioChange={ignore}
      audioMapping={() => ({ preset: 'custom', mappings: [] })}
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
}

/** The status bar's facts, as read in order. */
function statusBar() {
  const bar = screen.getByTitle('Flame being driven').parentElement!
  return [...bar.children].map((item) => item.textContent)
}

describe('AudioReactivePanel status bar', () => {
  afterEach(() => {
    cleanup()
  })

  it('names a track loaded before the panel mounted', () => {
    renderPanel(
      { duration: 12, sampleRate: 44100 } as AudioBuffer,
      'Ember Drift',
    )
    expect(statusBar()).toEqual([
      'FlameUntitled',
      'TrackEmber Drift',
      '0:12 · 44 kHz',
      '0 mappings',
    ])
    // The track row above the waveform as well.
    expect(screen.getAllByText('Ember Drift')).toHaveLength(2)
    expect(screen.queryByText('Audio Track')).toBeNull()
  })

  it('says there is no track while none is loaded', () => {
    renderPanel()
    expect(statusBar()).toEqual(['FlameUntitled', 'TrackNone', '0 mappings'])
  })
})
