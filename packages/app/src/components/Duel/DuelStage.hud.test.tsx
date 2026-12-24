// The split screen's live scores are the verdict's scores, on the verdict's scale.
import { cleanup, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeDuelView, duelActive, startDuel, stopDuel } from '@/arcade/duel'
import { duelJudge, scoreSheetJudge } from '@/arcade/duelJudge'
import { clearDuelResult, showDuelResult } from '@/arcade/duelResult'
import { resetPilot } from '@/arcade/pilot'
import { createRenderedFlame } from '@/utils/renderedFlame'
import { createMockCommandContext, createTestFlame } from '@/webmcp/testUtils'
import { DuelStage } from './DuelStage'
import type { v2f } from 'typegpu/data'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

// The seats mount WebGPU canvases; the stub prints the score each seat is given,
// which is the number the viewer reads under each flame.
vi.mock('./SeatView', () => ({
  SeatView: (props: { side: string; score: number }) => (
    <output data-testid={`seat-${props.side}`}>{props.score}</output>
  ),
}))

// The card draws a still of the winner on the GPU; the scores under test are the
// seats' own, behind it.
vi.mock('./DuelResultCard', () => ({
  DuelResultCard: () => <p>The result</p>,
}))

function brighter(flame: FlameDescriptor): FlameDescriptor {
  return {
    ...flame,
    renderSettings: { ...flame.renderSettings, exposure: 1.5 },
  }
}

describe('DuelStage live score', () => {
  afterEach(() => {
    cleanup()
    if (duelActive()) stopDuel()
    clearDuelResult()
    closeDuelView()
    resetPilot()
  })

  /** A running duel of two different flames, on the stage. */
  function mountDuel() {
    const player = brighter(createTestFlame())
    const rival = createTestFlame()
    startDuel({
      rivalFlame: rival,
      playerFlame: player,
      durationMs: 60_000,
      recording: 'none',
      now: 0,
    })
    render(() => {
      const playerFlame = createRenderedFlame(
        () => player,
        () => undefined,
      )
      return (
        <DuelStage
          ctx={createMockCommandContext()}
          playerFlame={playerFlame}
          playerZoom={createSignal(1)}
          playerPosition={createSignal({ x: 0, y: 0 } as unknown as v2f)}
          playerCamera3D={{} as never}
          quality={1}
          adaptiveFilter={false}
          stochasticFilter={false}
          sidebarWidthRem={() => 0}
        />
      )
    })

    return { player, rival, expected: duelJudge.judge(player, rival) }
  }

  const shownScores = () =>
    ['seat-player', 'seat-rival'].map((id) =>
      Number(screen.getByTestId(id).textContent),
    )

  it('shows the verdict judge, so the HUD and the result card agree', () => {
    const { player, rival, expected } = mountDuel()
    // The fixture must tell the two judges apart, or the test proves nothing.
    expect(scoreSheetJudge.judge(player, rival).playerScore).not.toBe(
      expected.playerScore,
    )
    expect(shownScores()).toEqual([expected.playerScore, expected.rivalScore])
  })

  it('keeps both scores when the duel ends, and shows the ones on the card', () => {
    const { player, expected } = mountDuel()
    expect(expected.playerScore).toBeGreaterThan(0)
    expect(expected.rivalScore).toBeGreaterThan(0)

    // The clock ran out; the takes are still being saved and no card is up.
    stopDuel()
    expect(shownScores()).toEqual([expected.playerScore, expected.rivalScore])

    const verdict = { ...expected, playerScore: 512, rivalScore: 305 }
    showDuelResult({
      verdict,
      reason: 'finished',
      playerName: 'You',
      rivalName: 'The agent',
      winnerFlame: player,
      archetype: 'Resonance',
      durationMs: 60_000,
      id: 'abcdef0',
      savedTakes: 0,
    })
    expect(screen.getByText('The result')).toBeInstanceOf(HTMLElement)
    expect(shownScores()).toEqual([512, 305])
  })
})
