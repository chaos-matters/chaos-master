// What a take holds for Randomize and Mutate, from every place that runs them.
//
// A take has to replay to the flame the person saw, in this app and in the
// next one. A seed and a generator config replay through the generator of the
// app that replays them, so a later change to that generator would rebuild
// another flame. So the take holds the flame they made, as a `flame.load` with
// the origin the desktop card records, whoever pressed the button: the phone
// rail, the tablet deck or an agent tool. These are tests of the recorded
// take, not of the source that wires the buttons.
import '@/commands/builtins'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateDefaults } from '@/commands/builtins/generate'
import { executeCommand } from '@/commands/registry'
import { EditorRail } from '@/components/TouchSurface/EditorRail'
import { TabletInspectorDeck } from '@/components/TouchSurface/TabletInspectorDeck'
import { examples } from '@/flame/examples'
import { MUTATION_PRESETS } from '@/flame/randomize'
import { latestSchemaVersion, MAX_FLAME_TRANSFORMS, } from '@/flame/schema/flameSchema'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { clearWebMcpContext, setWebMcpContext } from '@/webmcp/contextBridge'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { executeCommandTool } from '@/webmcp/tools/executeCommand'
import { mutateFlame as mutateFlameTool } from '@/webmcp/tools/mutateFlame'
import { randomizeFlame as randomizeFlameTool } from '@/webmcp/tools/randomizeFlame'
import { cancelSessionRecording, notePreviewStarted, reportDocumentWrite, startSessionRecording, stopSessionRecording, } from './recorder'
import { replaySessionInstant } from './replay'
import { createReplayVideoDriver } from './replayVideo'
import { parseSession } from './schema'
import { snapshotOriginForCommand } from './snapshotOrigin'
import { replaySessionHeadless } from './synthesize/replaySandbox'
import type { RecordedSession } from './schema'
import type { CommandContext } from '@/commands/types'
import type * as Randomize from '@/flame/randomize'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/** Mutate past the renderer's limits on demand: one transform too many. */
const generator = vi.hoisted<{ overLimits: boolean }>(() => ({
  overLimits: false,
}))
vi.mock('@/flame/randomize', async (importOriginal) => {
  const actual = await importOriginal<typeof Randomize>()
  return {
    ...actual,
    mutateFlameSeeded: (
      ...args: Parameters<typeof actual.mutateFlameSeeded>
    ): ReturnType<typeof actual.mutateFlameSeeded> => {
      const flame = actual.mutateFlameSeeded(...args)
      if (!generator.overLimits) return flame
      const one = Object.values(flame.transforms)[0]!
      return {
        ...flame,
        transforms: Object.fromEntries(
          Array.from({ length: MAX_FLAME_TRANSFORMS + 1 }, (_, i) => [
            `t${i}`,
            one,
          ]),
        ),
      }
    },
  }
})

const PALETTE_STASH = { transform_one: { x: 0.25, y: -0.5 } }

/** The workspace's flame document: its journaled history, wired to the
 *  recorder the way MainWorkspace wires it. */
function workspace(start: FlameDescriptor = examples.example1) {
  const [flame, setFlameDescriptor, history] = createStoreHistory(
    createStore<FlameDescriptor>(deepClone(start)),
    {
      journal: true,
      onEntryPushed: reportDocumentWrite,
      onPreviewStarted: notePreviewStarted,
    },
  )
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
  return { flame, history, ctx }
}

type Seen = { flame: FlameDescriptor }

/** The flame after each step, as the person saw it. */
function seenAfter(world: ReturnType<typeof workspace>, seen: Seen[]) {
  seen.push({ flame: deepClone(world.flame) })
}

function stopTake(): RecordedSession {
  const session = stopSessionRecording()
  if (!session) throw new Error('no take was running')
  return session
}

/** Each step as `[command, origin kind]`. */
function stepShapes(session: RecordedSession) {
  return session.actions.map((action) => [
    action.id,
    snapshotOriginForCommand(action.id, action.args)?.kind,
  ])
}

/** The take holds the flames that were on screen, and replays to the last. */
function expectFlamesNotSeeds(session: RecordedSession, seen: Seen[]) {
  expect(session.actions.map((a) => a.id)).not.toContain('flame.randomize')
  expect(session.actions.map((a) => a.id)).not.toContain('flame.mutate')
  expect(session.actions).toHaveLength(seen.length)
  session.actions.forEach((action, i) => {
    expect(action.args[0]).toEqual(seen[i]!.flame)
  })
  expect(replaySessionHeadless(session)).toEqual(seen.at(-1)!.flame)
}

afterEach(() => {
  cleanup()
  cancelSessionRecording()
  clearWebMcpContext()
})

describe('Randomize and Mutate record the flame they made', () => {
  it('from the phone rail', () => {
    const world = workspace()
    const seen: Seen[] = []
    // Wired as MainWorkspace wires the rail.
    render(() => (
      <EditorRail
        ctx={world.ctx}
        flame={world.ctx.flameDescriptor}
        onRandomize={() => {
          executeCommand('flame.randomize', world.ctx)
        }}
        onMutate={() => {
          executeCommand('flame.mutate', world.ctx)
        }}
        onQuickExport={() => {}}
        onOpenExportOptions={() => {}}
      />
    ))
    startSessionRecording(world.flame)
    fireEvent.click(screen.getByRole('tab', { name: 'Vary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Randomize' }))
    seenAfter(world, seen)
    fireEvent.click(screen.getByRole('button', { name: 'Mutate' }))
    seenAfter(world, seen)
    const session = stopTake()

    expect(stepShapes(session)).toEqual([
      ['flame.load', 'flame.randomize'],
      ['flame.load', 'flame.mutate'],
    ])
    expect(session.actions.map((a) => a.label)).toEqual([
      'Randomize Flame',
      'Mutate Flame',
    ])
    expect(session.actions.map((a) => a.focus)).toEqual([
      'ui:randomizer-generate',
      'ui:randomizer-mutate',
    ])
    // The palette stash the replay restores is the one the editor kept.
    expect(session.actions[0]?.args[2]).toEqual(PALETTE_STASH)
    expectFlamesNotSeeds(session, seen)
  })

  it('from the tablet deck', () => {
    const world = workspace()
    const seen: Seen[] = []
    window.innerWidth = 1180
    window.innerHeight = 820
    render(() => (
      <TabletInspectorDeck
        ctx={world.ctx}
        flame={world.ctx.flameDescriptor}
        onSnapshot={() => {}}
        onRandomize={() => {
          executeCommand('flame.randomize', world.ctx)
        }}
        onMutate={() => {
          executeCommand('flame.mutate', world.ctx)
        }}
      />
    ))
    startSessionRecording(world.flame)
    fireEvent.click(screen.getAllByRole('button', { name: 'Randomize' })[0]!)
    seenAfter(world, seen)
    fireEvent.click(screen.getAllByRole('button', { name: 'Mutate' })[0]!)
    seenAfter(world, seen)
    const session = stopTake()

    expect(stepShapes(session)).toEqual([
      ['flame.load', 'flame.randomize'],
      ['flame.load', 'flame.mutate'],
    ])
    expectFlamesNotSeeds(session, seen)
  })

  it('from the randomize_flame and mutate_flame tools, which still answer with the seed', async () => {
    const world = workspace()
    const seen: Seen[] = []
    setWebMcpContext(world.ctx)
    startSessionRecording(world.flame)
    const randomized = await randomizeFlameTool.execute({ seed: 7 }, {})
    seenAfter(world, seen)
    const mutated = await mutateFlameTool.execute({ seed: 11 }, {})
    seenAfter(world, seen)
    const session = stopTake()

    expect(randomized).toEqual({ success: true, seed: 7 })
    expect(mutated).toEqual({ success: true, seed: 11 })
    expect(stepShapes(session)).toEqual([
      ['flame.load', 'flame.randomize'],
      ['flame.load', 'flame.mutate'],
    ])
    expectFlamesNotSeeds(session, seen)
  })

  it('from execute_command', async () => {
    const world = workspace()
    const seen: Seen[] = []
    setWebMcpContext(world.ctx)
    startSessionRecording(world.flame)
    await executeCommandTool.execute({ commandId: 'flame.randomize' }, {})
    seenAfter(world, seen)
    await executeCommandTool.execute({ commandId: 'flame.mutate' }, {})
    seenAfter(world, seen)
    const session = stopTake()

    expect(stepShapes(session)).toEqual([
      ['flame.load', 'flame.randomize'],
      ['flame.load', 'flame.mutate'],
    ])
    expectFlamesNotSeeds(session, seen)
  })

  it('at a chosen dimension, as a duel starts from a random flame', () => {
    const world = workspace()
    startSessionRecording(world.flame)
    executeCommand('flame.randomize', world.ctx, undefined, generateDefaults(3))
    const session = stopTake()

    expect(stepShapes(session)).toEqual([['flame.load', 'flame.randomize']])
    expect(
      (session.actions[0]?.args[0] as FlameDescriptor).renderSettings
        .dimensions,
    ).toBe(3)
    expect(replaySessionHeadless(session)).toEqual(deepClone(world.flame))
  })

  it('leaves no step behind when the generator declines', () => {
    const world = workspace()
    const before = deepClone(world.flame)
    startSessionRecording(world.flame)
    generator.overLimits = true
    executeCommand('flame.mutate', world.ctx)
    generator.overLimits = false
    const session = stopTake()

    expect(deepClone(world.flame)).toEqual(before)
    expect(world.history.hasUndo()).toBe(false)
    expect(session.actions).toEqual([])
    expect(session.unnamedWriteCount).toBe(0)
  })

  it('undo right after a rail Randomize replays to the same flame', () => {
    const world = workspace()
    startSessionRecording(world.flame)
    executeCommand('flame.setRenderSetting', world.ctx, 'gamma', 3.5)
    executeCommand('flame.randomize', world.ctx)
    executeCommand('history.undo', world.ctx)
    const session = stopTake()

    expect(session.actions.map((a) => a.id)).toEqual([
      'flame.setRenderSetting',
      'flame.load',
      'flame.load',
    ])
    expect(world.flame.renderSettings.gamma).toBe(3.5)
    expect(replaySessionHeadless(session)).toEqual(deepClone(world.flame))
  })
})

describe('a take saved with seeded steps', () => {
  /** A take as 0.9.15 saved it from the rail: a seed and a config each. */
  function seededTake(): { session: RecordedSession; end: FlameDescriptor } {
    const world = workspace()
    const config = generateDefaults(2)
    const options = {
      mutateAffine: true,
      affineMode: 'smart',
      mutateVariations: 'modify',
      mutateColors: true,
      ...MUTATION_PRESETS.Moderate,
    }
    const initial = deepClone(world.flame)
    executeCommand('flame.randomize', world.ctx, 1612918856, config)
    executeCommand('flame.mutate', world.ctx, 2706784476, config, options)
    const session = parseSession(
      JSON.stringify({
        version: 1,
        app: { version: '0.9.15', flameSchemaVersion: latestSchemaVersion },
        createdAt: '2026-12-11T07:24:08.429Z',
        unnamedWriteCount: 0,
        initial,
        actions: [
          {
            t: 100,
            id: 'flame.randomize',
            args: [1612918856, config],
            label: 'Randomize Flame',
          },
          {
            t: 900,
            id: 'flame.mutate',
            args: [2706784476, config, options],
            label: 'Mutate Flame',
          },
        ],
      }),
    )
    if (!session) throw new Error('the seeded take did not parse')
    return { session, end: deepClone(world.flame) }
  }

  it('still replays on the canvas to the flame its seeds make', () => {
    const { session, end } = seededTake()
    createRoot((dispose) => {
      const world = workspace(examples.initExample)
      const ok = replaySessionInstant(session, {
        loadInitial: (f) => {
          world.history.replace(f, 'Replay: initial state')
        },
        execute: (id, args) => {
          executeCommand(id, world.ctx, ...args)
        },
      })
      expect(ok).toBe(true)
      expect(deepClone(world.flame)).toEqual(end)
      dispose()
    })
  })

  it('still replays in a video to the flame its seeds make', () => {
    const { session, end } = seededTake()
    const driver = createReplayVideoDriver(session)
    expect(driver.advanceTo(session.actions.length - 1).flame).toEqual(end)
  })
})
