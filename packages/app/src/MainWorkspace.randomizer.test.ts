// Randomize and Mutate, as the randomizer card's buttons run them: the run is
// guarded while it lasts, the outgoing flame goes into the history when asked,
// and the new flame takes the card's render settings and loads with its origin.
//
// MainWorkspace cannot be mounted (see MainWorkspace.capture.test.ts), so the
// two handlers are taken out of the source as written, together with every
// binding of the component body they reach, and run against stand-ins that log
// each call. What the stand-ins replace is listed in `STUBS`; anything else the
// handlers reach fails here with a ReferenceError.
import { runInThisContext } from 'node:vm'
import ts from 'typescript'
import { beforeEach, describe, expect, it } from 'vitest'
import source from './MainWorkspace.tsx?raw'
import { snapshotOrigin } from './recorder/snapshotOrigin'

const ENTRY_POINTS = ['handleGenerateFlame', 'handleMutateFlame']

const STUBS = [
  'isRandomizing',
  'setIsRandomizing',
  'anchorSidebarToRandomizer',
  'captureMainThumbnail',
  'flameDescriptor',
  'deepClone',
  'addRandomizerHistoryEntry',
  'MAX_RANDOMIZER_HISTORY_LIMIT',
  'setRandomizerHistory',
  'setSelectedHistoryTimestamp',
  'generateRandomFlame',
  'mutateFlame',
  'applyRandomizeSettings',
  'executeFlameLoad',
  'snapshotOrigin',
] as const

type Stubs = Record<(typeof STUBS)[number], unknown>
type Handler = (...args: unknown[]) => Promise<void>

/** The statements of the component body the entry points reach, in order. */
function reachedStatements(): string {
  const file = ts.createSourceFile(
    'MainWorkspace.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const component = file.statements.find(
    (s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s) && s.name?.text === 'MainWorkspace',
  )!
  const declared = new Map<string, ts.Statement>()
  for (const statement of component.body!.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      declared.set(statement.name.text, statement)
    } else if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) declared.set(d.name.text, statement)
      }
    }
  }
  const stubbed = new Set<string>(STUBS)
  const reached = new Set<ts.Statement>()
  const queue = [...ENTRY_POINTS]
  while (queue.length > 0) {
    const statement = declared.get(queue.pop()!)
    if (!statement || reached.has(statement)) continue
    reached.add(statement)
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) && !stubbed.has(node.text)) {
        queue.push(node.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(statement)
  }
  const ordered = component.body!.statements.filter((s) => reached.has(s))
  return ordered.map((s) => s.getText(file)).join('\n')
}

function loadHandlers(stubs: Stubs) {
  const js = ts.transpileModule(reachedStatements(), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.Preserve,
    },
    fileName: 'reached.tsx',
  }).outputText
  const build = runInThisContext(
    `(function ({ ${STUBS.join(', ')} }) {\n${js}\nreturn { ${ENTRY_POINTS.join(', ')} }\n})`,
  ) as (stubs: Stubs) => Record<string, Handler>
  const handlers = build(stubs)
  return {
    generate: handlers.handleGenerateFlame!,
    mutate: handlers.handleMutateFlame!,
  }
}

const config = { transforms: 3 }
const settings = { tag: 'card' }
const mutation = { strength: 0.5 }

let log: unknown[][]
let busy: boolean
let thumbnail: () => Promise<string | undefined>
let load: (...args: unknown[]) => void
let open: { id: string; renderSettings: Record<string, unknown> }

function handlers() {
  return loadHandlers({
    isRandomizing: () => busy,
    setIsRandomizing: (value: boolean) => {
      log.push(['busy', value])
      busy = value
    },
    anchorSidebarToRandomizer: () => {
      log.push(['anchor'])
      return () => log.push(['release'])
    },
    captureMainThumbnail: (size: number) => {
      log.push(['thumbnail', size])
      return thumbnail()
    },
    flameDescriptor: open,
    deepClone: (value: unknown) => structuredClone(value),
    addRandomizerHistoryEntry: (entry: unknown, limit: number) => {
      log.push(['keep', entry, limit])
      return Promise.resolve(['kept'])
    },
    MAX_RANDOMIZER_HISTORY_LIMIT: 7,
    setRandomizerHistory: (value: unknown) => log.push(['history', value]),
    setSelectedHistoryTimestamp: (value: number) => log.push(['select', value]),
    generateRandomFlame: (c: unknown) => {
      log.push(['generate', c])
      return { id: 'generated', renderSettings: {} }
    },
    mutateFlame: (flame: unknown, c: unknown, m: unknown) => {
      log.push(['mutate', flame === open, c, m])
      return { id: 'mutated', renderSettings: {} }
    },
    applyRandomizeSettings: (
      rs: Record<string, unknown>,
      s: { tag: string },
    ) => {
      log.push(['roll', { ...rs }, rs === open.renderSettings, s])
      rs.rolled = s.tag
    },
    executeFlameLoad: (...args: unknown[]) => {
      load(...args)
    },
    snapshotOrigin,
  })
}

beforeEach(() => {
  log = []
  busy = false
  thumbnail = () => Promise.resolve('thumb')
  load = (...args) => log.push(['load', ...args])
  open = { id: 'open', renderSettings: { exposure: 2 } }
})

describe('the randomizer buttons', () => {
  it('Generate keeps the open flame, then loads a random one', async () => {
    await handlers().generate(config, settings, true)
    expect(log).toEqual([
      ['busy', true],
      ['anchor'],
      ['thumbnail', 128],
      [
        'keep',
        { flame: open, thumbnail: 'thumb', timestamp: expect.any(Number) },
        7,
      ],
      ['history', ['kept']],
      ['select', 0],
      ['generate', config],
      ['roll', { exposure: 2 }, false, settings],
      [
        'load',
        { id: 'generated', renderSettings: { exposure: 2, rolled: 'card' } },
        'Randomize Flame',
        { kind: 'flame.randomize' },
      ],
      ['busy', false],
      ['release'],
    ])
    expect((log[3]![1] as { flame: unknown }).flame).not.toBe(open)
    expect(open.renderSettings).toEqual({ exposure: 2 })
  })

  it('Mutate changes the open flame and keeps no history unless asked', async () => {
    await handlers().mutate(config, settings, mutation, false)
    expect(log).toEqual([
      ['busy', true],
      ['anchor'],
      ['select', 0],
      ['mutate', true, config, mutation],
      ['roll', { exposure: 2 }, false, settings],
      [
        'load',
        { id: 'mutated', renderSettings: { exposure: 2, rolled: 'card' } },
        'Mutate Flame',
        { kind: 'flame.mutate' },
      ],
      ['busy', false],
      ['release'],
    ])
  })

  it('loads in the click itself when no history is kept', () => {
    void handlers().generate(config, settings, false)
    expect(log.map(([name]) => name)).toEqual([
      'busy',
      'anchor',
      'select',
      'generate',
      'roll',
      'load',
    ])
  })

  it('keeps no history entry when the canvas gives no thumbnail', async () => {
    thumbnail = () => Promise.resolve(undefined)
    await handlers().mutate(config, settings, mutation, true)
    expect(log.map(([name]) => name)).toEqual([
      'busy',
      'anchor',
      'thumbnail',
      'select',
      'mutate',
      'roll',
      'load',
      'busy',
      'release',
    ])
  })

  it('ignores either button while a run is going', async () => {
    let finish!: (thumb: string) => void
    thumbnail = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const { generate, mutate } = handlers()
    const first = generate(config, settings, true)
    await mutate(config, settings, mutation, true)
    await generate(config, settings, true)
    expect(log).toEqual([['busy', true], ['anchor'], ['thumbnail', 128]])
    finish('thumb')
    await first
    expect(log.filter(([name]) => name === 'load')).toHaveLength(1)
    expect(busy).toBe(false)
  })

  it('frees the buttons when the load throws', async () => {
    load = () => {
      throw new Error('load failed')
    }
    await expect(handlers().generate(config, settings, false)).rejects.toThrow(
      'load failed',
    )
    expect(log.slice(-2)).toEqual([['busy', false], ['release']])
    expect(busy).toBe(false)
  })
})
