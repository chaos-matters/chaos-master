/**
 * What each command world may do (commands/worlds.ts).
 *
 * The table below says which worlds outside the editor have each part, read
 * from the context a command really gets there. A row that changes is a world
 * that gained or lost something: decide it, then change the row. A new part
 * has no row, and that does not compile.
 */
import '@/commands/builtins'
import { createRoot } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, } from 'vitest'
import { editorModules } from '@/commands/editorModules'
import { createPortalDriver } from '@/components/Home/portalScript'
import { examples } from '@/flame/examples'
import { glideEnabled, setGlideEnabled, setGlideRuntime, } from '@/flame/glide/runtime'
import { useWorkspaceReplay } from '@/hooks/useWorkspaceReplay'
import { createReplayVideoDriver } from '@/recorder/replayVideo'
import { SESSION_FORMAT_VERSION } from '@/recorder/schema'
import { createFlameSandbox } from '@/recorder/synthesize/sandbox'
import { createSeat } from '@/seats/seat'
import { deepClone } from '@/utils/clone'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { executeCommand, registerCommand } from './registry'
import type { CommandContext } from './types'
import type { TimelinePart, WorldPart } from './worlds'
import type { UseWorkspaceReplayParams } from '@/hooks/useWorkspaceReplay'

const PROBE = 'test.worldProbe'
let seen: CommandContext | undefined
const openEditorDialog = vi.fn()

beforeAll(() => {
  registerCommand({
    id: PROBE,
    label: 'World probe',
    description: 'Keeps the context it runs in.',
    validateReplayArgs: () => undefined,
    execute: (ctx) => {
      seen = ctx
    },
  })
})
beforeEach(() => {
  seen = undefined
})

/** The editor's context, with every part there is to pass on or to deny. A new
 *  part is missing here until it is added, and that does not compile. */
type EveryPart = CommandContext &
  Required<Pick<CommandContext, WorldPart>> & {
    timeline: Required<CommandContext['timeline']>
  }

function editorContext(): EveryPart {
  const part = {} as never
  const base = createMockCommandContext()
  return {
    ...base,
    ...editorModules(),
    timeline: {
      ...base.timeline,
      setPreviewHeld: part,
      pause: () => {},
      isPlaying: () => false,
      setAutoFps: () => {},
      setTimeScale: () => {},
      edit: part,
    },
    beforeCommand: () => {},
    modal: { open: openEditorDialog },
    seatId: 'player',
    paletteRestoreColors: () => ({}),
    withNewFlame: (_description, write) => {
      write()
    },
    asOneEdit: (_description, write) => {
      write()
    },
    director: part,
    arena: part,
    audio: part,
    sonification: part,
    view: part,
    history: part,
    recorder: part,
    exportJobs: part,
    arcade: part,
  }
}

/** Runs the probe in each world, by the world's own way to run a command. */
const WORLDS = {
  'live replay': () => {
    const params = {
      flameDescriptor: deepClone(examples.example1),
      cmdContext: editorContext(),
      view: { prePaletteColors: () => ({}), setPrePaletteColors: vi.fn() },
      sonification: { loadSnapshot: vi.fn() },
    } as unknown as UseWorkspaceReplayParams
    createRoot(() => useWorkspaceReplay(params)).replayTarget.execute(PROBE, [])
  },
  'artwork export': () => {
    createReplayVideoDriver({
      version: SESSION_FORMAT_VERSION,
      app: { version: 'test', flameSchemaVersion: '1.0' },
      createdAt: new Date(0).toISOString(),
      initial: deepClone(examples.example1),
      actions: [{ t: 0, id: PROBE, args: [] }],
      unnamedWriteCount: 0,
    }).advanceTo(0)
  },
  'synthesis sandbox': () => {
    createFlameSandbox(examples.example1).execute(PROBE, [])
  },
  'duel seat': () => {
    const seat = createSeat('rival', examples.example1)
    executeCommand(PROBE, seat.ctx)
    seat.dispose()
  },
  'Home portal': () => {
    createRoot((dispose) => {
      createPortalDriver(examples.example1).ctx.executeCommand(PROBE)
      dispose()
    })
  },
} satisfies Record<string, () => void>

type World = keyof typeof WORLDS

type Part = WorldPart | `timeline.${TimelinePart}`

const REPLAY = 'live replay'
const EXPORT = 'artwork export'
const SEAT = 'duel seat'

const WHO_HAS: Record<Part, World[]> = {
  seatId: [REPLAY, SEAT],
  beforeCommand: [REPLAY],
  paletteRestoreColors: [REPLAY, EXPORT],
  withNewFlame: [],
  asOneEdit: [],
  director: [REPLAY],
  arena: [REPLAY],
  audio: [REPLAY, EXPORT],
  sonification: [REPLAY, EXPORT],
  view: [REPLAY, EXPORT],
  history: [REPLAY, SEAT],
  recorder: [REPLAY],
  exportJobs: [],
  arcade: [REPLAY],
  'timeline.setPreviewHeld': [REPLAY, EXPORT, SEAT],
  'timeline.pause': [REPLAY],
  'timeline.isPlaying': [REPLAY],
  'timeline.setAutoFps': [REPLAY, EXPORT],
  'timeline.setTimeScale': [REPLAY, EXPORT],
  'timeline.edit': [REPLAY, EXPORT],
  // There is one agent, so a duel's rival speaks with its voice.
  narrate: [REPLAY, SEAT],
  log: [REPLAY, SEAT],
  glideSwitches: [REPLAY],
  glideRuntime: [REPLAY],
  // Never missing: a world that denies it gets one that opens nothing, so what
  // counts is whether the editor's own is reached.
  modal: [],
}

const REACHES: Partial<Record<Part, (ctx: CommandContext) => boolean>> = {
  modal: (ctx) => {
    openEditorDialog.mockClear()
    ctx.modal.open('exportPng')
    return openEditorDialog.mock.calls.length > 0
  },
  glideSwitches: (ctx) => {
    setGlideEnabled(false)
    executeCommand('glide.setEnabled', ctx, true)
    return glideEnabled()
  },
  glideRuntime: (ctx) => {
    const viewers = {} as never
    setGlideRuntime(viewers)
    return ctx.glideRuntime?.() === viewers
  },
}

function has(ctx: CommandContext, part: Part): boolean {
  const reaches = REACHES[part]
  if (reaches) return reaches(ctx)
  const [owner, name] = part.startsWith('timeline.')
    ? [ctx.timeline, part.slice('timeline.'.length)]
    : [ctx, part]
  return (owner as unknown as Record<string, unknown>)[name] !== undefined
}

describe('the rights of a command world', () => {
  const glide = glideEnabled()
  afterEach(() => {
    setGlideEnabled(glide)
    setGlideRuntime(undefined)
  })

  it.each(Object.keys(WORLDS) as World[])('%s', (world) => {
    WORLDS[world]()
    const parts = Object.keys(WHO_HAS) as Part[]
    expect(parts.filter((part) => has(seen!, part))).toEqual(
      parts.filter((part) => WHO_HAS[part].includes(world)),
    )
  })
})

describe('a context built by hand', () => {
  // The factory is what makes a world name every part. These are the ways the
  // six worlds had written theirs out, and a cast to one.
  const FACTORY = '/src/commands/worlds.ts'
  const BY_HAND = [
    /CommandContext = \{/,
    /: CommandContext => \(\{/,
    /as (?:unknown as )?CommandContext\b(?!\[)/,
  ]
  /** A function that returns a context and writes it out in its `return`. */
  const returnsOne = (text: string) =>
    text
      .split(': CommandContext {')
      .slice(1)
      .some((rest) => rest.split('\n}')[0]!.includes('\n  return {'))
  const byHand = (text: string) =>
    BY_HAND.some((way) => way.test(text)) || returnsOne(text)

  it('exists in tests only', () => {
    const sources: Record<string, string> = import.meta.glob(
      '/src/**/*.{ts,tsx}',
      { query: '?raw', import: 'default', eager: true },
    )
    const found = Object.entries(sources)
      .filter(([file]) => !/\.test\.tsx?$|testUtils\.ts$/i.test(file))
      .filter(([file, text]) => file !== FACTORY && byHand(text))
      .map(([file]) => file)
    expect(Object.keys(sources).length).toBeGreaterThan(500)
    expect(found).toEqual([])
  })

  it.each([
    'const ctx: CommandContext = {\n}',
    'const ctx = (): CommandContext => ({\n  ...live,\n})',
    'function make(seat: {\n  id: 1\n}): CommandContext {\n  const a = 1\n  return {\n    a,\n  }\n}',
    'const ctx = {} as CommandContext',
  ])('is recognized: %j', (text) => {
    expect(byHand(text)).toBe(true)
  })
})
