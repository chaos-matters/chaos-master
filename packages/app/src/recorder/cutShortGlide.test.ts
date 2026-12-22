// An agent's glide, cut short by a person, in a running take.
//
// The person's edit stops the glide on the frame on screen and the undo entry
// the glide was presenting is amended to end there. The take has to say the
// same, or its replay ends on the glide's target: measured in the editor
// before this was fixed, gamma 6 in the replay against 2.437 in the document.
// The world below is the workspace's flame document with MainWorkspace's own
// wiring: its history hooks, its glide runtime and its `amendDocumentEntry`.
import 'fake-indexeddb/auto'
import '@/commands/builtins'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { examples } from '@/flame/examples'
import { createGlideRuntime, setGlideRuntime, settleGlideBeforeTimeTravel, yieldGlideToDocumentWrite, } from '@/flame/glide/runtime'
import { DEFAULT_SEAT } from '@/seats/seatId'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { clearWebMcpContext, setWebMcpContext } from '@/webmcp/contextBridge'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { executeCommandTool } from '@/webmcp/tools/executeCommand'
import { glideEntryHooks } from './cutShortGlide'
import { discardPersonTake, startPersonTake } from './personTake'
import { cancelSessionRecording, lastFinishedSession, notePreviewStarted, recorderStream, reportDocumentWrite, startSessionRecording, stopSessionRecording, } from './recorder'
import { snapshotOriginForCommand } from './snapshotOrigin'
import { replaySessionHeadless } from './synthesize/replaySandbox'
import type { RecordedSession } from './schema'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

const PALETTE_STASH = { transform_one: { x: 0.25, y: -0.5 } }

function workspace(start: FlameDescriptor = examples.example1) {
  const [flame, setFlameDescriptor, history] = createStoreHistory(
    createStore<FlameDescriptor>(deepClone(start)),
    {
      journal: true,
      onEntryPushed: reportDocumentWrite,
      onPreviewStarted: () => {
        yieldGlideToDocumentWrite()
        notePreviewStarted()
      },
      onBeforeDocumentWrite: yieldGlideToDocumentWrite,
      onBeforeTimeTravel: settleGlideBeforeTimeTravel,
    },
  )
  let time = 0
  let pending: ((time: number) => void)[] = []
  const runtime = createGlideRuntime({
    readFlame: () => deepClone(flame),
    writeFlame: (next) => {
      history.replaceSilently(next)
    },
    ...glideEntryHooks(history, flame, () => PALETTE_STASH),
    now: () => time,
    requestFrame: (callback) => {
      pending.push(callback)
      return pending.length
    },
    cancelFrame: () => {
      pending = []
    },
  })
  setGlideRuntime(runtime)
  const ctx: CommandContext = {
    ...createMockCommandContext(),
    flameDescriptor: () => flame,
    setFlameDescriptor,
    paletteRestoreColors: () => PALETTE_STASH,
    history: {
      undo: history.undo,
      redo: history.redo,
      peekUndoTarget: () =>
        history.hasUndo()
          ? { system: 'flame', seq: history.peekUndoSeq() }
          : undefined,
      peekRedoTarget: () =>
        history.hasRedo()
          ? { system: 'flame', seq: history.peekRedoSeq() }
          : undefined,
    },
  }
  setWebMcpContext(ctx)
  return {
    flame,
    history,
    runtime,
    ctx,
    advance: (ms: number) => {
      time += ms
      const due = pending
      pending = []
      for (const callback of due) callback(time)
    },
    /** What an agent sends: a command with a glide, not awaited. */
    agent: (commandId: string, args: unknown[] = [], glideMs = 3000) =>
      Promise.resolve(
        executeCommandTool.execute({ commandId, args, glideMs }, {}),
      ),
    /** A person's slider drag: one gesture, one step, one undo entry. */
    drag: (path: string, value: number) => {
      history.startPreview(`Edit ${path}`)
      executeCommand('flame.setRenderSetting', ctx, path, value)
      history.commit()
    },
  }
}

function stopTake(): RecordedSession {
  const session = stopSessionRecording()
  if (!session) throw new Error('no take was running')
  return session
}

const live = (world: ReturnType<typeof workspace>) => deepClone(world.flame)

afterEach(() => {
  discardPersonTake()
  cancelSessionRecording()
  recorderStream('rival').cancel()
  clearWebMcpContext()
  setGlideRuntime(undefined)
})

describe('a person edits during an agent glide', () => {
  it('replays to the flame the document kept, with the step saying what the agent did', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    expect(world.runtime.isGliding()).toBe(true)
    const halfway = world.flame.renderSettings.gamma
    world.drag('vibrancy', 0.85)
    expect(world.runtime.isGliding()).toBe(false)
    world.advance(4000)
    await call
    const session = stopTake()

    expect(world.flame.renderSettings.gamma).toBe(halfway)
    expect(world.flame.renderSettings.gamma).not.toBe(6)
    expect(session.actions.map((a) => [a.id, a.label])).toEqual([
      ['flame.load', 'Set gamma to 6'],
      ['flame.setRenderSetting', 'Set vibrancy to 0.85'],
    ])
    expect(session.actions[0]?.focus).toBe('param:gamma')
    expect(session.actions[0]?.args[2]).toEqual(PALETTE_STASH)
    expect(session.unnamedWriteCount).toBe(0)
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })

  it('keeps a Mutate step a Mutate, on the flame it stopped at', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    const call = world.agent('flame.mutate')
    world.advance(1000)
    world.drag('vibrancy', 0.85)
    await call
    const session = stopTake()

    expect(
      session.actions.map((a) => [
        a.id,
        snapshotOriginForCommand(a.id, a.args)?.kind,
        a.label,
      ]),
    ).toEqual([
      ['flame.load', 'flame.mutate', 'Mutate Flame'],
      ['flame.setRenderSetting', undefined, 'Set vibrancy to 0.85'],
    ])
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })

  it('stops a glide into another flame where it is', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    const call = world.agent('glide.toFlame', [deepClone(examples.example2)])
    world.advance(1000)
    expect(world.runtime.isGliding()).toBe(true)
    world.drag('vibrancy', 0.85)
    await call
    const session = stopTake()

    expect(session.actions.map((a) => [a.id, a.label])).toEqual([
      ['flame.load', 'Glide into another flame over 3000ms'],
      ['flame.setRenderSetting', 'Set vibrancy to 0.85'],
    ])
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })

  it('a discrete edit cuts the glide short as a drag does', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    executeCommand('flame.setRenderSetting', world.ctx, 'contrast', 1.4)
    await call
    const session = stopTake()

    expect(session.actions.map((a) => a.id)).toEqual([
      'flame.load',
      'flame.setRenderSetting',
    ])
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })
})

describe('a glide that ends without a person', () => {
  it('lands for the next agent command, and two Mutates stay two steps', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    const first = world.agent('flame.mutate')
    world.advance(1000)
    const target = deepClone(world.runtime.activePlan()!.settle)
    const second = world.agent('flame.mutate')
    world.advance(4000)
    await Promise.all([first, second])
    const session = stopTake()

    expect(session.actions.map((a) => [a.id, a.label])).toEqual([
      ['flame.load', 'Mutate Flame'],
      ['flame.load', 'Mutate Flame'],
    ])
    // The first step holds the flame its glide landed on.
    expect(session.actions[0]?.args[0]).toEqual(target)
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })

  it('lands before an undo, and the take follows the undo', async () => {
    const world = workspace()
    const before = live(world)
    startSessionRecording(world.flame)
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    executeCommand('history.undo', world.ctx)
    await call
    const session = stopTake()

    expect(live(world)).toEqual(before)
    expect(session.actions.map((a) => [a.id, a.label])).toEqual([
      ['flame.setRenderSetting', 'Set gamma to 6'],
      ['flame.load', 'Undo'],
    ])
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })
})

describe('outside a person take', () => {
  it('with no take running, a cut-short glide leaves the last take as it was', async () => {
    const world = workspace()
    startSessionRecording(world.flame)
    executeCommand('flame.setRenderSetting', world.ctx, 'contrast', 1.4)
    const finished = stopTake()
    const asStopped = deepClone(finished)
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    world.drag('vibrancy', 0.85)
    await call

    expect(world.history.hasUndo()).toBe(true)
    expect(recorderStream(DEFAULT_SEAT).isRecording()).toBe(false)
    // The agent's edit detached the finished take from the document, as any
    // edit does, and nothing rewrote the take itself.
    expect(lastFinishedSession()).toBeUndefined()
    expect(finished).toEqual(asStopped)
  })

  it("leaves a duel seat's take alone", async () => {
    const world = workspace()
    const rival = recorderStream('rival')
    rival.start(deepClone(examples.example2))
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    world.drag('vibrancy', 0.85)
    await call
    const session = rival.stop()

    expect(session?.actions).toEqual([])
    expect(session?.unnamedWriteCount).toBe(0)
  })
})

describe('a kept flame the take has no room for', () => {
  /** A flame whose description alone fills more than half a take, so a
   *  second copy of it in one step is over the session's size limit. */
  function heavyFlame(): FlameDescriptor {
    const flame = deepClone(examples.example1)
    flame.metadata = {
      name: 'Heavy',
      author: '',
      description: 'x'.repeat(4_300_000),
    }
    return flame
  }

  it('drops the step and keeps every later step where it belongs', async () => {
    const world = workspace(heavyFlame())
    startSessionRecording(world.flame)
    const first = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    // The person's own command runs while the glide's step is dropped.
    executeCommand('flame.randomize', world.ctx)
    await first
    const second = world.agent('flame.setRenderSetting', ['contrast', 2])
    world.advance(1000)
    world.drag('vibrancy', 0.85)
    await second
    const session = stopTake()

    expect(
      session.actions.map((a) => [
        a.id,
        snapshotOriginForCommand(a.id, a.args)?.kind,
        a.label,
      ]),
    ).toEqual([
      ['flame.load', 'flame.randomize', 'Randomize Flame'],
      ['flame.load', undefined, 'Set contrast to 2'],
      ['flame.setRenderSetting', undefined, 'Set vibrancy to 0.85'],
    ])
    expect(session.uncapturedSteps?.map((u) => u.reason)).toEqual([
      'Recording reached the session file-size limit',
    ])
    expect(replaySessionHeadless(session)?.renderSettings).toEqual(
      live(world).renderSettings,
    )
  })
})

describe('Record pressed while an agent change glides in', () => {
  it('starts the take from the flame the glide lands on', async () => {
    const world = workspace()
    const call = world.agent('flame.setRenderSetting', ['gamma', 6])
    world.advance(1000)
    expect(world.runtime.isGliding()).toBe(true)

    expect(startPersonTake({ flame: world.flame, showToast: vi.fn() })).toBe(
      true,
    )
    world.advance(4000)
    await call
    const session = stopTake()

    expect(world.flame.renderSettings.gamma).toBe(6)
    expect(session.initial.renderSettings.gamma).toBe(6)
    expect(replaySessionHeadless(session)).toEqual(live(world))
  })
})
