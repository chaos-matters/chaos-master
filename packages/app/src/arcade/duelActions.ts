import { generateDefaults } from '@/commands/builtins/generate'
import { executeCommand } from '@/commands/registry'
import { DEFAULT_SEAT } from '@/seats/seatId'
import { deepClone } from '@/utils/clone'
import { getWebMcpContext, setWebMcpContext, setWebMcpTarget, } from '@/webmcp/contextBridge'
import { calculateFlameStats } from '@/webmcp/tools/scoreFlame'
import { closeDuelView, duel, duelActive, duelShowing, runningDuel, startDuel, stopDuel, } from './duel'
import { duelJudge } from './duelJudge'
import { clearDuelResult, duelResult, newDuelId, showDuelResult, } from './duelResult'
import { qualityRank } from './guard'
import { announceFailure, markSessionFailed } from './interruptedSession'
import { clearNarration } from './narration'
import { agentDriving, appendPilotLog, drivingState, endPilot, notePilotSaveResult, startPilot, } from './pilot'
import { ALWAYS_ALLOWED, DUEL_ALLOWED, DUEL_STEP_BUDGET } from './topics'
import type { DuelVerdict } from './duelJudge'
import type { InterruptedSession } from './interruptedSession'
import type { PilotEndReason } from './pilot'
import type { DuelOpponent, DuelStartFrom } from './types'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

export type { DuelOpponent, DuelStartFrom }

/**
 * The one way a duel starts, whoever is in the other seat.
 *
 * Shared with the tool rather than reimplemented beside it: the 3D refusal,
 * the mirrored rival flame, the recorder hand-off and the clock that ends the
 * thing are exactly the parts a second entry point would drift on, and a solo
 * duel that drifts is worthless for inspecting the real one.
 */
export function beginDuel(
  ctx: CommandContext,
  opts: {
    seconds: number
    rivalFrom?: 'mirror' | 'blank'
    startFrom?: DuelStartFrom
    opponent: DuelOpponent
  },
): { ok: true; seconds: number; allowed: string[] } | { error: string } {
  if (agentDriving()) {
    return {
      error: 'An Arcade session is already active. Finish or stop it first.',
    }
  }
  if (duelActive()) return { error: 'A duel is already running.' }
  // A result card left on screen is not a running duel, but its seat is still
  // alive; starting over takes the old screen down first, the card with it.
  // Closing only the view left the card up over the new duel, covering its
  // End button.
  if (duelShowing() || duelResult()) clearDuelResult()
  // Through the registry, so the replacement is one recorded step the viewer
  // can undo — and so the duel's own take begins from a state that exists.
  if (opts.startFrom === 'random-2d' || opts.startFrom === 'random-3d') {
    // The whole config, not `{ dimensions }`: a partial one fails every check
    // in `asGenerateConfig` and falls back to the flame's current dimension
    // without saying so, which is the opposite of what was asked for.
    executeCommand(
      'flame.randomize',
      ctx,
      undefined,
      generateDefaults(opts.startFrom === 'random-3d' ? 3 : 2),
    )
  }
  // 2D and 3D both. The seats bind whichever camera the flame asks for, and
  // the rival is a mirror of the player, so the two halves are always the same
  // dimension — there is nothing to reconcile.
  const playerFlame = ctx.flameDescriptor()
  const solo = opts.opponent === 'none'
  const rivalFlame = deepClone(playerFlame)
  if (opts.rivalFrom === 'blank') {
    rivalFlame.transforms = {}
  }
  const started = startDuel({
    rivalFlame,
    playerFlame,
    durationMs: opts.seconds * 1000,
    // The toggle lives in the recorder UI; both by default, which is what a
    // duel worth replaying needs. A solo duel records neither side: it is an
    // inspection pass, and it should not leave takes in the library.
    recording: solo ? 'none' : 'both',
    // Through the workspace's own facade, so the viewer's duel take begins
    // with the same snapshot a take they started themselves would.
    startPlayer: (now) => ctx.recorder?.start(now) ?? { ok: true },
    // The clock is what ends a duel; the agent cannot. Resolve the context
    // when it fires rather than capturing it, so a workspace that remounted
    // mid-duel still ends on the live one.
    onExpire: () => {
      const player = getWebMcpContext('player')
      if (player) void finishDuel(player, 'finished')
    },
  })
  if (!started.ok) return { error: started.error }
  const allowed = [...DUEL_ALLOWED, ...ALWAYS_ALLOWED]
  if (!solo) {
    const pilotResult = startPilot({
      mode: 'duel',
      title: 'Duelling you',
      stepBudget: DUEL_STEP_BUDGET,
      allowed,
      qualityRankAtStart: qualityRank(ctx.arcade?.qualityPreset() ?? 'mid'),
      seatId: 'rival',
      lock: 'seat',
    })
    if (!pilotResult.ok) {
      stopDuel()
      return { error: pilotResult.error }
    }
    // The rival's context becomes what every tool reads, so execute_command,
    // get_flame and the rest act on the agent's flame with no per-tool change.
    // Solo leaves the bridge on the player: there is no agent to point at the
    // other seat, and moving it would aim a stray tool call at a flame nobody
    // is playing.
    setWebMcpContext(started.rival.ctx, 'rival')
    setWebMcpTarget('rival')
  }
  clearNarration()
  ctx.arcade?.closeHub()
  return { ok: true, seconds: opts.seconds, allowed }
}

export type DuelOutcome = {
  ok: true
  title: string
  winner: DuelVerdict['winner']
  verdict: string
  playerScore: number
  rivalScore: number
  savedTakes: number
}

async function saveDuelRecordedTakes(
  recorder: CommandContext['recorder'],
  sessions: ReturnType<typeof stopDuel>,
  title: string,
): Promise<number> {
  let saved = 0
  let attempted = 0
  const takes = [
    [`Duel: ${title} — your flame`, sessions.player],
    [`Duel: ${title} — the agent's flame`, sessions.rival],
  ] as const

  for (const [name, session] of takes) {
    if (!session) continue
    attempted++
    try {
      await recorder?.save(session, name)
      saved++
    } catch (error) {
      console.warn('[arcade] could not save a duel take', error)
      appendPilotLog('error', `Could not save "${name}" to the library`)
    }
  }
  if (attempted > 0) notePilotSaveResult(saved === attempted)
  return saved
}

function presentDuelResult(params: {
  readonly verdict: DuelVerdict
  readonly reason: PilotEndReason
  readonly playerFlame: FlameDescriptor
  readonly rivalNameFallback?: string
  readonly winnerFlame: FlameDescriptor
  readonly durationMs: number
  readonly savedTakes: number
}): void {
  const {
    verdict,
    reason,
    playerFlame,
    rivalNameFallback,
    winnerFlame,
    durationMs,
    savedTakes,
  } = params

  showDuelResult({
    verdict,
    reason,
    playerName: playerFlame.metadata?.name?.trim() || 'You',
    rivalName: rivalNameFallback?.trim() || 'The agent',
    winnerFlame,
    archetype: calculateFlameStats(winnerFlame).type,
    durationMs,
    id: newDuelId(),
    savedTakes,
  })
}

/**
 * The one way a duel ends — the End button, the clock, Escape twice, and the
 * end tool all come through here.
 *
 * `finishPilot` is not enough on its own: it ends the *pilot* and leaves
 * `duel()` running, which strands the stage, leaks the rival seat and throws
 * away the rival's take. So a duel gets its own ending, and it is this one.
 *
 * Order is load-bearing. `stopDuel()` runs before anything that can throw and
 * before `endPilot`, because the rival seat must still be alive to hand over
 * its recorded session; and the library write happens last, so a library that
 * refuses the write cannot leave the viewer trapped on a stage with no exit.
 */
export async function finishDuel(
  ctx: CommandContext,
  reason: PilotEndReason,
  opts: {
    title?: string
    summary?: string
    /**
     * Take the split screen down as the duel ends, with no result card. For
     * an ending the stage itself cannot survive: the card renders a still of
     * the winner on the same GPU that just failed.
     */
    closeView?: boolean
  } = {},
): Promise<DuelOutcome | { error: string }> {
  const state = runningDuel()
  if (!state) return { error: 'No duel is running.' }
  const title =
    (opts.title ?? state.ready?.title ?? '').trim().slice(0, 80) || 'Duel'
  const summary = opts.summary ?? state.ready?.summary
  const playerFlame = ctx.flameDescriptor()
  const rivalFlame = state.rival.flame()
  const verdict = duelJudge.judge(playerFlame, rivalFlame)
  const winnerFlame = verdict.winner === 'rival' ? rivalFlame : playerFlame
  const sessions = stopDuel()
  clearNarration()
  // The tools follow the bridge target; leaving it on the rival seat would
  // point every later call at a context whose root has just been disposed.
  setWebMcpTarget(DEFAULT_SEAT)
  const playerName = `Duel: ${title} — your flame`
  endPilot(reason, {
    title,
    summary: summary?.slice(0, 400),
    sessionName: sessions.player ? playerName : undefined,
    session: sessions.player,
  })
  if (opts.closeView) closeDuelView()
  const saved = await saveDuelRecordedTakes(ctx.recorder, sessions, title)
  // The save takes time, and in it the agent can start a rematch or the
  // viewer can close the stage. The card belongs to this duel's result
  // screen only; over a newer duel it would hide the End button, and
  // dismissing it would close that duel.
  const now = duel()
  if (now.phase === 'result' && now.rival === state.rival) {
    presentDuelResult({
      verdict,
      reason,
      playerFlame,
      rivalNameFallback: state.ready?.title,
      winnerFlame,
      durationMs: state.durationMs,
      savedTakes: saved,
    })
  }
  return {
    ok: true,
    title,
    winner: verdict.winner,
    verdict: verdict.line,
    playerScore: verdict.playerScore,
    rivalScore: verdict.rivalScore,
    savedTakes: saved,
  }
}

/**
 * A duel seat's renderer threw — a GPU buffer that could not be allocated or
 * written, a pipeline that could not be built — so the duel is over.
 *
 * Without this the error climbed to the app's own boundary and replaced the
 * whole editor with the crash screen, for a failure in a surface that exists
 * only for the duel. The split screen is taken down rather than left up with
 * a hole in it, which also gives the GPU back its memory; the takes are still
 * stopped and saved the way any ending saves them.
 *
 * The agent is held exactly as after a reload (`markSessionFailed`): the
 * bridge target is back on the viewer's seat, and an agent that still thinks
 * it is duelling would otherwise edit the viewer's flame with its next call.
 */
export async function endDuelOnRenderFailure(
  ctx: CommandContext,
  side: 'player' | 'rival',
  error: unknown,
): Promise<void> {
  console.error(
    `[arcade] the ${side} seat could not render; ending the duel`,
    error,
  )
  await endFailedDuel(ctx, 'render')
}

/** The same ending for a split screen whose code did not load. */
export async function endDuelOnLoadFailure(
  ctx: CommandContext,
  error: unknown,
): Promise<void> {
  console.error('[arcade] the duel could not load; ending it', error)
  await endFailedDuel(ctx, 'load')
}

async function endFailedDuel(
  ctx: CommandContext,
  cause: 'render' | 'load',
): Promise<void> {
  const driving = drivingState()
  const agentDuel = driving?.mode === 'duel' ? driving : undefined
  const session: InterruptedSession = {
    mode: 'duel',
    title: agentDuel?.title ?? 'Duel',
    cause,
  }
  if (!runningDuel()) {
    // Under the result card: the duel is already over and its takes saved.
    // Only the screen has to go.
    if (duelShowing()) {
      clearDuelResult()
      closeDuelView()
      announceFailure(session)
    }
    return
  }
  // `finishDuel` ends the agent's turn before its first await: while an agent
  // drives, toasts are muted. What it then waits for is the save, and in it no
  // tool call may reach the viewer's flame unannounced.
  const ended = finishDuel(ctx, 'error', { closeView: true })
  if (agentDuel) markSessionFailed(session)
  else announceFailure(session)
  await ended
}
