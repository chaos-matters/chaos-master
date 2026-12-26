// ============================================================
// Tests that a scoped run must never skip
// ============================================================
//
// Data only -- no side effects, nothing to run. Two readers import it:
//
//   scripts/test-changed.mjs                       adds ALWAYS_ON to every
//                                                  scoped selection
//   packages/app/src/alwaysOnTestList.test.ts      fails when a test of the
//                                                  same genre is missing here
//
// It is a separate module precisely so the second reader can exist. A list
// that only the selector reads is a list nobody notices going stale, which is
// how the unenforced Playwright specs rotted (docs/agent/TESTING.md section 4).
//
// `vitest --changed` selects a test file when the module graph joins it to
// something the branch touched. These reach their subject through the
// filesystem instead -- readFileSync, readdirSync, import.meta.glob -- so no
// edge exists and the graph can never select them. `ShellBar.module.test.ts`
// would sit out while `ShellBar.module.css` changed underneath it.
//
// Each entry carries:
//   file    path relative to packages/app
//   why     the reason, for the person deciding whether it can ever be removed
//   genre   'filesystem' -- reads the tree, and the guard test asserts its
//                           detector still flags it. Weaken the detector and
//                           the guard goes red rather than quiet.
//           'breadth'    -- here for coverage, not because it reads the tree.
//                           Not expected to be detected.
// ============================================================

/** @typedef {{ file: string, why: string, genre: 'filesystem' | 'breadth' }} AlwaysOnEntry */
/** @typedef {{ file: string, why: string }} ExemptEntry */

/** @type {ReadonlyArray<AlwaysOnEntry>} */
export const ALWAYS_ON = [
  // Walk every file under src/. Their subject is the whole tree, and the
  // module graph connects them to none of it.
  {
    file: 'src/eagerComputationOrder.test.ts',
    why: 'walks all of src/ with the TypeScript AST for eager-memo temporal dead zones, in one file and across the useWorkspace* hook boundary',
    genre: 'filesystem',
  },
  {
    file: 'src/moduleScopeComputations.test.ts',
    why: 'walks all of src/ for module-scope Solid computations',
    genre: 'filesystem',
  },
  {
    file: 'src/lazyBoundaries.test.ts',
    why: 'walks all of src/ for import() targets that a static import chain from the entry also reaches',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/noEmojiGlyphs.test.ts',
    why: 'walks all of src/ for interface text that a device can draw as an emoji',
    genre: 'filesystem',
  },
  {
    file: 'src/commands/worlds.test.ts',
    why: 'reads all of src/ for a CommandContext built outside commands/worlds.ts',
    genre: 'filesystem',
  },
  {
    file: 'src/commands/builtins/refusals.test.ts',
    why: 'walks src/commands/builtins for a console warning where a command should refuse through rejectArgs',
    genre: 'filesystem',
  },
  {
    file: 'src/alwaysOnTestList.test.ts',
    why: 'the guard for this list: walks all of src/ looking for tests that belong on it',
    genre: 'filesystem',
  },
  {
    file: 'src/oldBrandStrings.test.ts',
    why: 'walks all of src/ for the old brand name outside comments',
    genre: 'filesystem',
  },
  {
    file: 'src/selfHostedFonts.test.ts',
    why: 'walks packages/app and packages/landing for Google font hosts, and reads inter.css, index.html and Base.astro',
    genre: 'filesystem',
  },
  {
    file: 'src/viewTransitionCallers.test.ts',
    why: 'walks all of src/ for document.startViewTransition calls that bypass lib/viewTransition',
    genre: 'filesystem',
  },
  {
    file: 'src/lib/camera2DRotation.test.ts',
    why: 'walks src/, scripts/ and the landing package for <Camera2D> mounts that omit the view rotation',
    genre: 'filesystem',
  },
  {
    file: 'src/fixtureRealism.test.ts',
    why: 'walks the app and core sources and the Playwright specs with the TypeScript AST for flame fixtures and variation tables no real flame matches',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/glassBlurs.test.ts',
    why: 'walks every stylesheet and TSX file under src/ to ratchet literal blurs and pair each backdrop-filter with its -webkit- twin',
    genre: 'filesystem',
  },

  // Read a non-source file the graph has no edge to.
  {
    file: 'src/webmcp/tools/toolCount.test.ts',
    why: 'reads docs/webmcp.md through process.cwd(), so it also needs cwd packages/app',
    genre: 'filesystem',
  },
  {
    file: 'src/utils/audioAnalysis.demoTracks.test.ts',
    why: 'reads the demo tracks in public/audio, which no import reaches, and holds the onsets the file analyzer finds in them',
    genre: 'filesystem',
  },

  // Read a sibling .css or .tsx through the filesystem. Editing the
  // stylesheet alone leaves the test unselected, which is the whole point of
  // the test.
  {
    file: 'src/mainWorkspaceSize.test.ts',
    why: 'reads MainWorkspace.tsx, and its cap in docs/agent/code-metrics.file-caps.json, to hold its line count to a shrink-only ratchet',
    genre: 'filesystem',
  },
  {
    file: 'src/launchNotice.test.ts',
    why: 'reads App.tsx and App.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/glassGate.test.ts',
    why: 'reads glass.module.css to check that the Glass panels gate decides every optionalPanel the same way',
    genre: 'filesystem',
  },
  {
    file: 'src/lib/optionalPanelGlass.test.ts',
    why: 'reads the gate selector from glass.module.css and matches it against optionalPanelGlass for every setting and theme',
    genre: 'filesystem',
  },
  {
    file: 'src/components/WorkspaceSidebar/CustomVariationsSection.test.tsx',
    why: "reads App.module.css to check that a row's buttons show without a mouse",
    genre: 'filesystem',
  },
  {
    file: 'src/components/WorkspaceSidebar/sidebarGlass.module.test.ts',
    why: 'reads App.module.css to check the canvas box beside the glass sidebar and the hooks its captions read',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/glassContrast.test.ts',
    why: 'reads the ink and glass tokens from lumen.css, and the focus ring from index.css and glass.module.css, to measure contrast on each fill and check that Reduce Transparency and More Contrast replace every see-through token',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/glassSurfaces.test.ts',
    why: 'reads every stylesheet to check which surfaces compose which glass primitive, where literal blurs may stay, that no component redefines a glass token or a hook onGlass sets, and that a glass surface with a light fill takes the theme focus ring',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/themeColors.test.ts',
    why: 'reads every stylesheet and source file for var() names nothing sets, and colors.css with glass.module.css to measure the light theme and check the surfaces that stay dark in it',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/designSystem/glassHooks.test.ts',
    why: 'reads glass.module.css with the card, Slider and PaletteSelector stylesheets whose hooks onGlass sets',
    genre: 'filesystem',
  },
  {
    file: 'src/components/Arcade/ArcadeHub.module.test.ts',
    why: "reads ArcadeHub.module.css, HomeTab.module.css and lumen.css to check that both pages leave the deck layout's navigation rail the same room and lie under its More list",
    genre: 'filesystem',
  },
  {
    file: 'src/components/Home/HomeTab.module.test.ts',
    why: "reads HomeTab.module.css to check that the section rail clears the floating shell bar by the page's own clearance",
    genre: 'filesystem',
  },
  {
    file: 'src/components/Shell/ShellBar.module.test.ts',
    why: 'reads ShellBar.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/TouchSurface/EditorRail.module.test.ts',
    why: "reads EditorRail.module.css, App.module.css for the canvas's slide under the sheet, and lumen.css for the sheet's easing",
    genre: 'filesystem',
  },
  {
    file: 'src/components/SpotlightTour/SpotlightTour.module.test.ts',
    why: 'reads SpotlightTour.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/SpotlightTour/SpotlightTour.arrow.test.tsx',
    why: "reads the arrow's box and pull from SpotlightTour.module.css",
    genre: 'filesystem',
  },
  {
    file: 'src/components/TouchSurface/tokens.test.ts',
    why: 'readdirSync over the TouchSurface/ and Shell/ stylesheets',
    genre: 'filesystem',
  },
  {
    file: 'src/components/TouchSurface/TabletDeck.module.test.ts',
    why: 'reads TabletDeck.module.css, App.module.css and lumen.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/ExportJobs/ExportJobTracker.module.test.ts',
    why: 'reads ExportJobTracker.module.css and the blues in colors.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/TouchSurface/TouchSurface.module.test.ts',
    why: 'reads TouchSurface.module.css and the Duel/ScrubField.module.css whose hooks it sets',
    genre: 'filesystem',
  },
  {
    file: 'src/components/ProgressBar/progressBarCss.test.ts',
    why: 'reads ProgressBar.module.css for the rule that keeps the export card off the tablet deck',
    genre: 'filesystem',
  },
  {
    file: 'src/components/Arcade/pilotOverlayCss.test.ts',
    why: 'reads PilotOverlay.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/Arcade/pilotSpotlightCss.test.ts',
    why: 'reads PilotSpotlight.module.css and PilotOverlay.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/ClashStage/ClashStage.test.tsx',
    why: 'reads ClashStage.module.css for the caption stacked over the controls',
    genre: 'filesystem',
  },
  {
    file: 'src/components/Duel/duelChipsCss.test.ts',
    why: 'reads DuelChips.module.css and DuelChips.tsx',
    genre: 'filesystem',
  },
  {
    file: 'src/components/Home/HomeTab.community.test.ts',
    why: 'reads HomeTab.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/LoadFlameModal/dropzoneStyles.test.ts',
    why: 'reads LoadFlameModal.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/SessionRecorder/SessionRecorderSizing.test.ts',
    why: 'reads four SessionRecorder stylesheets',
    genre: 'filesystem',
  },
  {
    file: 'src/components/HelpModal/HelpModal.module.test.ts',
    why: 'reads HelpModal.module.css and GlassPanelsSetting.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/components/DocumentationModal/DocumentationModal.module.test.ts',
    why: 'reads DocumentationModal.module.css',
    genre: 'filesystem',
  },
  {
    file: 'src/styles/touchDragSelection.test.ts',
    why: 'reads the preflight and the slider and scrub stylesheets where a touch drag starts',
    genre: 'filesystem',
  },
  {
    file: 'src/pages/Benchmarks/BenchmarksPage.module.test.ts',
    why: 'reads BenchmarksPage.module.css',
    genre: 'filesystem',
  },

  // Enumerate a directory at run time, so a new or edited entry in it is
  // invisible to the graph.
  {
    file: 'src/recorder/synthesize/corpus.test.ts',
    why: 'import.meta.glob over the .flame fixtures it plans, and readdirSync over an external corpus',
    genre: 'filesystem',
  },
  {
    file: 'src/commands/dispatchedCommandIds.test.ts',
    why: 'walks all of src/ for command ids dispatched by name and asks the registry about each',
    genre: 'filesystem',
  },
  {
    file: 'src/hooks/galleryPreviewWiring.test.ts',
    why: 'import.meta.glob over MainWorkspace for how it wires the gallery hover preview',
    genre: 'filesystem',
  },
  {
    file: 'src/recorder/uiCoverageRatchet.test.ts',
    why: 'import.meta.glob over the recorder sources',
    genre: 'filesystem',
  },
  {
    file: 'src/flame/flameXml.golden.test.ts',
    why: 'import.meta.glob over the .flame fixtures',
    genre: 'filesystem',
  },

  // Golden record of the ORDER of random draws across the flame subsystem.
  // Any module pulling from the shared source can move it with no import edge
  // reaching this file.
  {
    file: 'src/flame/breedFlame.golden.test.ts',
    why: 'golden record of breeding draw order across the flame subsystem',
    genre: 'filesystem',
  },

  // Golden record of every IFS compute shader. The graph reaches the modules
  // that write the shaders, but not the record: a regenerated record alone
  // would otherwise go unchecked until main.
  {
    file: 'src/flame/ifsPipeline.wgslGolden.test.ts',
    why: 'golden record of every IFS shader, the proof that a flame without clash teams compiles exactly as before; reads its fixtures through node:fs',
    genre: 'filesystem',
  },

  // Not a filesystem test. On the list because constructing the whole app
  // tree is the cheapest check that a change did not break mounting, and a
  // few seconds is worth it on every pull request.
  {
    file: 'src/App.integration.test.tsx',
    why: 'constructs the whole app tree, so it catches a broken mount whatever caused it',
    genre: 'breadth',
  },
]

/**
 * Tests the guard's detector flags that deliberately do NOT need to run on
 * every pull request -- a test that merely mentions `readFileSync` in a
 * fixture string, say. It should stay hard to add to: an entry here is a
 * promise that the module graph really does reach this test's subject.
 *
 * @type {ReadonlyArray<ExemptEntry>}
 */
export const EXEMPT = [
  {
    file: 'src/test/cssModule.test.ts',
    why: 'flagged only because it imports test/cssModule.ts, which reads stylesheets for the tests that use it; this test reads no file, holds that module to fixtures written inline, and imports it directly, so the module graph selects it whenever the module changes',
  },
]
