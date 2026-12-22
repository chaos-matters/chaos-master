// Pins that a replay's starting audio wiring is brought up to date on the flame
// it starts from: a session an older version saved names transforms by position
// only and holds plain exposure values, and the overlay steps wiring as stored.
import { createRoot } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import { createMockCommandContext, createTestFlame } from '@/webmcp/testUtils'
import { useWorkspaceReplay } from './useWorkspaceReplay'
import type { UseWorkspaceReplayParams } from './useWorkspaceReplay'
import type { AudioWiringSnapshot } from '@/flame/schema/audioWiring'

type Row = AudioWiringSnapshot['mapping']['mappings'][number]

/** `row` as the workspace stores it once a replay on `flame` has loaded it. */
function stored(row: Row, flame = createTestFlame()): Row {
  const setMapping = vi.fn<(mapping: AudioWiringSnapshot['mapping']) => void>()
  const params = {
    flameDescriptor: flame,
    cmdContext: createMockCommandContext(),
    audio: {
      setMapping,
      setEnabled: vi.fn(),
      setSource: vi.fn(),
      trackName: () => undefined,
      hasFileBuffer: () => false,
      hasLiveAnalyzer: () => false,
    },
    sonification: { loadSnapshot: vi.fn() },
  } as unknown as UseWorkspaceReplayParams
  const { replayTarget } = createRoot(() => useWorkspaceReplay(params))
  replayTarget.loadAudio?.({
    mapping: { preset: 'custom', mappings: [row] },
    enabled: false,
    source: 'file',
  })
  expect(setMapping).toHaveBeenCalledOnce()
  return setMapping.mock.calls[0]![0].mappings[0]!
}

describe("a replay's starting audio wiring", () => {
  it('gives a legacy row the keys of the transform at its position', () => {
    const { target } = stored({
      audioFeature: 'bass',
      target: {
        kind: 'variationWeight',
        transformIdx: 1,
        variationType: 'sinusoidalVar',
      },
      sensitivity: 1,
      range: [0, 1],
    })
    expect(target).toEqual({
      kind: 'variationWeight',
      transformIdx: 1,
      transformId: 't2',
      variationType: 'sinusoidalVar',
      variationId: 'v2',
    })
  })

  it('restates a saved exposure row on the flame the replay starts from', () => {
    const flame = createTestFlame()
    flame.renderSettings.exposure = -2
    const row = stored(
      {
        audioFeature: 'rms',
        target: { kind: 'renderSetting', param: 'exposure' },
        sensitivity: 1,
        range: [-2, -1],
      },
      flame,
    )
    expect(row).toMatchObject({ range: [1, 2.718], relative: true })
  })
})
