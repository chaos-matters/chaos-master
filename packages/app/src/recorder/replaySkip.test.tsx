// A step its command refuses is skipped, not fatal: the replay plays on, the
// list says "Skipped" with the reason, and the end says how many it skipped.
// An unknown command or a throw still stops it, and a take that played on
// past a refused step before still reaches the same flame.
import '@/commands/builtins'
import { render, screen } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeReplayCommand, registerCommand } from '@/commands/registry'
import { ReplayEndNote, replayStatusText, SkippedStep, } from '@/components/SessionRecorder/ReplaySkips'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createSessionPlayer } from './player'
import { SESSION_FORMAT_VERSION } from './schema'
import type { RecordedAction, RecordedSession } from './schema'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

function take(actions: RecordedAction[]): RecordedSession {
  return {
    version: SESSION_FORMAT_VERSION,
    app: { version: 'test', flameSchemaVersion: '1.0' },
    createdAt: new Date(0).toISOString(),
    initial: deepClone(examples.example1),
    actions,
    unnamedWriteCount: 0,
  }
}

/** The take the audit hand-edited: gamma as text, between two good steps. */
const handEdited = take([
  {
    t: 0,
    id: 'flame.setRenderSetting',
    args: ['exposure', 0.7],
    label: 'Set exposure to 0.7',
  },
  {
    t: 100,
    id: 'flame.setRenderSetting',
    args: ['gamma', 'not-a-number'],
    label: 'Set gamma to 6.64',
  },
  {
    t: 200,
    id: 'flame.setRenderSetting',
    args: ['vibrancy', 0.4],
    label: 'Set vibrancy to 0.4',
  },
])

function workspace() {
  const [flame, setFlameDescriptor] = createStoreHistory(
    createStore<FlameDescriptor>(deepClone(examples.initExample)),
  )
  const ctx = {
    flameDescriptor: () => flame,
    setFlameDescriptor,
    timeline: { setPreviewHeld: () => {}, tracks: () => [] },
  } as unknown as CommandContext
  return {
    flame,
    target: {
      loadInitial: (next: FlameDescriptor) => {
        setFlameDescriptor(() => deepClone(next))
      },
      execute: (id: string, args: unknown[]) =>
        executeReplayCommand(id, ctx, ...args),
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('executeReplayCommand', () => {
  it('skips a step its command refuses, with the reason', () => {
    const { target } = workspace()
    expect(target.execute('flame.setRenderSetting', ['gamma', 'loud'])).toEqual(
      { skipped: 'gamma takes a number, not "loud"' },
    )
  })

  it('still fails an unknown command and a throw', () => {
    const { target } = workspace()
    registerCommand({
      id: 'test.replayThrows',
      label: 'Throws',
      description: 'Test-only registry entry',
      validateReplayArgs: () => undefined,
      execute() {
        throw new Error('boom')
      },
    })
    expect(target.execute('flame.doesNotExist', [])).toBe(false)
    expect(target.execute('test.replayThrows', [])).toBe(false)
  })
})

describe('a replay with a refused step', () => {
  it('plays on past it, marks it skipped and ends saying so', () => {
    createRoot((dispose) => {
      const world = workspace()
      const player = createSessionPlayer(handEdited, world.target)

      player.play()
      vi.advanceTimersByTime(20_000)

      expect(player.lastError()).toBeUndefined()
      expect(player.isFinished()).toBe(true)
      expect(player.stepIndex()).toBe(2)
      expect([...player.skipped()]).toEqual([
        [1, 'gamma takes a number, not "not-a-number"'],
      ])
      // The steps either side of it landed, and gamma kept its value.
      expect(world.flame.renderSettings.exposure).toBe(0.7)
      expect(world.flame.renderSettings.vibrancy).toBe(0.4)
      expect(world.flame.renderSettings.gamma).toBe(
        examples.example1.renderSettings.gamma,
      )
      expect(replayStatusText(player, () => 'Set vibrancy to 0.4')).toBe(
        'Replay finished, 1 step skipped. Step 3 of 3: Set vibrancy to 0.4.',
      )
      dispose()
    })
  })

  it('forgets a skip when a seek rebuilds before it', () => {
    createRoot((dispose) => {
      const world = workspace()
      const player = createSessionPlayer(handEdited, world.target)

      player.seek(2)
      expect(player.skipped().size).toBe(1)
      player.seek(0)
      expect(player.skipped().size).toBe(0)
      dispose()
    })
  })

  it('still stops at an unknown command', () => {
    createRoot((dispose) => {
      const world = workspace()
      const player = createSessionPlayer(
        take([
          ...handEdited.actions.slice(0, 2),
          { t: 300, id: 'flame.doesNotExist', args: [] },
        ]),
        world.target,
      )

      player.play()
      vi.advanceTimersByTime(20_000)

      expect(player.isFinished()).toBe(false)
      expect(player.lastError()).toContain('Step 3')
      dispose()
    })
  })
})

describe('the replay panel', () => {
  it('says why a step was skipped, and how the replay ended', () => {
    render(() => (
      <>
        <SkippedStep reason='gamma takes a number, not "not-a-number"' />
        <SkippedStep reason={undefined} />
        <ReplayEndNote
          player={{
            isFinished: () => true,
            skipped: () => new Map([[1, 'reason']]),
          }}
        />
      </>
    ))
    expect(document.querySelectorAll('[data-replay-skipped]')).toHaveLength(1)
    expect(
      screen.getByText('gamma takes a number, not "not-a-number"', {
        exact: false,
      }).textContent,
    ).toBe('Skipped gamma takes a number, not "not-a-number"')
    expect(screen.getByText('Replay finished, 1 step skipped.')).toBeTruthy()
  })

  it('ends a replay that skipped nothing as it always has', () => {
    render(() => (
      <ReplayEndNote
        player={{ isFinished: () => true, skipped: () => new Map() }}
      />
    ))
    expect(document.querySelector('[data-replay-end]')).toBeNull()
    expect(
      replayStatusText(
        {
          total: 2,
          stepIndex: () => 1,
          isFinished: () => true,
          skipped: () => new Map(),
        },
        () => 'Set gamma',
      ),
    ).toBe('Replay complete. Step 2 of 2: Set gamma.')
  })
})
