import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * The files this ratchet reads, derived rather than listed: MainWorkspace, every
 * sidebar section and every useWorkspace* hook it was decomposed into. The list
 * used to be hand-maintained and was widened twice, each time inside the commit
 * that made widening necessary; a new extraction is now covered as it lands.
 */
const RAW_SOURCES = import.meta.glob(
  [
    '../MainWorkspace.tsx',
    '../components/WorkspaceSidebar/*.tsx',
    '../hooks/useWorkspace*.{ts,tsx}',
    '!**/*.test.*',
  ],
  { query: '?raw', import: 'default', eager: true },
)

/**
 * Bump this deliberately when an extraction adds a file. The file is covered
 * either way; the count makes the widening visible in review instead of silent.
 */
const EXPECTED_SOURCE_COUNT = 21

const sources = Object.entries(RAW_SOURCES).map(([relative, text]) => ({
  path: relative.replace(/^\.\.\//, 'src/'),
  text,
}))

const workspacePath = 'src/MainWorkspace.tsx'

const allAstEntries = sources.map(({ path, text }) => ({
  path,
  ast: ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  ),
}))

const workspaceAst = allAstEntries.find((e) => e.path === workspacePath)!.ast

const allSources = sources.map(({ text }) => text).join('\n')

/**
 * MainWorkspace owns the final callbacks for most editor controls, but mounting
 * it in Vitest also mounts the WebGPU renderer. This deliberately bounded AST
 * ratchet follows the real JSX props into their named handlers instead: a raw
 * setter substitution fails here without requiring a GPU, browser, or server.
 * Component tests beside the Randomizer and Animation Generator cover the
 * other half of the seam by clicking the visible controls themselves.
 */

function compact(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\{\s+/g, '{')
    .replace(/\s+\}/g, '}')
    .trim()
}

function namedDeclaration(name: string): ts.Node {
  const matches: ts.Node[] = []
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) {
      matches.push(node)
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    ) {
      matches.push(node)
    }
    ts.forEachChild(node, visit)
  }
  for (const { ast } of allAstEntries) {
    visit(ast)
  }
  expect(
    matches,
    `expected exactly one declaration named ${name}`,
  ).toHaveLength(1)
  return matches[0]!
}

function callsWithin(node: ts.Node): ts.CallExpression[] {
  const calls: ts.CallExpression[] = []
  const visit = (child: ts.Node) => {
    if (ts.isCallExpression(child)) calls.push(child)
    ts.forEachChild(child, visit)
  }
  visit(node)
  return calls
}

function jsxOpenings(tagName: string): string[] {
  const matches: string[] = []
  for (const { ast } of allAstEntries) {
    const visit = (node: ts.Node) => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(ast) === tagName
      ) {
        matches.push(compact(node.getText(ast)))
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
  return matches
}

function expectNamedDeclarationToUse(
  name: string,
  ...fragments: string[]
): void {
  const declaration = namedDeclaration(name)
  const sourceFile = declaration.getSourceFile()
  const calls = callsWithin(declaration)
  const callText = calls.map((call) => compact(call.getText(sourceFile)))
  const recorderCall = callText.find((call) =>
    fragments.every((fragment) => call.includes(fragment)),
  )
  expect(
    recorderCall,
    `${name} must retain one recorder call containing ${fragments.join(', ')}`,
  ).toBeDefined()

  const callees = calls.map((call) => call.expression.getText(sourceFile))
  expect(callees).not.toContain('setFlameDescriptor')
  expect(callees).not.toContain('history.set')
  expect(callees).not.toContain('history.setSilently')
}

function expectSomeOpeningToUse(tagName: string, ...fragments: string[]) {
  const compactFragments = fragments.map(compact)
  const match = jsxOpenings(tagName).find((opening) =>
    compactFragments.every((fragment) => opening.includes(fragment)),
  )
  expect(
    match,
    `${tagName} must keep a visible control wired through ${fragments.join(', ')}`,
  ).toBeDefined()
}

describe('real UI recorder coverage ratchet', () => {
  it('reads every workspace source file, and says so when that grows', () => {
    expect(sources.map(({ path }) => path).sort()).toContain(workspacePath)
    expect(sources).toHaveLength(EXPECTED_SOURCE_COUNT)
  })

  it('keeps randomize, mutate and load-result workflows value-pinned', () => {
    expectNamedDeclarationToUse(
      'executeFlameLoad',
      "executeCommand('flame.load'",
      'origin',
    )

    const semanticLoads = [
      ['runGenerateFlame', 'loadRandomizerFlame(', 'flame.randomize'],
      ['runMutateFlame', 'loadRandomizerFlame(', 'flame.mutate'],
      ['handleLoadHistory', 'executeFlameLoad(', 'flame.history'],
    ] as const

    for (const [declaration, load, origin] of semanticLoads) {
      expectNamedDeclarationToUse(
        declaration,
        load,
        `snapshotOrigin('${origin}')`,
      )
    }
    // Randomize and Mutate load through the one helper, with their origin.
    expectNamedDeclarationToUse(
      'loadRandomizerFlame',
      'executeFlameLoad(',
      'origin',
    )

    // The simulator's and the ancestry tree's flame start without the
    // animation, through the same load.
    for (const [declaration, origin] of [
      ['pickSimulatorFlame', 'flame.simulator'],
      ['pickAncestryFlame', 'flame.ancestry'],
    ] as const) {
      expectNamedDeclarationToUse(
        declaration,
        'acceptDialogFlame(',
        `snapshotOrigin('${origin}')`,
      )
    }
    expectNamedDeclarationToUse(
      'acceptDialogFlame',
      'loadWithoutAnimation(',
      'origin',
    )
    expectNamedDeclarationToUse(
      'loadWithoutAnimation',
      'executeFlameLoad(',
      'origin',
    )

    // Load Candidate and the Arena's fighter load run in their hooks, which
    // get the workspace's `executeFlameLoad` as `loadFlame`.
    const hookLoads = [
      ['selectCandidate', 'flame.director'],
      ['selectFighter', 'flame.arena'],
    ] as const
    for (const [declaration, origin] of hookLoads) {
      expectNamedDeclarationToUse(
        declaration,
        'loadFlame(',
        `snapshotOrigin('${origin}'`,
      )
    }

    expectSomeOpeningToUse(
      'FlameRandomizerCard',
      'onGenerateFlame={handleGenerateFlame}',
      'onMutateFlame={handleMutateFlame}',
      'onLoadHistory={handleLoadHistory}',
      "snapshotOrigin('flame.random-gallery')",
    )
    expectSomeOpeningToUse(
      'BreedGallery',
      'onApply=',
      "snapshotOrigin('flame.breed')",
    )
    expectSomeOpeningToUse(
      'EvolutionChamber',
      'onApply=',
      "snapshotOrigin('flame.evolve')",
    )
  })

  it('keeps random and smart animation behind one semantic snapshot', () => {
    expectNamedDeclarationToUse(
      'handleRandomizeAnimation',
      'runTimelineSnapshotMutation(',
      "snapshotOrigin('timeline.random'",
    )
    expectNamedDeclarationToUse(
      'handleSmartAnimation',
      'runTimelineSnapshotMutation(',
      "snapshotOrigin('timeline.smart')",
    )
  })

  it('keeps representative render, palette and color controls command-backed', () => {
    expectNamedDeclarationToUse(
      'setRenderSetting',
      "executeCommand('flame.setRenderSetting'",
    )
    expectNamedDeclarationToUse(
      'handleUpdateRenderSettings',
      "executeCommand('flame.updateRenderSettings'",
    )
    expectNamedDeclarationToUse(
      'handlePaletteSelect',
      "executeCommand('flame.applyPalette'",
    )
    expectNamedDeclarationToUse(
      'handlePaletteUnselect',
      "executeCommand('flame.removePalette'",
    )

    expectSomeOpeningToUse(
      'PaletteSelector',
      'onSelect={handlePaletteSelect}',
      'onUnselect={handlePaletteUnselect}',
    )
    expectSomeOpeningToUse(
      'FlameRandomizerCard',
      'onUpdateRenderSettings={handleUpdateRenderSettings}',
    )
    expectSomeOpeningToUse(
      'Slider',
      'data-tour-target="gamma-slider"',
      "setRenderSetting('gamma'",
    )
    expectSomeOpeningToUse(
      'Slider',
      'data-tour-target="colorSpeed-slider"',
      "executeCommand('flame.setColorSpeed'",
    )
  })

  it('records a sonification stop before user-owned sidebar hides', () => {
    const desktop = compact(
      namedDeclaration('toggleSidebarAsAuthoredAction').getText(workspaceAst),
    )
    expect(desktop).toContain('closeSonificationPanelAsAuthoredAction()')
    expect(desktop).toContain("executeCommand('sidebar.close', cmdContext)")

    const mobile = compact(
      namedDeclaration('hideMobileSidebarAsAuthoredAction').getText(
        workspaceAst,
      ),
    )
    expect(mobile).toContain('closeSonificationPanelAsAuthoredAction()')
    expect(mobile).toContain('setSidebarHidden(true)')

    const keepPlaying = compact(
      namedDeclaration('setKeepPlayingWhenClosedAsAuthoredAction').getText(
        workspaceAst,
      ),
    )
    expect(keepPlaying).toContain(
      "executeCommand('sonification.setEnabled', cmdContext, false)",
    )
    expect(
      keepPlaying.indexOf("executeCommand('sonification.setEnabled'"),
    ).toBeLessThan(keepPlaying.indexOf('setKeepAudioPlayingWhenClosed(keep)'))

    const diff = compact(namedDeclaration('openDiffView').getText(workspaceAst))
    expect(diff).toContain('closeSonificationPanelAsAuthoredAction()')
  })

  it('records a sonification stop before another panel takes its place', () => {
    // Closing the panel first would let the safety effect silence the output,
    // and the take would replay with the sound still on.
    const stop = 'closeSonificationPanelAsAuthoredAction()'
    // System paths: a replay and a flame from Home silence it without
    // recording anything. The live pilot's spotlight goes through
    // `revealSidebar` too, which docs/agent/BUGS.md lists as open.
    const unrecorded = new Set(['revealSidebar', 'openCapability'])
    const nameOf = (node: ts.Node): string => {
      const { parent } = node
      if (ts.isFunctionDeclaration(node)) return node.name?.text ?? ''
      if (ts.isVariableDeclaration(parent)) return parent.name.getText()
      if (ts.isPropertyAssignment(parent)) return parent.name.getText()
      return ts.isJsxExpression(parent)
        ? parent.parent.getText().split('=')[0]!
        : ''
    }
    const recorded: string[] = []
    const visit = (node: ts.Node, owner?: ts.Node) => {
      const inside = ts.isFunctionLike(node) ? node : owner
      if (
        ts.isCallExpression(node) &&
        node.expression.getText() === 'layoutStore.revealPanel' &&
        node.arguments[0]!.getText() !== "'sonification'"
      ) {
        const name = nameOf(inside!)
        if (!unrecorded.has(name)) {
          const before = workspaceAst.text.slice(
            inside!.getStart(),
            node.getStart(),
          )
          expect(before, name).toContain(stop)
          recorded.push(name)
        }
      }
      ts.forEachChild(node, (child) => {
        visit(child, inside)
      })
    }
    visit(workspaceAst)
    expect(recorded.sort()).toEqual([
      'onAudio',
      'onAudioReactive',
      'openRandomizerCard',
      'pickBlendFlame',
    ])
    // Every opener of the blend panel goes through that one function, and says
    // what the flame is for. Breed and Evolve open it under the same title, so
    // a swapped intent would show nowhere else. The sidebar's galleries are
    // handed the function itself.
    expectSomeOpeningToUse(
      'WorkspaceSidebar',
      'pickBlendFlame={pickBlendFlame}',
    )
    const openerOf = (call: ts.Node): string => {
      let node = call.parent
      while (!ts.isFunctionLike(node)) node = node.parent
      const attribute = node.parent.parent
      return ts.isJsxAttribute(attribute)
        ? `${attribute.parent.parent.tagName.getText()} ${nameOf(node)}`
        : nameOf(node)
    }
    const intents = allAstEntries
      .flatMap(({ ast }) => callsWithin(ast))
      .filter((call) =>
        ['pickBlendFlame', 'props.pickBlendFlame'].includes(
          call.expression.getText(),
        ),
      )
      .map((call) => `${openerOf(call)}: ${call.arguments[0]!.getText()}`)
    expect(intents.sort()).toEqual([
      "AdvancedToolsDrawer onBreed: 'breed'",
      "BreedGallery onChangeParent: 'breed'",
      "EvolutionChamber onChangeParent: 'evolve'",
      "WorkspaceBottomBar onBreedFlame: 'breed'",
      "WorkspaceBottomBar onDiffFlame: 'diff'",
      "WorkspaceBottomBar onEvolveFlame: 'evolve'",
      "WorkspaceBottomBar onMorphFlame: 'morph'",
      "WorkspaceBottomBar onPickBlendFlame: 'blend'",
      "openCapability: 'breed'",
    ])
    // closePanels silences it too, and only the reset from Home may use it.
    expect(workspaceAst.text.split('layoutStore.closePanels()')).toHaveLength(2)
  })

  it('keeps symmetry-row follow-cam anchors on the dedicated card', () => {
    expect(allSources).toContain('data-focus-id={affineFocusId(tid)}')
    expect(allSources).toContain('data-focus-id={transformVisibilityFocusId(')
  })

  it('keeps document and transport boundaries honest', () => {
    expect(allSources).toContain("'card-randomize',")
    expect(allSources).toContain(
      'data-focus-id={transformColorRandomizeFocusId(',
    )
    expect(allSources).toContain(
      'Autoplay of a loaded animation, which a recording does not replay',
    )
    expect(allSources).toContain(
      'Stop or discard the recording before opening a Home flame',
    )
    expect(allSources).toContain(
      'if (isSessionRecording()) hideMobileSidebarAsAuthoredAction()',
    )
    expect(allSources).toContain('else setSidebarHidden(true)')
    expect(allSources).toContain('primeEffects: (session) =>')
  })
})
