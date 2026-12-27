# Changelog (developer / detailed)

Full, granular change history with per-patch detail and internal notes. This is
the developer reference and is NOT shown in the app. The concise, user-facing
changelog surfaced in the About panel lives in `CHANGELOG.md`.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.17] - 2026-12-27

Flame atlas (`/flame-atlas`), self-hosted Inter, asking before web analytics
starts and a Settings toggle, two-year short links with a dedicated expired
message, single-Undo flame loads with animation state, faster colour/audio
redraws, and workspace/command/recorder cleanups. No change to Worker bindings,
D1 migrations, secrets or `wrangler.jsonc`, so a deploy needs no manual step.

### Added

- **flame atlas:** standalone fullscreen `/flame-atlas` page with five 3D
  flame worlds (`Sol`, `Verdant`, `Ember`, `Tide`, `Irchiinnuss`), live WebGPU
  rendering for the selected world and WebP posters with Canvas2D starfield
  and orbit paths for the stage, guided passage, fullscreen, world details
  inspector, isolate mode and local discovery storage
  (`pages/FlameAtlas/`, `routing/appPath.ts`, `routing/pageLinks.ts`,
  `routing/staticEntries.ts`). Linked from `SoftwareVersion` and the touch
  More menu (`components/Shell/moreMenuItems.ts`), using the same Recents and
  running-take leave guards. Small worlds stack above the live canvas on
  phones, guided passage keeps a single play/end button and departs
  immediately, controls use the app's glass and button tokens, and the GPU
  error banner sits below the details panel
- **touch:** `PlaybackButton` under the phone top pill (`TouchHUD.tsx`) and in
  the tablet inspector header (`TabletInspectorDeck.tsx`) to pause and resume
  an active flame animation; disabled from starting playback while a video
  render runs
- **analytics:** shared decision table, region/timezone lists and
  first-party answer cookie (`packages/core/src/analytics/`: `regions.ts`,
  `decision.ts`, `answerCookie.ts`, up to 182 days on `la_analytics` /
  `la_analytics_dev`), and framework-free runtime
  (`lib/analytics/analytics.ts`) reading `/cdn-cgi/trace` when the clock is
  outside asked regions, holding up to 32 events during lookup, expiring
  Google Analytics cookies when asking or declining, honouring `ga-disable-*`
  and syncing answers across tabs on `pageshow` / `focus` / `visibilitychange`
- **analytics UI:** lazy-loaded bottom strip (`components/AnalyticsBar/`,
  mounted via `lib/telemetry.ts`) with reserved viewport space
  (`lib/analytics/barSpace.ts`, `--la-analytics-bar`, `--la-stage-h`, timeline
  height capped against `stageHeight()`), stepping aside in show mode and
  while a touch keyboard is open, plus the **Google Analytics** checkbox in
  Settings (`components/HelpModal/AnalyticsSetting.tsx`). Preview builds work
  without a GA id via `VITE_ANALYTICS_PREVIEW=true`; native builds exclude
  the chunk. EARS spec in `docs/specs/analytics-consent.ears.md` and CI e2e
  coverage in `tests/analytics-consent.ci.spec.ts`
- **undo & autosave:** `lib/loadUndo.ts` and `useWorkspaceAutosave.ts`
  (`loadUndoSessions`) carry a load's outgoing animation tracks, timeline
  config, enabled state and timeline visibility across Undo/Redo, keeping
  separate autosave sessions on both sides of the load without overwriting
  other Recents entries; `lib/initialFlame.ts` tracks the initial flame so a
  workspace that opens directly on a welcome or share flame writes no stray
  undo step (`docs/specs/timeline-and-audio-modulation.ears.md`)

### Changed

- **short links:** shared constants and helpers in `lib/shortLink.ts`
  (`SHORT_LINK_TTL_DAYS = 730`, `SHORT_LINK_STORE_TTL_SECONDS` for deletion up
  to 90 days after expiry). `POST /api/shorten` stores `{ until }` metadata at
  two years and sets KV expiration 90 days past `until`; `POST /api/og/:key`
  writes `og:<key>` preview text with `SHORT_LINK_STORE_TTL_SECONDS`;
  `GET /api/shorten/:id` answers `410 { error: 'expired' }` once `until` passes
  (entries without metadata stay live until KV evicts them); `/?s=` falls back
  to the default card on expired links. `ShareLinkModal` reads
  `SHORT_LINK_TTL_DAYS` to display "after 2 years", and `App.tsx` surfaces
  `SHORT_LINK_EXPIRED_MESSAGE` on 410
- **fonts:** vendored Inter's seven variable woff2 subsets, `inter.css` and
  `OFL.txt` under `packages/app/src/assets/fonts/inter/`; `styles/index.css`
  imports `inter.css` and `index.html` preloads `inter-latin.woff2`. Worker
  CSP (`worker/middleware/securityHeaders.ts`) drops Google Fonts hosts from
  `font-src` and `style-src`. Enforced by `selfHostedFonts.test.ts` and a
  post-build CI check in `.github/workflows/node.js.yml`
- **perf (canvas):** `flame/adaptiveFilter.ts` runs density estimation and
  adaptive blur only when points were added or cleared, or when
  `densityEstimationQuality` or `estimatorCurve` changed (`Flam3.tsx`).
  `createTimestampQuery.ts` ignores zero-point redraws (`div === 0`) when
  estimating per-iteration GPU time without hardware timestamps
- **perf (audio):** `flame/frameBrightnessPass.ts` reads back the frame light
  factor only after a frame has stood for 58 ms (`STANDS_MS`) rather than on
  every music tick, re-presenting a held still picture around 15 times a second
- **commands:** centralized command context construction in
  `commands/worlds.ts` so every world (editor, live replay, artwork export,
  synthesis sandbox, duel seat, Home portal) explicitly grants or denies each
  capability; moved narration, recording log, export queue
  (`utils/exportQueueState.ts`) and Glide switches onto the context with an
  ESLint rule blocking direct module imports in `commands/builtins`; dropped
  unused `camera.center()` from `CommandContext`; moved artwork export
  timeline helpers into `recorder/replayVideoTimeline.ts`
- **workspace refactors:** gallery hover previews render via a canvas-only
  signal (`useWorkspaceBlendPick.ts`, `utils/blendWeights.ts`) instead of
  mutating the open flame; unified sidebar panel visibility in
  `workspaceLayoutStore.ts` (`revealPanel`, `closePanels`); unified
  `pickBlendFlame(intent)`, `loadRandomizerFlame` / `guardRandomizer`, and
  palette-level extra undo effects (`replayPaletteState.ts`,
  `useWorkspacePalette.ts`); moved lazy modals and `AppProps` out of
  `MainWorkspace.tsx` (`lazyModals.ts`, `mainWorkspaceProps.ts`); removed
  unused `onSonification` prop on `AdvancedToolsDrawer` and dead
  `extractFlameVariationTypes`; broke circular import between `AnalyticsBar`
  and `lib/telemetry.ts`
- **deps & tooling:** `vite` 8.3.8 -> 8.4.6, `vite-plugin-solid` 2.11.10 ->
  2.11.17, `vitest` and `@vitest/coverage-v8` 5.1.0 -> 5.1.2, `esbuild` 0.28.1
  -> 0.28.2, `vite-bundle-analyzer` 1.3.6 -> 1.3.9; `solid-js` 1.9.20 ->
  1.9.21, `valibot` 1.4.2 -> 1.6.0, `structurajs` 0.12.6 -> 0.12.10,
  `wgpu-matrix` 3.4.2 -> 3.4.3, `marked` 18.0.4 -> 18.4.4, `dompurify` 3.5.0
  -> 3.5.2, `dexie` 4.4.2 -> 4.4.7, `fflate` 0.8.3 -> 0.8.4, `mathjax` 4.1.2
  -> 4.1.3, `acorn` 8.16.0 -> 8.19.2, CodeMirror packages, `fake-indexeddb`
  6.2.5 -> 6.2.9 and `@webgpu/types` 0.1.69 -> 0.1.74; `typescript-eslint`
  8.56.1 -> 8.77.0, `eslint-plugin-import-x` 4.16.1 -> 4.20.4,
  `eslint-plugin-security` 4.0.1 -> 4.2.1, `eslint-plugin-simple-import-sort`
  12.1.1 -> 14.0.0, `eslint-import-resolver-typescript` 4.4.4 -> 4.4.6, and
  `prettier` 3.8.1 -> 3.10.3 (reformatted 50 files). Dropped unused
  `@solid-primitives/upload`, `@codemirror/lang-javascript`,
  `@codemirror/theme-one-dark`, `eslint-plugin-solid` (app) and `structurajs`
  (core). Pinned `wrangler` at exact `4.157.0` (`docs/agent/MISTAKES.md`)
- **tests:** added `MainWorkspace` behavioral test net across CI Playwright
  specs (`tests/workspace-*.ci.spec.ts`, `tests/workspaceNet.ts`), unit tests
  for hover readers (`hoverPreviewReaders.test.tsx`), randomizer handlers
  (`MainWorkspace.randomizer.test.ts`), and recorder UI intent pinning
  (`uiCoverageRatchet.test.ts`)

### Fixed

- **undo & recorder:** every flame load (gallery, file/drop, Home, welcome,
  New Flame, Migration, logo generator, 2D/3D switch, ancestry tree,
  population simulator, late-resolving share links) restores the outgoing
  flame and animation on one Undo (`MainWorkspace.tsx`, `lib/loadUndo.ts`),
  ancestry/simulator loads clear the previous flame's animation instead of
  playing it over the new flame, and the recorder captures a timeline-moving
  Undo as a workspace snapshot with accompanying Pause and visibility steps
  (`commands/builtins/history.ts`, `recorder/recorder.ts`, `streamState.ts`)
- **sidebar:** `revealPanel` always shows/slides in the sidebar and closes
  any diff view so Blend, Morph, Breed, Evolve, Diff, Audio Reactive and
  Sonification appear immediately; `CanvasViewport.tsx` stops bottom-bar
  clicks from closing the sidebar on narrow windows; CSS anchors the narrow
  sidebar above the bottom bar, lowers floating actions behind it and hides
  the 3D orientation gizmo in portrait (`App.module.css`,
  `FloatingActions.module.css`, `OrientationGizmo.module.css`)
- **camera:** zoom readout and `Ctrl+0` run `camera.center` via `asOneEdit`
  (`writeAsOneEdit` in `createStoreHistory.ts`) so one Undo reverts both
  position and zoom (`commands/builtins/camera.ts`, `ViewControls.tsx`)
- **export:** `ExportPngDialog` pauses playback on open and on render start
  via `pausePlayback.ts`, covering phone, tablet and `Ctrl+E` entry points
- **ancestry:** `AncestryTreeModal` disables **Load selected** only when the
  picked node matches the open flame (`selectedIsOpen`), not whichever node
  holds tree focus
- **gallery:** `LoadFlameModal.module.css` lets `.item-desc` shrink from
  `flex: 1 1 0` so flame names keep space on narrow tiles
- **sidebar:** custom variation row actions stay visible on touch devices (at
  32 px) and under `:focus-visible`, with `Copy` and `Cross` icons for
  Duplicate and Delete (`App.module.css`, `CustomVariationsSection.tsx`)
- **hover preview:** flying in 3D while a Breed tile is hovered ends the
  preview and keeps the camera move, and hovered Breed children omit the open
  flame's final transform (`useWorkspaceBlendPick.ts`, `MainWorkspace.tsx`)
- **welcome:** wide mouse viewports raise `.card` to `height: 88%` /
  `max-height: min(46rem, 100%)` so the guided tours column no longer clips
  Support and the version row (`WelcomeScreen.module.css`)
- **touch:** `createPinchHandler.ts` ends active pinches on `touchcancel` so
  interrupted gestures do not jump on the next pinch
- **commands:** artwork export no longer leaks a take's narration into
  `arcade_status` (`commands/builtins/lesson.ts`)

## [0.9.16] - 2026-12-25

The first feature release since 0.9.13: 0.9.14 and 0.9.15 only moved
dependencies. Audio with a comfort setting, a recorder on phones and tablets,
show mode, videos of the music alone, and the fixes from three rounds of
checks (#185 to #216). No change to the worker's bindings, its database or
its routes, so a deploy needs no manual step.

### Added

- **audio:** the comfort governor. Every audio-driven target moves at a
  per-second cap from the Subtle, Standard or Intense preset, in the editor
  and in both export paths, and a target that leaves the wiring eases home
  (`comfort/`, `utils/audioModulator.ts`) (#192)
- **audio:** a whole-frame brightness limiter: a compute pass measures the
  mean light of the graded picture and holds what the music adds to the
  preset's cap per half second (`flame/frameBrightnessPass.ts`,
  `comfort/frameBrightness.ts`) (#195)
- **audio:** share links and Recents carry the wiring the user made; a link
  opens with audio off (#192)
- **export:** a video from a track alone: without keyframes the range is the
  track's length (`components/ExportPngDialog/videoRange.ts`) (#213), and a
  Sound row says what the video gets (#211)
- **show mode:** `components/ShowMode`: the chrome is hidden and inert, not
  unmounted, and `blockShowMode` keeps it out where its way back would be
  covered (#212)
- **audio:** Ember Drift and Cyber Pulse in the audio panel (#211)
- **bench:** `pnpm bench`, an A/B performance runner for startup, GPU, UI and
  shader compile times (`scripts/bench`) (#187)
- **recorder:** one start and stop for the dock and the touch layouts
  (`recorder/personTake.ts`); Record and Stop and save in the phone rail's
  More, with a recording dot on the More button; the dock on the tablet deck,
  hidden by default on `recorder/deck-visible`; a Stop chip over Home and the
  Arcade while a take runs behind them

### Changed

- **audio:** exposure and zoom rows hold factors on the flame's own value.
  Older wiring is restated once, on the flame it opens with
  (`utils/audioWiringUpgrade.ts`) (#192)
- **audio:** band levels span [0, 1] in decibels against each band's own
  range, beats and onsets are picked against a local threshold at the real
  frame rate, and the microphone is analysed raw, Hann-windowed and on the
  audio clock (#192)
- **deps:** TypeGPU 0.12.0 to 0.12.12 with its plugins (#186), Vite 8.3.5 to
  8.3.8 for GHSA-p4f5-76q4-ffq7 (#193), semver and postcss-selector-parser
  patches (#209)
- **canvas:** the first measured size is taken on the next task instead of
  after the 200 ms resize debounce, so the first frame comes sooner (#191)
- **editor:** the canvas draws nothing while Home, the Arcade hub or a duel
  covers it, and those pages keep Tab to themselves (#201)
- **lint:** eslint gets a 6144 MB heap, and built bundles stay out of its
  program (#185)

### Fixed

- **export:** a main-canvas video draws its frames over the open flame and
  never into it, so autosave, Recents, history and edits made meanwhile see
  the flame as it is (`utils/exportedFlame.ts`) (#196)
- **export:** sound in AAC where the browser encodes it and in Opus
  otherwise, cut or looped to the video's length, with the encoder's last
  chunks waited for (`utils/audioExport.ts`) (#211)
- **recorder:** Randomize and Mutate from the rail, the deck and the agent
  tools store the flame they made instead of a seed; a glide cut short ends
  its step where the flame stopped; Art Director and Arena loads are steps
  (#197)
- **recorder:** an artwork video of a 3D take runs the editor's auto-exposure
  and roll rules (`recorder/replayVideoView.ts`) (#198)
- **recorder:** a step the editor refuses is skipped with its reason, and a
  take names the audio file it needs (`recorder/replaySkip.ts`) (#200)
- **commands:** a handler that refuses says why through `rejectArgs`;
  `execute_command` and the generator tools answer with the reason, spend no
  Arcade step and add nothing to the take (#200)
- **home:** on the phone's section rail only the sections scroll, so Back to
  the editor stays in view (#205)
- **drop:** a `.json` that holds a flame opens as that flame, with its
  animation and wiring (#192)
- **flames:** a damaged animation is read in one place
  (`utils/animationPayload.ts`), and the flame opens without it (#200)
- **share:** one short link per setting and one picture for all cards; copy
  buttons report what the clipboard did (`utils/clipboard.ts`) (#199)
- **worker:** `$` patterns in a flame's name stay literal in the card text, and
  a card's expired text is written again (#188, #202)
- **worker:** the CSP lets the export card play a finished video (`media-src`
  blob:) and MathJax load its zero-width font (`font-src` data:), and the
  Permissions-Policy drops `browsing-topics`, which browsers warn about (#202)
- **variations:** Tunnel, Flora and Apollony no longer pass a negative base to
  `pow()` (BUGS row 67) (#189)
- **gizmo:** an axis click takes the short way round; an agent's exposure
  moves the base Auto exposure works from; removing the palette after a
  Mutate keeps the colours on screen; cleared timeline boxes keep their value
  (#204)
- **touch:** 44 px targets across Home, dialogs, the hub, the gallery, the
  Benchmark Lab and the explorer, and a vertical swipe that starts on a
  slider scrolls (`utils/rangeTouchHold.ts`) (#188, #205)
- **theme:** contrast fixes for both themes, measured per text and icon
  (#207, #208)
- **home:** no freeze when the last section scrolls in with reduced motion on
  (#206)
- **tour:** a step's timers stop when the tour unmounts (#210)
- **arcade:** a take is named after its mode from one table, so Beats is no
  longer filed as a lesson (`arcade/pilotActions.ts` `TAKE_KIND`), and
  `notePilotStep` never answers below 0 (#216)
- **arena, duel:** a reroll draws from the archetypes not in the slot
  (`webmcp/tools/arenaArchetypes.ts` `rerollOpponent`), and the stage keeps
  the last live verdict until the card has its own (#216)
- **menu:** the version menu has the keys of a menu (`utils/menuKeys.ts`), and
  the 3D camera leaves a menu item's keys alone (`keyBelongsToTarget`) (#216)
- **export:** the main canvas's progress card centres beside the tablet deck
  (`--trailing-cover`) (#216)
- **recorder:** leaving for the explorer, the Benchmark Lab or a dropped
  deep-zoom picture asks first while a person's take records, and a yes saves
  the take before the tab leaves (`routing/pageLinks.ts` `guardRunningTake`);
  the `beforeunload` prompt covers a person's take as well as an agent's
- **recorder:** a draft of a person's running take is kept in the sessions
  database (`recorder/takeDraft.ts`, new `drafts` table), written at most once
  a second while it changes and committed at once on `pagehide` and when the
  page is hidden; the next start saves a draft no tab holds the Web Lock for
- **recorder:** an undo or redo of an entry older than the take records its
  resulting flame, or flame and timeline, instead of a "not captured" mark
  (`commands/builtins/history.ts` `recordableHistoryTarget`)
- **import:** the summary counts the flames stored without a damaged
  animation (`utils/flameImport.ts` `withoutAnimation`)
- **drop:** `.flame` and `.xml` files dropped on the canvas go through
  `readSingleFlameFile`, as in the Load Flame dialog
- **webmcp:** `execute_command` passes on the reason when the state a stopped
  replay leaves makes a command refuse (`commands/registry.ts`
  `runLiveCommand`)
- **modals:** a window whose chunk does not load is fetched again on the next
  click and says so (`WorkspaceModalsHost/lazyModals.ts` `lazyWindow`), with
  the stylesheets that failed (`lib/withStyles.ts`)
- **explorer:** Save PNG reports a missing or unreadable picture, one still
  waiting for its orbit included (`explorerDisplays.ts` `markPixels`), and a failed
  read-back destroys its staging buffer
- **logo:** the favicon is made in one place (`utils/icoFromPng.ts`), which
  decodes the picture once and revokes its object URL
- **export:** a track that fails to encode leaves a silent video instead of
  none: the sound is encoded before the MP4 is laid out, and `soundLost` on
  `EncodeResult` tells the tracker and the toast (`utils/audioExport.ts`)
- **export:** keyframes on frame 0 alone keep the timeline's length with music
  loaded (`utils/exportRequests.ts` `defaultExportFrameRange`)
- **show mode:** blocked while the GPU is gone, a flame failed to draw, the
  audio wiring editor is open or the welcome screen shows, and the bare F key
  leaves the hidden sidebar alone (`blockShowMode` callers)

## [0.9.15] - 2026-12-10

A dependency-only patch: the 18 open Dependabot alerts on upstream, in 7
packages, all closed, and the two high advisories `pnpm audit` adds. No
application code changes. Every version the lockfile adds was published at
least 7 days before the release, because the lockfile reaches CI jobs that
hold signing secrets and the Cloudflare token. Newer patches inside the same
ranges (tar 8.1.7, glob 14.0.9, minimatch 11.0.12, lru-cache 11.6.0, all from
the last two days) were held back; the versions taken are at or above every
first patched release.

### Security

- **deps:** dompurify 3.4.17 -> 3.5.1 (GHSA-hrxw-jjj6-2g2j high,
  GHSA-qm7q-q8h9-jg8q). The behaviour changes in 3.5 concern DOM node and
  `IN_PLACE` input; `sanitizeRichHtml` passes a string.
- **deps:** solid-js 1.9.18 -> 1.9.20 in app and landing, the latest 1.x.
  No advisory; seroval stays on 1.6.12.
- **deps:** tar 7.5.22 -> 8.1.0 through a new override,
  `@capacitor/cli>tar` ^8.0.0 (ten advisories: GHSA-p96f-8xj2-g85p,
  GHSA-ph3c-p786-j4rp, GHSA-rgjp-p5j7-w36x, GHSA-jmj2-9c5q-vw73,
  GHSA-3wwj-8j6r-q339, GHSA-4pf9-5fpx-xmr6, GHSA-72fp-85cc-g945,
  GHSA-6wwr-g865-f46r, GHSA-98v3-7xjr-fg83, GHSA-25mm-r35j-6hgm). The
  Capacitor cli is the only package that uses tar, and neither 8.6.3 nor
  9.1.1 asks for tar 8; 7.x has no fix for the 8.0.0 advisories. tar 8
  rewrote the API, but the cli calls only `extract({ file, cwd })`, which
  it keeps. All five template archives extract to the same files, modes
  and sizes as with GNU tar, and `cap add android` and
  `cap add ios --packagemanager SPM` succeed. The 9.1.2 nightly of the cli
  asks for tar ^8.0.2, so the override can go once the app is on a
  Capacitor release that does.
- **deps:** cross-spawn 7.0.6 -> 7.1.2 within range (GHSA-m6qr-m48x-3xhh),
  under eslint, execa and @ionic/utils-subprocess
- **deps:** glob 14.0.3 -> 14.0.7: the `rimraf>glob` override moves to
  ^14.0.6 (GHSA-qxr8-q827-836c), as rimraf 6.1.4 still asks for ^14.0.3.
  Its minimatch moves 11.0.4 -> 11.0.10 within range (GHSA-cf2h-pxjq-68xw,
  GHSA-hqmv-qgp3-jx75).
- **deps:** ws 8.21.0 -> 8.23.1: the `ws` override moves to ^8.23.0
  (GHSA-37g9-w4hg-h9qr high, under happy-dom). nanoid 3.3.16 -> 3.3.20
  within range (GHSA-2v37-7h3g-55p8 high, under
  typescript-plugin-css-modules), the release already in the lockfile.
  Dependabot had dismissed both as development-only.
- **deps:** astro 7.4.5 -> 7.4.7 (GHSA-r3h5-4585-7x3w) and
  @astrojs/solid-js 7.0.2 -> 7.1.2 (GHSA-jmv2-qgxf-f995) in the landing.
  Both are the first fixed releases: the later patches ask for a newer vite
  than the 8.3.5 the app and landing share, and @astrojs/solid-js 8 needs
  Solid 2.
- Left open, with no Dependabot alert and no fix in range: `pnpm audit`
  still reports eight moderate findings: minimatch 10.2.6 under
  typescript-eslint, eslint-plugin-import-x and Stryker
  (GHSA-g3hv-75wg-m249, whose alert #198 GitHub withdrew, and
  GHSA-c859-jr93-m5j4), fixed only in 11; and css-what 6.2.2 and 7.0.0
  under svgo (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
  GHSA-9j36-46c5-8qff, published on the release day), fixed only in 8.1.

## [0.9.14] - 2026-11-03

A dependency-only patch: the open Dependabot advisories on upstream, closed in
one pull request (#181). No application code changes.

### Security

- **deps:** dompurify 3.4.13 -> 3.4.17 (GHSA-cg2g-xh64-v4q7 critical,
  GHSA-mrv2-3pqr-j5jr, GHSA-p98j-92pf-mc4p, GHSA-6688-9rhm-gjv2,
  GHSA-c6gr-qvv4-5v3f)
- **deps:** solid-js 1.9.11 -> 1.9.18 in app and landing; it carries seroval
  1.5.4 -> 1.6.12 (GHSA-p6vx-979v-rg4c critical, GHSA-7rv5-mrxv-xcr9,
  GHSA-97r2-qh9m-474h)
- **deps:** vite 8.3.0 -> 8.3.5 (GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg,
  GHSA-9jrq-w75r-8gcw and the launch-editor advisories GHSA-587h-7wmj-h5pm,
  GHSA-r825-w8mm-5pxw, GHSA-698v-4r3x-3vcv)
- **deps:** vitest 5.0.1 -> 5.1.0, with @vitest/coverage-v8 pinned to match in
  app and core (@vitest/mocker GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp)
- **deps:** happy-dom 20.10.2 -> 21.0.4 (GHSA-834v-8h66-3h79 host code
  execution, GHSA-c8p4-j97h-3vg8 SSRF, GHSA-5fpq-26gf-qwcr). 21 stops loading
  CSS files and iframes by default; the tests never did.
- **deps:** wrangler 4.103.0 -> 4.157.0 in app and landing; its miniflare moves
  sharp 0.34.5 -> 0.35.5 (GHSA-wq5f-xc86-pv6w, GHSA-rgj7-g3m4-5g8c,
  GHSA-f88m-g3jw-g9cj)
- **deps:** Capacitor cli, core, android and ios 8.5.2 -> 8.6.0; the cli's
  xcode 4 no longer depends on uuid 7.0.3 (GHSA-w5hq-g745-h8pq)
- **deps:** astro 7.3.2 -> 7.4.5 (GHSA-mpr7-6m5w-76rw), which carries devalue
  5.8.1 -> 6.0.3 (eight advisories), smol-toml 1.9.1, svgo 4.1.0 and zod 4.6.7
- **deps:** overrides: undici ^7.30.1 (sixteen advisories), rimraf>glob
  ^14.0.2 (GHSA-3g3m-2fjr-6pw4) and typed-rest-client>qs ^6.16.1 (four
  advisories); the parents pin older releases
- **deps:** within range: browserslist 4.29.5, baseline-browser-mapping
  2.11.35, brace-expansion 1.1.21 and 5.0.12, fast-uri 3.1.9, js-yaml 4.3.2,
  postcss-selector-parser 7.1.7, source-map-js 1.2.2, svgo 3.3.5
- Stays open: minimatch below 11.0.1 (GHSA-g3hv-75wg-m249, medium, alert
  #198), in dev tooling only: 3.1.5 under eslint 9 and its config packages,
  10.2.5 under typescript-eslint, eslint-plugin-import-x and Stryker. Their
  latest releases still ask for minimatch 10 or older, and an override would
  break lint: 11 removed `makeRe()`, which eslint and import-x call, and the
  3.x callers expect the CommonJS export to be a function. The alert closes
  once all four move to minimatch 11.

## [0.9.13] - 2026-10-31

The fork's work since 0.9.11, Komediruzecki/chaos-master-fp #73 to #159, landed
as one commit per feature or real bug: fixes to a feature are folded into it,
and each commit's message lists the commits it squashes. 0.9.12 was a native
test build only (`mobile-v0.9.12`), so its changes are counted here. One line
per commit, in the order they landed, with the fork PRs it came from; the
user-facing summary is in `CHANGELOG.md`.

### Added

- **app,core:** implement dynamic variation editors and phase 6 next-gen
  features (fp#73)
- **arcade:** implement beats mode, bundled audio tracks, and webmcp tools
  (fp#74)
- **arcade:** implement evolutionary art director mode and webmcp tools (fp#75)
- **arcade:** Arena mode, with grounded stats, 2D and 3D fight choreography and
  the champion card (fp#76)
- **touch:** the mobile bottom surface, the tablet split layout and the touch
  galleries (fp#77)
- **arena:** C1 to C8 symmetry in the clash arena, with the shared flame gallery
  picker (fp#77)
- **docs:** the documentation and help panel redesigned, and About becomes
  Settings and More (fp#77)
- **seo:** an llms.txt on both hosts, and keep the review deploys out of search
  (fp#79)
- **export:** make motion blur actually blur, offscreen and on the main canvas
  (fp#91)
- **mobile:** the Capacitor iOS and Android shell, native build mode and mobile
  CI (fp#94)
- **landing:** privacy notice and support pages (fp#94)
- **app:** Lumen Apeiron design tokens, direction D2 (fp#95)
- **native:** the editor rail, top bar and tablet deck (Phase A) (fp#95)
- **shell:** the shell, back and lifecycle (Phase B) (fp#96)
- **export:** scripted export and playback, and a loaded animation fits the
  timeline (fp#99, fp#102)
- **recorder:** synthesized creation replay (fp#100, fp#102)
- **glide:** Glide between flame states, live, in replays and in their exports
  (fp#100, fp#102)
- **arcade:** Glide in Teach, Cinema and Beats, agent Glide switches, and a
  share card that follows the camera (fp#103, fp#104)
- **explorer:** a deep-zoom Mandelbrot and Julia explorer at /explore (fp#108,
  fp#153)
- **arcade:** leaving or reloading asks first while an agent's take records
  (fp#138)
- **clash:** Flame Clash phase 1, a scripted bout on its own stage at /clash
  (fp#125)
- **glass:** glass panels across the app, on by default; production keeps its
  blur (fp#126)
- **explorer:** a saved picture reopens its place when dropped, and the explorer
  gains undo and redo (fp#154)
- **explorer:** Back walks your jumps, and leaving for the explorer asks at a
  full Recents (fp#158)
- **editor:** leaving for the Benchmark Lab asks first when Recents is full

### Changed

- **app:** modularize MainWorkspace with ModalsHost, CanvasViewport, BottomBar,
  and WorkspaceSidebar (fp#73)
- **app:** encapsulate UI state into workspace layout, selection, and export
  stores (fp#73)
- **app:** enforce visibility gating and cross-browser preview layout across
  galleries (fp#73)
- **flame:** extract interactive and export render loops into renderDrivers
  (fp#73)
- **worker:** decompose monolithic worker into routes and middleware (fp#73)
- **core:** extract @chaos-master/core pure monorepo package (fp#73)
- **arch:** eliminate circular deps, decompose builtins, split workspace, and
  enforce complexity (fp#73)
- **workspace:** decompose MainWorkspace into focused hooks (fp#78)
- **commands:** modularize flame command registry and reduce complexity (fp#78)
- **render-driver:** decompose export loop and eliminate complexity warning
  (fp#78)
- **recorder:** decompose focus hints, focus prep, and session recording into
  modular helpers (fp#78)
- **timeline:** decompose clash choreography and timeline track application into
  modular subroutines (fp#80)
- **webmcp:** decompose the WebMCP tools and the clash simulation into modules
  (Phase 9) (fp#81)
- modularize audio analysis modulation and wiring shortcuts (Phase 10) (fp#82)
- decompose benchmark lab, runner, and modal card renderer (Phase 11) (fp#83)
- **arena:** modularize ArenaOverlay and duelActions routines (fp#84)
- **flame:** modularize breeding crossover and mutation operators (fp#86)
- break both import cycles so pnpm arch exits 0 (WP1) (fp#114)
- **wp2:** hygiene sweep: dead files, core twins, tests that could not fail,
  stray e2e, sidebar stub (fp#115)
- **WP3:** guards G1 to G6, and the metric fixes (fp#116)
- **docs:** WP4 docs truth pass and a file:line citation checker (fp#118)
- close the CI guard holes (WP3b) (fp#123)

### Fixed

- **flame:** yinYangVar's rotation step, whorlVar at r == w, cotVar's safe
  denominator and shared-link errors (fp#73)
- stage 1 audit remediation, the confirmed high and medium defects (fp#90)
- **export:** report a flash export that fails (fp#94)
- **workspace:** a flame that arrives blended no longer kills the app (fp#98)
- **export:** animation export wrote black video on some drivers (fp#99)
- **camera:** a 2D flame turns with camera.rotation, on every mount (fp#99,
  fp#102)
- **recorder:** replays follow the take (fp#105, fp#107, fp#109)
- **arcade:** the screen lock holds keys and dialogs, and the hover preview
  stays out of saves (fp#106, fp#110, fp#112, fp#113)
- **replay:** Glide flips, the export's Glide quality, seat and portal glide,
  replay exports (fp#111)
- **arena:** symmetry transforms carry the registered 2D linear (fp#117)
- **palette:** drag gradient stops and the colour plane's point with a finger or
  a pen (fp#108)
- glide.toFlame glides once; a plain-flame load records its Pause (fp#119)
- **render:** on Apple WebKit the canvas shows the flame picked from a dialog,
  with no view transition (fp#122, fp#131)
- **arcade:** a key gate at boot swallows every key under the screen lock
  (fp#120)
- **arcade:** the screen lock holds history, and the view with it (fp#129)
- **timeline:** keep every animated frame a valid flame (fp#127)
- **arcade:** the approved Arcade and arena hotfixes (fp#121)
- **flame:** Mutate's remove chance removes transforms (fp#143)
- **commands:** render setting commands hold values to the schema domain
  (fp#142)
- **arcade:** a duel seat that cannot render ends the duel, not the editor
  (fp#147)
- **scoring:** score by variation type, 3D stats from the 3x3 part, no energy
  pole, fixture guards (fp#124)
- **autosave:** the auto-save question waits while the Arena is open (fp#148)
- **symmetry:** a 3D mirror survives a Folds change, and the angle editor writes
  3D terms (fp#130, fp#135)
- **arcade:** agents keyframe each affine's own terms, a-l in 3D (fp#145)
- **flame:** an open canvas shows a custom variation's edit, in 2D and 3D
  (fp#141)
- **mutate:** keep the symmetry copies' weights through a Mutate (fp#149)
- **breed:** keep a parent's symmetry (fp#150)
- **brand:** the arena trophy and the deep-zoom back link say Lumen Apeiron
  (fp#151)
- **dev:** the pre-commit hook lint-fixes before it formats (fp#132)
- **tour:** the card's arrow points at its target's centre (fp#128)
- **app:** dialogs and toggles change state at the input, not a frame later
  (fp#133)
- **deps:** coverage-v8 matches vitest 5 (fp#157)
- **release review**, fixed on the release branch:
  - **export:** the main-canvas export copies each frame before encoding,
    like the offscreen job; the playhead returns to a whole frame when an
    export ends or is cancelled, and motion blur sub-frames keep their pose
  - **timeline:** keyframes are added on whole frames, and a file with
    sub-frame keyframes from a development build opens with them rounded
  - **editor:** leaving for the explorer or the Benchmark Lab asks when
    storage refused the open flame
  - **native:** the reopen pointer is forgotten once another flame is opened
  - **home:** the footer links open in a new tab
  - **settings:** Clear settings keeps custom variations and palettes, and
    Data Management counts them
  - **arcade:** Director candidates are validated before preview and load;
    the hub closes before the Arena opens; `open_arena` keeps the agent's
    player 1; Load Victor restores the workspace first; Beats mappings spend
    the step budget; Beats, Teach and Cinema say whether the take was saved;
    `score_clash_round` caps its flame's complexity and clamps its sample
    budget, and `breed_flames` clamps its count
  - **clash:** Cancel dismisses the picker after a load error, the caption
    sits over the controls, and the page has a back link and a title
  - **ui:** no guided tours on touch layouts; the tour card stays on screen;
    the Documentation dialog no longer pans sideways on phones; the version
    pill opens Settings and more; Escape closes the More menu and returns
    focus; touch targets in Settings, Documentation and the Benchmark Lab;
    menu roles, labels and icons
  - **rail:** the phone rail's sheet has rounded corners and no slack at
    peek, the grabber keeps its height, chips fit at 320 px, the expanded
    capsule bar is opaque, keyboard focus holds the capsule open, the rail
    body is a tabpanel, Gallery and Tools say what they open, and the
    shutter says a long press opens the export options
- **dev pass**, fixed before the tag:
  - **home:** an animated flame opened from Home or the welcome grid keeps
    its keyframes
  - **share:** the /og card encodes the first final frame, not a later
    transparent copy of the canvas
  - **camera:** a 2D pan or zoom lets go of the held frame only when its own
    track has keyframes, so a frame turned by a camera.rotation track stays
    turned and the drag follows the pointer
  - **glide:** Redo after a glide cut short lands where the glide stopped
  - **replay:** with Glide on, a step click, seek or Resume during a glide
    lands on the recorded flame
  - **ui:** the Documentation dialog fits a phone screen, and its chip row
    scrolls
  - **affine:** a 3D handle moves and turns with the pointer; each move added
    the whole drag again, and the turn ran backwards (0.9.11 too)
  - **touch:** the Glass panels checkbox stays in its row on a phone, and the
    Vary sheet's buttons share the other sheets' edge
  - **ios:** a slider or scrub drag selects no label text and raises no
    callout; every user-select also has the -webkit- spelling iOS reads
  - **glass:** the timeline stops at the glass sidebar's edge instead of
    running 0.4rem under it
  - **explorer:** the iterate uniforms' orbit structs start on a 16-byte
    boundary, which WebKit enforces (Chrome 144 relaxed it), so Safari can
    build the shaders; a stopped picture names its reason under the HUD

### Security

- **security:** bump astro to 7.2.8 to resolve AVIF RCE (GHSA-26w7-cxv4-gfx2)
  (fp#85)

### Internal

- **flame:** pin what breeding draws, and in what order (fp#97)
- stage 2 characterization net, checked against v0.9.11 and main (fp#92)
- audit stage 3 -- kill the surviving mutants, a CI-safe e2e project, derived UI
  ratchet (fp#93)
- **agent:** generated module index and a code-health harness (fp#77, fp#87)
- **agent:** audit of v0.9.11..main, EARS specs and the remediation backlog
  (fp#88, fp#89)
- health gates on main only, scoped tests on pull requests (fp#101, fp#102)
- prepare the repo for going public (signing-name mask, Beside Cue notes)
  (fp#134)
- every pull request runs the full suite and health, in parallel jobs (fp#140)
- **index:** no counts in the agent index, and unpadded tables (fp#146)
- **mobile:** stop publishing the ad-hoc IPA (fp#144)
- **deps:** bump the npm_and_yarn group across 4 directories with 2 updates
  (fp#137)
- **agent:** upstream is no longer frozen (fp#159)
- pin citations to commits in this history

## [0.9.11] - 2026-09-04

Agent-facing correctness, from three recorded Arcade sessions: what the tools
under-reported, what they accepted in silence, and what the viewer could not
see happen.

### Added

- **`list_variations`** (`webmcp/tools/listVariations.ts`, 34 tools now): the
  registry was reachable only by guessing — 446 names, none enumerated, and
  `linear` refused in favour of `linearVar` (3D uses no suffix at all:
  `spiral3D`). A failed guess is free, a successful one costs an add and a
  delete, so one Teach run spent 26 of its 45 steps probing 13 names. The tool
  is read-only, paged (80 per call, 200 max), filterable by substring or
  `parametricOnly`, carries the parameter names of parametric variations, and
  defaults to the registry the current flame renders in. The lesson brief drops
  its sample list for a dimension-aware pointer at it.

### Fixed

- **The animatable-paths summary dropped whole groups**
  (`webmcp/tools/arcadeCinema.ts`): it named four groups, and `Camera3D`,
  `Final Transform` and `Blend` were not among them, so a 3D flame reported
  `camera: []` while `camera3D.theta` sat in the catalog that call had just
  built. `camera` now holds whichever family the flame renders through, an
  `other` bucket collects anything unnamed, and a test walks the catalog so the
  next group cannot vanish.
- **Existing timeline tracks were invisible to the agent** (same file): a
  motion-row flame arrives animated, so `mode: "add"` with a shorter duration
  is refused for a track the agent never placed — one run blamed the preset
  keyframes' missing `interp`, which is optional and was never the cause.
  `arcade_start_cinema` and `arcade_get_animatable_paths` now report the track
  count, how far they run and their paths; the refusal names all three ways
  past it, including `timeline.clearTracks`.
- **The dope sheet did not fit an agent's take**
  (`components/Timeline/hooks/useZoomGestures.ts`): a take is usually longer
  than the span on screen, and Fit is a button the pilot shield intercepts. The
  sheet re-fits whenever the frame span changes while the agent drives; a zoom
  set by hand is untouched.
- **`flame.setVariation` reported success for a write that never happened**
  (`commands/builtins/flame.ts`): a partial descriptor passed the registered-type
  check, then failed whole-flame validation inside `execute`, which only warns.
  An incomplete descriptor is refused at preflight now, naming what is missing.
- **`flame.setVariationParams` wrote any name it was given** (same file):
  probing the argument shape left `__nope__: 1` inside a pdj variation, carried
  by the descriptor and every export of it. Only a parameter the variation has
  is written; an old recording carrying a junk name replays as a no-op rather
  than failing.
- **The variation tile's weight readout lost its row**
  (`components/Duel/DuelChips.module.css`): the label asked for a class the
  stylesheet never defined, so it rendered as `class={undefined}` — no layout,
  the number against the tile's left edge. A CSS-module import under vitest
  answers every key, so nothing caught it; `duelChipsCss.test.ts` now checks
  every class the panel asks for exists.
- Two e2e selectors left stale by the agent/AI copy rename, and
  `tests/arcade.spec.ts` gained coverage for the fit, the listing and the two
  refusals.

## [0.9.10] - 2026-09-04

### Fixed

- **`DebugOverlay` shipped to production** (`MainWorkspace.tsx`): the
  `<Show when={IS_DEV}>` around it was dropped in 53e1486 (#97, 2026-04) and
  nothing noticed, so every visitor since has had the animation debug readout
  painted over the top-left of the canvas — frame, playing, autokey, both
  cameras, exposure and the resolved track values — undismissable, since its
  only control is a drag handle. The gate is back, and `tests/smoke.spec.ts`
  now asserts the string is absent from a production build. The smoke suite is
  the one CI runs and it builds for production, so this class of leak fails the
  build from here on.

## [0.9.9] - 2026-09-04

The release that hands the editor to an agent. WebMCP tools expose the command
registry and the flame to any agent in the browser; Lumen Arcade builds three
modes on them — Teach, Cinema and the split-screen Duel — over a session
recorder that captures every authored change as a replayable, exportable step.
Underneath: seats (a reusable editing unit, so two can share one screen), the
curation and community pipeline behind Home, and the Fractal Classics.

A Home tab backed by a D1 content database — live WebGPU flames rather than
screenshots, bounded by the existing visibility/compute gating — plus the
poster-capture pipeline and admin flow that curate it, and a `wrangler dev`
custom-build fix that had been OOM-killing developer workstations.

Also introduces the local Benchmark Studio: an isolated `/benchmarks` WebGPU
environment for reproducible, paired comparisons of the production flame
pipeline, reconstruction profiles, random sequences and validated variation
implementations.

### Added

- **Benchmark Studio** (`pages/Benchmarks/`, `benchmarks/`): a dedicated local
  lab that runs the production renderer without mounting the editor or its
  unrelated GPU previews. It supports built-in, recent, uploaded and seeded
  generated flames; renderer and Mitchell–Netravali reconstruction profiles;
  explicit point initialization, RNG, seed and workload controls; warmups and
  interleaved paired samples; queue-fenced completion throughput; confidence
  intervals, stability and validity checks; immutable local result history;
  JSON/CSV exports and a share-card PNG. The setup can also isolate one or more
  variations and compare a built-in implementation with custom WGSL accepted
  by the existing bounded runtime compiler. A toolbar Lab entry point, Worker
  route fallback, keyboard-equivalent controls, reduced-motion behavior,
  visibility-gated flame previews, branded chaos dial and fractal dividers
  complete the browser-only workflow. Server execution remains intentionally
  unavailable until isolated GPU workers and result attestation exist.
- **Gallery content database** (`migrations/0001..0004`, `worker/index.ts`,
  `lib/galleryContent.ts`): D1 holds the FlameDescriptor spec itself, not
  images — `gallery_items` (section, slug, capability, dimensions, transform
  count, animation tracks), `poster_key` + the timeline frame the poster was
  captured at (so an animated row can freeze back to the exact pose), a
  `home_config` table for the tour, and a generated-once `sequence` column for
  the curated roll-then-steer walkthrough. `GET /api/gallery` lists rows
  WITHOUT the descriptor; `GET /api/gallery/:slug` fetches it on demand, so
  Home never pulls every flame up front.
- **Home tab** (`components/Home/`): the AABAAA layout — left rail, full-bleed
  hero, editorial-span gallery, motion row, "Made here" portal, capability
  cards. Plates mount a live `Flam3` only once settled in view and freeze back
  to their poster on convergence; `HomeFlame` holds the gating,
  `homePlayback.ts` the one page-wide playback budget, `portalScript.ts` the
  tour. Posters are the fallback wherever WebGPU is unavailable.
- **Poster capture + gallery admin** (`scripts/`, companyReportViewer console):
  capture runs on the local GPU and uploads the D1 row and R2 poster in one
  click; drag-and-drop curation, local/dev/prod targets, publish/unpublish.
- **Plate camera** (`components/Home/HomeFlame.tsx`): a selected plate swaps
  its static preview camera for the app's own `WheelZoomCamera2D` /
  `WheelZoomCamera3D` — pan, orbit, wheel zoom and pinch are the SAME code the
  workspace uses, not a second implementation. Per-flame clamps (zoom
  0.4-3x, orbit radius 0.5-1.6x, pan ±1.6 world units) keep a steered plate
  framed; the signal bundles are rebuilt on the engage edge, so releasing
  resets the camera without a separate reset path that could drift.
- **Click-vs-drag disambiguation** (`components/Home/plateGesture.ts` + 20
  tests): a plate is now a two-step control, because "the pointer went up here"
  stopped meaning "open this" once plates carried a camera. A DOM-free state
  machine over `{clientX, clientY}` + an injected clock decides drag (>5px) vs
  press (>500ms) vs tap, and pairs taps into a double-click (400ms / 24px slop)
  itself rather than listening for the browser's `dblclick`, which fires after
  `click` and would make every open follow a select. Keyboard opens directly on
  Enter/Space — no drag ambiguity there.
  Two defects found by testing the wiring rather than reading it:
  - **The camera was unreachable.** `WheelZoomCamera*` listens on the CANVAS
    (`props.eventTarget ?? canvas`), which is `pointer-events: none` so an
    unselected plate stays a single click target — mounted, listening, and
    unhittable. Dragging did nothing at all. A selected plate's canvas now
    takes pointer events, plus `touch-action: none` so a finger pans the flame
    instead of scrolling Home out from under it.
  - **...and then the gesture starved.** `createDragHandler` calls
    `stopImmediatePropagation()` on pointerdown and pointerup — it must, or a
    workspace drag would double as a click on whatever is underneath. The
    canvas is the event target, so the tile's bubble-phase handlers never ran:
    panning worked and double-click did nothing. The tile listens in the
    CAPTURE phase now (document -> tile -> canvas), so it sees every sequence
    before anything downstream can take it away.
- **Breed sequences** (`scripts/derive-sequence.entry.ts`,
  `scripts/gallery-sequence.mjs`): `--mode breed` derives a row's sequence with
  the app's own `breedFlames` — the row's flame is parent A, a freshly rolled
  flame is parent B, each entry a child of the two, cycling the crossover mode
  per child. Parent B is emitted first: a breed sequence that never shows the
  second parent is indistinguishable from mutation. `cap-genetics` plays a walk
  now instead of resting on a still it could not justify. No schema or player
  change — migration 0004 already specified that nothing knows how long a path
  is.
- **`gallery-admin sequence`** (`scripts/gallery-admin.mjs`): curated sequences
  were terminal-only, because the console's wrapper always execs
  `gallery-admin.mjs` and a sibling script is unreachable from there. The new
  subcommand COMPOSES `gallery-sequence.mjs` (the same way `capture` composes
  the poster pipeline) rather than duplicating the one piece of tooling that has
  to run app TypeScript. The wrapper is a pass-through, so the console reaches
  it with no dotfiles change — only buttons to wire.
- **Sequence preview, then pick** (`scripts/render-flames.mjs`,
  `scripts/sequence-pick.mjs`, `gallery-sequence.mjs --preview/--pick/--read`):
  a derived walk was previously written sight-unseen and judged by reloading
  Home. `--preview` now renders every candidate and returns them as base64
  data URLs on stdout, writing nothing; `--pick 0,3,5` then commits exactly
  those, in that order. The two agree because derivation is deterministic in
  `--seed` and the preview reports the seed it used, so the commit re-derives
  the identical flames — no candidate is carried between runs in a temp file
  that could go stale. Rendering is the poster capture's own browser loop,
  extracted to `render-flames.mjs` and taking flames directly rather than D1
  rows (the capture page already accepted a spec carrying its own flame), so
  preview and poster share one quality gate and one blank-canvas check.
  `--read <env>` was added with it: `--preview` must derive from the row the
  eventual commit will update, and reusing `--apply` for that would have made
  a look-only command hold a write path. A failed candidate is reported in
  place rather than failing the batch, and cannot be picked — committing one
  would put a flame on Home that nobody saw.

- **`gallery-admin delete`** (`scripts/gallery-admin.mjs`): there was no way to
  remove a row, only to unpublish it — deliberate while rows were curated by
  hand, but staging mistakes and test rows then accumulate as hidden clutter
  with no exit. The one destructive command, guarded three ways: a PUBLISHED
  row is refused (unpublish first, so deleting is never a one-step way to take
  something off Home, where a mistyped slug would be an outage rather than an
  inconvenience), `--yes <slug>` must repeat the slug (a fixed confirmation
  word gets typed on reflex; retyping the name means what was confirmed is
  what goes), and prod keeps its own `--confirm prod`. The R2 poster goes with
  the row: the row is deleted first and the object second, so a half-failure
  orphans an invisible object rather than leaving a row pointing at a missing
  poster — and because the key exists nowhere else once the row is gone, a
  failed object delete prints the exact command to finish it.

- **`gallery-admin poster`** (`scripts/gallery-admin.mjs`): hands back a row's
  captured poster as base64, for the console's preview thumbnails. Exists for
  `local` above all — dev and prod already publish posters at
  `GET /api/gallery/poster/<key>`, so a browser can point an `<img>` straight
  at those and get HTTP caching for free, whereas the local bucket lives inside
  miniflare and has no URL unless a dev server happens to be running. Reads
  only R2: rendering a flame that has no poster is a different and far more
  expensive operation, so a row without one is an explicit `no-poster` error
  carrying the `capture` command that would fix it.

- **Microphone blocked in production** (`worker/index.ts`): `Permissions-Policy`
  sent `microphone=()`, an EMPTY allowlist, which denies the feature to the
  document's own origin as well as to embedders. `getUserMedia` therefore never
  prompted — it threw "microphone is not allowed in this document" — so live
  input for the audio-reactive wiring and the sonification panel was dead on
  every deployed site while working locally, where no such header is sent. Now
  `microphone=(self)`: still refused to embedders (and `frame-ancestors 'none'`
  means there are none), allowed for us. Covered by a test, because nothing
  else catches this class of bug — the app builds, deploys and renders
  perfectly, and the only symptom is a prompt that never appears.

- **WebMCP tools** (`src/webmcp/`, `docs/webmcp.md`): 33 tools registered on
  `document.modelContext`; a `window.webmcp` mock stands in for dev builds and
  Playwright. Foundation: `get_flame`, `set_flame`, `list_commands`,
  `get_undo_state`, `execute_command`; `score_flame` and `breed_flames`; the
  Arcade family (`arcade_status`, `arcade_start_lesson`, `arcade_narrate`,
  `arcade_end_lesson`, `arcade_start_cinema`, `arcade_set_keyframes`,
  `arcade_get_animatable_paths`, `arcade_start_duel`, `arcade_end_duel`); and
  the Flame Clash arena, Evolutionary Art Director and custom-WGSL tools behind
  the greyed hub cards. `execute_command` dispatches through the recorded live
  path: `preflightLiveCommand` normalizes the args first and applies the replay
  policy to what will actually be recorded, so `flame.mutate` and
  `sonification.setEnabled` are reachable, and a budget error names the path
  (`arguments[0].tracks[0].keyframes[1].value is undefined`). `arcade/guard.ts`
  refuses `export.*`, `history.*` and point count / dimensions / quality while
  an agent drives.
- **Lumen Arcade** (`src/arcade/`, `components/Arcade/`): `#arcade` tab, a
  Worker 308 from `/arcade`, a hub with mode cards (Teach, Cinema and Duel
  live; Beats, Arena and Director greyed), prompt cards and a WebMCP status
  pill. A pilot state machine owns the lock overlay (Stop, live step list, an
  end card that replays or saves the take) and the spotlight ring
  (`PilotSpotlight`: measures the focus hint of each executed command, 700 ms
  dwell, off during a duel). `topics.ts` carries the seven lessons and their
  step budgets (variations and affine 45, colour 40, camera and genetics 32,
  sonification and render 28), held to the video cap by
  `stepBudgetFitsVideo.test.ts`. Cinema validates keyframe tracks against the
  animatable catalog, which drops the camera family the flame does not render
  with (`camera.*` on 3D, `camera3D.*` on 2D) and says so, in radians. The
  camera gained `panTo`, `panBy`, `zoomBy` and `frame`, clamped to the schema.
- **Seats and Duel** (`createSeat`, `components/Duel/`): a seat is the reusable
  editing unit — flame store, history, camera, lock scope — so two mount side
  by side; the recorder keeps one stream per seat behind a handle, the WebMCP
  context bridge is keyed by seat, and a command's recording routes by its
  seat. `DuelStage` mounts over the parked workspace: a clock dial on the seam,
  a per-seat lock, the whole variation catalogue on the human side, a judge
  seam with a v0 score sheet, and the clock — not the agent — ends the duel.
  The result card sits over both flames and exports the winner as a PNG duel
  card carrying its `FlameJson`. 2D and 3D (`affine3DView`, `startFrom:
"random-3d"`; orbit keys are disabled while a duel covers the canvas).
- **Session recorder** (`src/recorder/`, `components/SessionRecorder/`):
  versioned `.steps.json` (valibot; the initial flame goes through
  migrate-on-parse). `executeCommand` logs top-level commands while recording
  and opens a scope per execution so history writes are attributed;
  `createStoreHistory.onEntryPushed` counts any write that bypassed the
  registry as an unnamed write — the coverage ratchet in
  `docs/recorder-coverage.md`. Deterministic replay with a follow-cam driven by
  focus hints (`recorder/focus.ts`), captions and hold per step, a recordings
  library, and a `FlameSteps` zTXt chunk in exported PNGs. Video export
  (`replayVideo.ts`): full-interface capture through WebCodecs into
  `mp4-muxer`, reading-speed pacing with lead-in and tail, and a 300 s cap —
  the MP4 is muxed into RAM at the encoder's 8 Mbps floor, so five minutes is
  about 300 MB.
- **Community showcase** (`migrations/0006`, `DiscordShareModal`,
  `worker/index.ts`): the Discord share carries an opt-in consent, off by
  default, that stages the flame as a `submission_source = 'discord'`,
  `moderation_status = 'pending'` row; public reads only ever return approved
  submissions; `gallery-admin approve` and `reject` move the queue.
- **Gallery curation foundations** (`migrations/0005`,
  `scripts/seed-gallery.mjs`): provenance columns (`collection`,
  `provenance_kind`, `source_url`, `license`, `license_url`, `attribution`,
  `changes`, `original_id`) and one publication gate shared by `publish` and
  `audit`. `seed-gallery` holds the curated 18-row set — hero, six classics,
  three gallery pieces, three motion rows, five capability cards — and emits
  an upsert for any environment.
- **Fractal Classics and curated examples** (`flame/examples/`): eight exact
  affine constructions as 2D or 3D flames, and the showcase flames Neon Julian
  Cosmos, Golden Apollonian Gasket and Cybernetic Swirl.
- **`@typegpu/noise` RNG** (`shaders/random.ts`, TypeGPU 0.12): the renderer's
  random sequence comes from TypeGPU's noise primitives, and Benchmark Studio
  can compare renderer RNG implementations.

### Changed

- **Home art direction** (`HomeTab.module.css`): Home now carries its own
  scoped palette rather than following the app theme, matching the Benchmark
  Studio language — near-black ground, hairline borders, ambient warm/cool
  radials, ember (`#ff7448`) as the accent. A gallery is a dark room: the same
  posters read as washed-out thumbnails on a light surface, and committing to
  one palette keeps the full-bleed hero framed identically regardless of a
  theme setting nobody chose for this page. The nine `[data-theme='dark']`
  overrides are gone with it.

- **Deep C mark** (`assets/favicon.svg`): two flat inks, a 249-degree band
  open to the west with three ember marks in its mouth; 16 px legibility
  (greyscale standard deviation of the downsampled mark) 0.245 to 0.325.
- **Load Flame drop zone** (`Dropzone`, `LoadFlameModal`,
  `createFileDragState()`, `utils/dataTransferFiles.ts`): one shared drag
  state with dragenter/dragleave depth counting and `dropEffect = 'copy'`; the
  drag rule that had never existed (`ui.uploadZoneDragging` was undefined, so
  the element carried a literal `undefined` class) is an inset ring that
  cannot overflow the modal; formats as pills with an info affordance for the
  multi-file rule; an empty drop (`types: []`) raises a toast that names the
  cause and offers the picker.
- **Copy**: the product says "agent", not "AI", throughout the Arcade.

### Fixed

- **Dropzone highlight stuck after a fileless drop** (`components/Dropzone/`,
  `utils/dataTransferFiles.ts`, `LoadFlameModal.tsx`): a drop whose
  `DataTransfer` carried no `File` (a URL dragged from another window, or a
  Linux file-manager drop that Chromium delivers with an empty `files` list)
  returned early, before `preventDefault` and before clearing the `dropping`
  state, so the white drop overlay stayed on screen and the browser could run
  its default action (navigating to a dropped URL). The drop is now always
  taken and the highlight always cleared; files are read from `items` when
  `files` is empty (shared with the Load Flame modal's own zone), and a
  fileless drop logs the transfer types. dragenter/dragleave use a depth
  counter (plus `relatedTarget` where the browser reports it) so the highlight
  no longer flickers when the pointer crosses child elements.

- **`wrangler dev` OOM-killed the workstation** (`packages/app/wrangler.jsonc`,
  `packages/app/package.json`): both envs declared `build.command`, and
  wrangler runs a custom build for `dev` as well as `deploy`, re-running it on
  every change under `watch_dir` — which defaults to `./src`, the whole app.
  The documented dev setup (`vite.config.ts`) is vite on :5173 proxying `/api`
  and `/discord` to wrangler on :8787, so during development NOTHING reads the
  bundle wrangler produced — vite serves the app. Every file save therefore
  started a full `vite build --mode development` (~1.5 GB, ~1 min) whose output
  was discarded, and wrangler neither queues nor cancels them: an editing
  session stacked dozens concurrently until earlyoom started killing processes
  (observed four times, once at ~60 GB RSS). Removed from both envs; deploys
  build explicitly instead (`deploy:dev`/`deploy:prod`, and CI's existing
  "Build app" + "Verify build output" steps). Verified: `wrangler dev` boots
  and three source-file touches produce zero builds.
- **Hero flashed white on scroll** (`HomeFlame.tsx`): mounting was gated on
  _settled_ visibility per `gallery_preview_layout` §3 — correct for STARTING a
  canvas, wrong for STOPPING one. Because the scrolling signal is global, every
  scroll anywhere tore down the canvas of every live plate and rebuilt it
  ~180ms later from zero. Ordinary plates had already frozen to their posters
  so nobody saw it; the hero never freezes, so it re-accumulated from scratch
  and showed the washed-out first batch each time. Mounting is now latched:
  settled visibility starts a canvas, only leaving the near-window stops it.
  Reveal is also thresholded (25% progress) and latched, so a camera pan cannot
  drop an already-revealed plate back under the threshold and fade the poster
  in over the render the user is steering.
- **Audio loading reported nothing, and playback was hostage to it**
  (`AudioReactivePanel.tsx`, `MainWorkspace.tsx`, `utils/useAudioReactive.ts`).
  Three causes, all separate: `isAnalyzing` compared `fileAnalyzer() === null`
  against a signal holding `undefined`, so the memo was ALWAYS false and the
  "Analyzing audio…" overlay it gates had never once rendered; that overlay's
  bar was hard-wired to `beatProgress`, which stays 0 for the whole analysis, so
  it would have shown 0% anyway; and `createAudioAnalyzer` already accepted an
  `onProgress(current, total)` that nobody passed. Now wired, throttled to whole
  percents — the callback fires once per FRAME, ~32k times for 18 minutes at
  30fps, so publishing every call would cost more than the analysis. Separately,
  `useAudioReactive` ran `fullCleanup()` (closing the AudioContext) whenever
  `audioEnabled` went false and returned early when the analyzer was missing —
  so the transport died with live preview, and the play button was inert during
  analysis. Transport is no longer gated on either; only the feature→parameter
  mapping is. Mic mode stays gated, deliberately: a file has something to
  audition, an open capture is all cost and a privacy surprise.
- **3D flames lost most of the toolbar** (`ViewControls.tsx`,
  `BlendFlameGallery.tsx`, `MainWorkspace.tsx`, `flame/breedFlame.ts`): a single
  `<Show when={!props.is3D}>` wrapped Blend, Morph AND everything after them, so
  loading a 3D flame silently removed Audio Reactive, Sonification, Breed,
  Evolve, Simulator, Ancestry, Diff and the Gallery. Only Blend and Morph have a
  reason — they interpolate through the blend pipeline, and `ifsPipeline3D`
  has no blend input at all. The picker also filtered candidates with
  `dimensions !== 3`, so a 3D flame was offered only 2D partners; every one was
  a mismatch, and a mismatch does not degrade — crossover copies whole
  transforms, a 2D transform's affine has no `g`..`l`, and the child fails
  `validateFlame`, which THREW inside BreedGallery's signal initialiser. The
  modal never rendered and the click looked ignored. The picker now matches the
  caller's dimension (morph still asks for 2D), `breedFlames` returns `[]` on a
  mismatch instead of throwing, and the hover preview — which IS the blend
  mechanism — is skipped in 3D rather than changing the name while the picture
  stays still. Two regression tests.
- **Audio wiring presets rebuilt** (`utils/audioWiringPresets.ts` + 26 tests):
  the old set drove `highlightPower`, `skipIters` and `gamma` — parameters that
  barely move the image — and being static data could only ever touch render
  settings. Now three RENDER presets restricted to the visible movers
  (`vibrancy`, `palettePhase`, `exposure`, `zoom`, `contrast`), and three
  FLAME-AWARE ones computed from the loaded transforms (probabilities,
  variation weights, pre-affine scale). The computed ones are deterministic, so
  a preset stays reproducible, and are offered disabled with a reason when a
  flame cannot satisfy them rather than silently wiring nothing. Randomize moved
  from inside the wiring editor to the Mappings header and is weighted ~2:1
  toward flame structure over render settings. Generation is shared, so the
  panel and the editor cannot disagree about what exists.
- **Percussive sonification was silent** (`utils/sonification.ts`): `voiceIdx`
  reset each update and the probability gate usually passed one transform, so
  nearly every hit routed to `voices[0]` — the kick — which was white noise
  through an 80 Hz 2nd-order lowpass, under 1% of the noise energy. Drum choice
  now derives from the transform id (stable, so a pattern reads as one); kick
  and tom are synthesised from a pitch-dropping sine; hits own their nodes
  instead of sharing a pool that cut itself off. Verified by tapping the graph
  with an AnalyserNode in real Chrome: peak RMS 0.066 against silence.
- **Reverb mix could not mix** (`utils/sonification.ts`): orchestral and
  percussive connected `masterGain` to `ctx.destination` directly AND through
  `dryGain`, pinning dry at full level.
- **Ancestry pedigree view** (`flame/ancestry.ts`, `AncestryTreeModal.tsx` + 9
  tests): `getPedigreeTree` layers by distance from the focal flame — parents
  above, children below — where `getLineageTree` groups by generation, which is
  a property of the flame and so puts a late-introduced mate in Gen 0. Runs both
  directions so a founder still shows its family; every flame drawn at most once
  across a backcross. Also: the edge tooltip multiplied an already-percentage
  `edgeSim` by 100, reading "8400% similar".
- **Audio panel layout**: Live Preview moved from the footer to the transport
  row; footers on both sound panels became status bars (flame, track, duration,
  mapping count / model, voices, scale, volume) with switches on their own row.
- **Re-staging left a stale sequence** (`scripts/gallery-admin.mjs`): `put`
  upserts a row and deliberately clears `poster_key`/`poster_frame`, because
  both describe the flame being replaced. A curated `sequence` is derived from
  that flame too, and was never added when migration 0004 introduced the
  column — so re-staging left the card opening on the new flame and then
  playing a path belonging to the old one, which reads as a rendering bug
  rather than as stale content. Cleared with the rest now, warned about
  explicitly, and the `next` hints carry the regenerate command. `ROW_COLUMNS`
  also reports `has_sequence` (presence, not the flames), so the console can
  show which rows play a walk.
- **Workspace hand-off** (`MainWorkspace.tsx`): opening a gallery flame resets
  panels, live modulation and the timeline first, so leftover exposure/vibrancy
  tracks stop modulating the new descriptor every frame ("too bright"), and no
  dialog stays open across the hand-off.
- **CSP blocked Cloudflare's bot-detection script on every page load**
  (`worker/index.ts`): the zone's JavaScript Detections injects an inline
  `<script>` (`window.__CF$cv$params`, the loader for
  `/cdn-cgi/challenge-platform/scripts/jsd/main.js`) into HTML responses, and
  the Worker's `script-src` had no inline allowance, so every load logged a CSP
  violation and the detection never ran. Its hash changes per request (it
  embeds the ray id), so a hash allowlist cannot work. The Worker now appends a
  fresh `'nonce-…'` to `script-src` on every response; Cloudflare copies the
  nonce it finds in the CSP header onto the tag it injects (its documented
  mechanism). `'unsafe-inline'` stays out and the app's own `<script src>`
  tags remain allowed by `'self'`.

- **flam3 alias shadowed an exact variation** (flame import):
  `sinusoidal` resolved to `sinVar` (the complex sine) instead of the
  registry's exact `sinusoidalVar`. The alias is gone so the registry resolves
  it, and the historical `sinusodial` misspelling points at `sinusoidalVar`.
- **Recents** (`LoadFlameModal`, recent-flames store): validating 150 stored
  flames cost ~90 ms on every open; the validated list is now memoized on the
  raw payload (cold 104.7 ms, warm 0). `saveRecentFlame` and
  `deleteRecentFlame` did a read-modify-write on the validated list and
  silently dropped every entry the schema rejected.
- **Console panel pinned every logged object** (console store): entries carry
  a bounded serialization taken at log time (depth, items, keys, string and
  total length; cycles resolved; DOM and GPU handles named; own enumerable
  keys only), and the ring buffer is a store so a push wakes only readers of
  the new index.
- **Audio mappings clamped** (`applyAudioMappingsToFlame`,
  `scripts/validate-gallery.mjs`): every mapping funnels through one clamp
  against the schema — `palettePhase` is 0–1, not radians; `skipIters`
  rounds; NaN becomes finite; a transform's probability stays above zero,
  since zero is the collapse itself. `validate-gallery` runs `validateFlame`
  over every stored row and sequence entry.
- **Arcade and replay, before release**: Cinema no longer records a
  `timeline.setAnimationEnabled` no-op ahead of the keyframes; the pause a
  step earns is paid to that step, and the closing step is held before a take
  is called finished; captions are whole sentences at reading speed; the
  Teach and Cinema overlay is readable over the flame; the arena archetypes
  name variations that exist (all 44 were bare Apophysis names).

## [0.9.8] - 2026-07-24

iOS/macOS WebKit rendering correctness (render-loop stall recovery, spurious
resize rebuilds, stale-swapchain flicker), first-party GA4 telemetry for the
conversion funnel, a toast/notification overhaul (top-right, stacked, sticky
questions), and post-rebrand deploy cleanup.

### Added

- **GA4 telemetry** (`lib/telemetry.ts`, `index.tsx`, `MainWorkspace.tsx`,
  `utils/shareLink.ts`, `DiscordShareModal/`, `worker/index.ts`): gtag
  bootstrap gated on `VITE_GA_ID` (committed default in `.env`); events
  `app_init` (with `webgpu_supported`), `flame_shortened`,
  `og_preview_generated`, `flame_shared_discord`. `e2e:serve` blanks
  `VITE_GA_ID` at build time so local/CI Playwright runs never load gtag or
  emit real events, and `initTelemetry` bails on localhost so development
  sessions stay out of the property (deployed dev still reports — separate it
  by hostname in GA).
  Two defects found in review and fixed before release:
  - **CSP allowlist** — the Worker's `Content-Security-Policy` did not include
    `googletagmanager.com` (`script-src`) or `*.google-analytics.com`
    (`connect-src`/`img-src`). Since `run_worker_first` routes `/` through the
    Worker, the loader was refused in production and _no event would ever have
    been recorded_; only the static landing reported.
  - **`page_location` scrubbing** — GA4's default page_view sends the full
    href. The app puts user content and capability tokens in the query
    (`?flame=` encoded flame + timeline, `?cv=` user-authored WGSL, `?s=` the
    short id that resolves to a stored payload), so every shared link opened
    would have handed Google enough to reopen the flame. Now reported as
    origin + pathname. Fixing the CSP without this would have switched the
    leak on.

### Fixed

- **iOS render-loop stall + console errors**
  (`utils/createAnimationFrame.ts` + new tests): the GPU-queue hold
  (`onSubmittedWorkDone`) slot is now released on resolve _and_ reject, with a
  2s per-hold timeout for holds that never settle (hung queue on iOS WebKit) —
  the `framesPending` cap can no longer wedge the loop after 3 frames
  ("blank until you touch the camera"). Stall diagnostics throttled to the
  first + every 60th occurrence.
- **Spurious same-size rebuilds** (`utils/useElementSize.ts`): identical
  width/height/physical-px updates from `ResizeObserver` reflows (iOS modal
  open/close, safe-area/URL-bar shifts) are skipped, so `outputTextures` no
  longer reallocates every WebGPU buffer and accumulation no longer resets
  without a real size change.
- **Stale-swapchain flicker on flame load** (`flame/Flam3.tsx`,
  `utils/platform.ts`): a present pump re-blits the color-graded accumulation
  every frame while a flame is still accumulating, so iOS WebKit never
  composites a stale buffer between the throttled IFS presents. Gated to
  Apple WebKit (`navigator.vendor`), the main canvas, a finite
  `renderInterval`, and non-export frames — review showed an ungated pump
  costs real throughput everywhere else: a re-blit is a full-screen
  color-grading pass in the same queue, and with `TRACK_PERFORMANCE` off the
  wall-latency estimator folds it into `ifsMs`, shrinking the iteration count
  and slowing accumulation on Blink/Gecko. The `renderInterval === Infinity`
  clause matters most: that state means a modal gallery has deliberately taken
  the GPU and the accumulation buffer is frozen, so an ungated pump re-blit an
  identical image at 60Hz against the very previews the pause exists to feed. Plus `rafLoop?.redraw()` guard, `DEBUG_MODE`-gated
  renderTick bail diagnostics, and an Infinity→finite `renderInterval` redraw
  kick after modal-driven pauses. On-device verified (iPhone 13 Pro, iOS 26.x).

### Changed

- **Toast overhaul** (`contexts/ToastContext.tsx` + tests,
  `components/Toast/Toast.tsx`, `App.tsx`, `MainWorkspace.tsx`,
  `components/ExportJobs/ExportJobTracker.tsx`, `App.module.css`): one global
  `ToastHost` fixed top-right at z-index 100000, above every normal-layer
  overlay (side panels 200-301, debug 10000, export hover overlays 99999) —
  previously the only renderer was an inline div in MainWorkspace that sat
  _under_ those, dropped the action buttons (`Toast.tsx` was dead code), and
  carried a 3.2s CSS fade that killed even 15s toasts. It does **not** clear an
  open `<dialog>`: `Modal.tsx` uses `showModal()`, so dialogs sit in the top
  layer and mark the rest of the document inert — toasts fired from inside one
  (HelpModal hardware detect, DataManagement backup, ShareLinkModal,
  CustomVariationEditor) wait until it closes, exactly as before.
  Toasts now stack (cap 4, duplicates restart their timer) instead of
  replacing each other, and `'sticky'` toasts have no timer at all — the
  autosave consent prompt now waits for Yes/No instead of vanishing
  unanswered. Eviction prefers plain toasts over ones carrying actions (the
  custom-variation delete offers Undo as its only recovery path) and falls
  through to the oldest of any kind so the column stays bounded even if every
  slot is sticky; `'sticky'` with no actions degrades to a timed toast rather
  than stranding an undismissable one. Store API is `untrack`ed so a
  `showToast` inside a caller's effect can't subscribe to the toast list (that
  subscription made timer-driven removals re-run the effect and resurrect the
  toast forever — pinned by a regression test).
  Surface adopts the `hover-preview-badge` material (translucent tinted oklch,
  hairline border, `blur(10px)`, shared `cubic-bezier(0.22, 1, 0.36, 1)`) so it
  reads as part of the app over a live fractal instead of a generic snackbar;
  the blur is legibility over arbitrary canvas colour, not decoration. The
  earlier 3px accent left-border is gone — it was also dead in the default dark
  theme, where `[data-theme='dark'] .toast` (0,2,0) outspecified
  `.toast-actionable` (0,1,0). `ExportJobTracker` now publishes its measured
  height as `--toast-stack-offset` so the toast column stops covering its
  collapse control and Download buttons in the shared top-right corner.
  Verified in-browser end to end against the deployed preview build:
  placement, layering (`elementFromPoint`), stickiness past the old timers,
  Yes persisting `editor/autosave-recents`, plain toasts auto-hiding.
- **Deploy cleanup** (`wrangler.jsonc`): legacy `chaos-master.com` routes
  dropped after the zone redirect cutover.

## [0.9.7] - 2026-07-16

The Lumen Apeiron release: full rebrand (product + domains + SEO/OG), the
audio-reactive/sonification suite, the flame-genetics suite (breeding,
evolution, population simulator, ancestry, diff), a toolbar/gallery/export UX
polish pass, and a batch of correctness fixes surfaced by review.

### Added

- **Rebrand + SEO** (`index.html`, `worker/index.ts`, `wrangler.jsonc` x2,
  landing): product renamed Lumen Apeiron; routes moved to `lumenapeiron.com` /
  `dev.lumenapeiron.com` / `about(.dev).lumenapeiron.com` with the legacy prod
  custom domains kept bound until the zone redirect flips (comments mark the
  cleanup spots). Worker names and KV/R2 bindings unchanged on purpose (same
  workers keep secrets + stored OG images). Marker-wrapped default OG block in
  `index.html` that the Worker swaps per-share (no duplicate `og:*`), default
  OG cover for shares without an uploaded preview, `robots.txt` + `sitemap.xml`
  for both sites, branded 2400x1260 `og-cover.jpg` regenerated via
  `packages/landing/scripts/generate-og-cover.mjs`.
- **Audio-reactive flames** (`utils/audioAnalysis.ts`, `AudioReactivePanel/`,
  `AudioWiringModal/` + `NodeGraphView`, `utils/audioExport.ts`): mic/file
  analysis (frequency bands, RMS, centroid, flatness, beat/onset), mappings to
  render settings / affines / transform properties / variation weights with
  attack/release envelopes, presets + randomize, full-screen node-graph wiring
  editor with undo/redo, waveform seek, audio-synced MP4 export. Sonification
  engine renders the flame structure as real-time audio.
- **Flame genetics** (`flame/breedFlame.ts`, `flame/fitness.ts`,
  `flame/fdiff.ts`, `flame/ancestry.ts` + `ancestryDb.ts`, `BreedGallery/`,
  `EvolutionChamber/`, `PopulationSimulator/`, `AncestryTreeModal/`,
  `DiffViewModal/`): five crossover strategies (uniform/weighted/shuffle/
  alternate/smart), per-strategy child assembly with param/color cross-breeding
  and light mutation; Evolution Chamber generational history; autonomous GA
  simulator (truncation/tournament/roulette selection, elitism, fitness =
  variation diversity + weight balance + OkLab color spread + structural
  complexity); IndexedDB-backed ancestry with debounced writes; structural
  diff (greedy transform matching + render-settings comparison). Mutation Lab
  rate controls in the randomizer (`MUTATION_PRESETS`, per-kind rates).
- **Gallery mode of the Load dialog** (`LoadFlameModal.tsx`): search,
  variation-tag cloud derived from the flames (top 18 by count), Bred &
  Evolved section fed from the ancestry store; Gallery… toolbar button opens
  it. The placeholder-XML `FlameGallery` component and `flameGalleryData.ts`
  are removed.
- **PullUpMenu** (`components/PullUpMenu/`): portal-based upward menu used to
  group the toolbar's Audio and Genetics launchers; the view-controls bar pans
  horizontally on narrow viewports.
- **Export dialog frame awareness** (`ExportPngDialog.tsx`): "Frame N/M" chip
  - Sync (re-snapshots the preview from the timeline, keeping metadata edits)
    and an "@ frame N" hint on the render-setting sliders.

### Changed

- **TypeGPU 0.11** (`chore(deps)`) with strict-eq NaN guards in TGSL
  (`ifsPipeline*.ts`) and camera NaN/Inf hardening; `eslint-plugin-typegpu`.
- **Export preview parity**: the Render Flame preview renders with
  `adaptiveFilterEnabled` like the canvas and the offscreen jobs — with
  `paletteMode 0` the palette index derives from log-density, so the
  unfiltered preview used to shift hues, not just sharpness.
- **Population Simulator brand kit** (`PopulationSimulator.module.css`):
  scoped `--la-*` tokens from the wordmark gradient, gradient-hairline glass
  cards with an iterated-corner motif, brand chips/sliders/progress.
- **Wiring editor JSON flows** (`AudioWiringModal.tsx`, `HeaderBar.tsx`):
  Copy JSON with button-local "Copied" feedback (the overlay sits above the
  toast layer), and an in-modal import panel — clipboard auto-read + validate,
  paste textarea, load-from-file, structural validation.
- Docs: 31 shipped plans/audits archived to `docs/plans/archive/`; roadmap,
  templates, and live docs corrected for the rebrand and shipped features.

### Fixed

- **Audio mapping sliders only responded to clicks** (`AudioReactivePanel`):
  the reference-keyed `<For>` recreated a row's DOM on every `onInput`,
  killing pointer capture mid-drag — now `<Index>` with narrow-friendly
  target helpers.
- **Breeding review batch**: pause/resume no longer discards the already-bred
  generation (shared `runLoop` with `pendingPopulation`); elapsed timer stops
  on pause/unmount; roulette fallback picks the best, not worst; empty
  offspring can't hang the breed loop; simulator breeds no longer flood the
  ancestry store (applied flames register via `ensureNode`); ancestry stores
  deep-cloned snapshots instead of live store references; ancestry tree
  re-rooting no longer snaps back to the workspace flame (`on(() =>
props.flame)`); zero-transform pipelines write `{ _dummy: 0 }` again;
  `uniformCrossover` fills from balance-skipped candidates so skewed parents
  reach the target count; `randomize.ts` re-aligned with main's helper
  refactor with Mutation Lab rates flowing through shared sigma helpers.
- **A11y**: breeding gallery tiles are real buttons (keyboard + focus ring);
  emoji glyphs replaced with SVG icons (new `Lineage` icon).
- Wiring overlay sits above the floating actions widget; audio panel's
  mapping actions row separated from the list.

### Tests

- New suites for `fitness`, `fdiff`, `ancestry` (hash determinism, lineage
  layering, snapshot semantics) and breeding edge cases (smart crossover,
  skewed-parent uniform crossover) — 1072 tests across 53 files.

## [0.9.6] - 2026-07-03

Timeline UX batch: playhead/ruler desync fix, single-row grouped header,
curve value-axis zoom, and live keyframing for affine/color handle drags.

### Added

- **Curve editor value-axis zoom** (`CurveEditor.tsx`): a non-passive `wheel`
  listener on the curve lane handles Ctrl/Cmd+wheel by rescaling the sticky
  value range around the value under the cursor (`span * exp(deltaY * 0.002)`,
  clamped to [1e-6, 1e9]). `stopPropagation` keeps the workspace's Ctrl+wheel
  panel-resize from firing on the same gesture; Alt+wheel (frame zoom) and
  plain wheel (scroll) are untouched.
- **Track selection** (`DopeSheet.tsx`): a `selectedTrack` signal lives
  alongside `selectedKeyframe` — lane/name clicks select the track only
  (clearing the keyframe selection, so the inspector stays hidden), diamond
  clicks select both, and `lastAddedKeyframe`/keyframe drags keep them in
  sync. The curve editor graphs `selectedTrack` (its selected-node highlight
  still keys off `selectedKeyframe`), and the keyboard-target effect
  (`setTargetedParameter`/`setSelectedKeyframePath`) follows the track, so a
  lane click aims the I-insert shortcut. A guard effect drops selections
  whose track was removed (context-menu delete, orphan cleanup, flame load).
  The current row is styled via `.trackRowSelected` (accent inset bar +
  tinted name + row wash, overriding the even-row/hover backgrounds).
- **About-panel changelog parser** (`Changelog.tsx`) folds hard-wrapped
  bullet continuation lines into the previous item — it used to keep only
  the first line of each `- ` bullet. The user-facing 0.9.3–0.9.5 entries
  were also condensed to outcome-level highlights; the detail lives here.

### Changed

- **Single-row timeline header** (`TimelineSection.tsx` + module CSS): the
  dope sheet's zoom toolbar row is dissolved into the header, which now reads
  as bordered "aisles" — playback (transport + frame counter), settings
  (FPS/frames/speed/loop), View (zoom −/%/+, Fit, Seek, Curve; labeled), and
  Keys (Auto, Del; labeled) — via new `.headerGroup`/`.headerGroupLabel`/
  `.viewBtn` styles (labels hidden ≤480px). `seekOnSelect`/`showCurve` state
  lifted from `DopeSheet` to `TimelineSection` (same persisted key); the zoom
  controls stay in `DopeSheet` (they need its refs) and are exposed upward via
  a `registerViewApi` callback (`DopeSheetViewApi`), cleared on unmount so a
  collapsed timeline hides the View group. `KeyframeInspector` renders only
  while a keyframe is selected instead of holding an empty 32px placeholder
  row. The dope sheet container lost its floating-card chrome (8px top radius
  and 1px border) and the `.content` wrapper its 4px inset, so the sheet
  joins the header seamlessly and spans the panel edge-to-edge. All
  `data-testid`/`data-tour-target` hooks preserved.
- **Affine/color drags keyframe per pointer-move** (`AffineEditor.tsx`,
  `FlameColorEditor.tsx`): handle drags now call `keyframeEditedParams` after
  every `setTransform`/`setColor` — the same contract as the sliders (Auto
  re-records animated params; the track-changes diamond records anything,
  creating first keyframes) — with `breakUndoCoalescing()` on gesture end so a
  whole drag stays one timeline-undo step. The drag-end
  `createGestureKeyframer` (300 ms debounce) is removed from
  `keyframeOnChange.ts` along with both call sites. The final-transform handle
  now passes `keyframePathBase="finalTransform"` so it participates too.
  Rationale: while the timeline holds a frame (`isDrivingView`),
  `applyTimelineToFlame` overrides tracked params every render — deferring the
  keyframe write to a drag-end debounce froze the rendered IFS for the whole
  drag, then snapped it to the end state.

### Fixed

- **Ruler/tracks playhead desync on panel resize** (`useZoomGestures.ts`): the
  seek-ruler lane and the tracks area are separate horizontal scrollers, and
  any `frameWidth` change (zoom buttons, Alt+wheel, pinch, or the panel resize
  handle driving `containerHeight`) let the browser clamp each `scrollLeft`
  independently — shifting the ruler arrowhead off the tracks playhead until a
  Fit/zoom-out reset both. A new effect re-anchors on every `frameWidth`
  change: the frame at the lane's left edge is kept stable (scrollLeft scales
  by the width ratio) and the same value — clamped to the smaller of the two
  scroll ranges — is written to both panes; the ruler wrapper's own scroll is
  pinned
  to 0. `useScrollSync` swaps its broken re-entrancy flag (programmatic
  scrolls fire their events asynchronously, so the flag never covered the
  echo) for idempotent value-guarded writes.
- **Responsive track-name column no longer skews alignment**
  (`useTrackNameWidth.ts`): CSS shrank `.trackName` to 100px/80px under
  768px/480px while every JS offset (ruler spacer, tracks-playhead `left`,
  curve gutter, auto-fit math) used the 130px constant, shifting diamonds off
  the ruler's frame axis on tablets. The width is now a single reactive
  `matchMedia` signal consumed by the cells and all offset math; the CSS
  media-query width overrides are gone.

## [0.9.5] - 2026-07-02

Undo/redo overhaul, driven by a full audit of both undo systems (flame
change-history + timeline snapshots). Each area landed as its own commit with
a dedicated test suite; undo behavior is now locked in by ~50 unit tests
(`createStoreHistory.test.ts`, `timelineUndo.test.ts`, `undoRouting.test.ts`).

### Fixed

- **`createStoreHistory.set()` ran mutation callbacks twice** (once through
  `produceWithPatches` for patches, once through solid's `produce` for the
  store). Any non-deterministic callback desynced store from history:
  "New transform"/"Add variation"/"Add symmetry" mint UUIDs inside setters, so
  undo was a silent no-op and redo duplicated transforms; dice rolls recorded
  values never shown. The store now reconciles the `produceWithPatches` result
  — callbacks run exactly once. Stack payloads are deep-cloned in (and results
  cloned out on undo/redo), fixing reference-aliasing where later store edits
  silently rewrote history entries and corrupted redo.
- **Timeline undo lifecycle**: `loadTracks` clears both stacks + the coalescing
  key (a load is a document boundary — Ctrl+Z used to restore the previous
  flame's tracks onto the new flame, orphaned transform ids and all).
  `addKeyframesAtCurrentFrame(paths, {coalesce})` records grouped multi-path
  writes as ONE entry with per-gesture coalescing (the symmetry-rotation knob
  pushed 4 snapshots per pointer-move — ~600/drag, evicting the whole capped
  history; it now uses AngleEditor's new `keyframePaths` prop).
  `runWithSingleUndo()` groups bulk ops: Randomize/Smart animation, Colors,
  preset pills and morph setup were one entry PER KEYFRAME (20-120/click).
  Gesture ends + playhead moves break coalescing; `removeKeyframe`/
  `removeAllKeyframesForPath` no-op guards stop junk entries wiping redo.
- **Cross-system routing** (`utils/undoJournal.ts` + `utils/undoRouting.ts`):
  entries in both systems carry a shared recency seq; Ctrl+Z/Ctrl+Shift+Z/
  Ctrl+Y and the toolbar buttons all route through one arbiter — undo reverts
  the LAST action wherever recorded, redo replays forward in original order,
  and a new edit in either system invalidates redo in both. Previously Ctrl+Z
  drained the entire timeline stack first (the first press after a recorded
  drag looked like a no-op) while the buttons only drove flame history.
  Journal participation is opt-in; the variation browser's preview histories
  stay isolated. Timeline stacks got a version signal so button states are
  reactive.
- **Writer batching/silencing**: ScrubInput scrubs wrap in preview/commit
  (was one history entry per pointer-move — camera theta/phi/R/FOV, affine +
  colour lists, symmetry folds); OrientationGizmo batches drag-orbit and the
  axis-snap rAF ease (~70 entries per axis click); the 3D wheel-zoom commit
  timer is tracked/cleared (stale timers committed previews mid-gesture; 2D
  gets the same drag/pinch takeover cancellation). New
  `ChangeHistory.setSilently()` for automated writers: animation export wrote
  one entry per exported frame; the 3D auto-exposure follower re-recorded
  exposure after every radius undo, destroying redo.
- **Ctrl+Z in text-entry inputs**: the two keyboard dispatchers each carried a
  copy of the active-input guard and only one had the text-entry input types
  (number/search/...). Extracted to `shortcuts/activeInputGuard.ts` and
  shared — typing in timeline FPS/frames, export dimensions or variation
  search no longer triggers app undo.

### Follow-up pass — the audit's remaining gaps, closed

- **Timeline undo writes values back.** `timelineUndo`/`timelineRedo` now push
  each surviving changed track's value at the current frame back through the
  flame writer (removed tracks stay untouched — their flame edit is its own
  history entry), so keyframe undos are visible even when the timeline isn't
  driving the view. `setFlameValue` (the timeline's writer) became silent —
  recording it double-counted preset keyframes and would have turned
  write-backs into fresh flame entries.
- **Timeline config is undoable.** Undo entries snapshot config alongside
  tracks; `updateConfigUndoable(partial, coalesceId?)` records user edits
  (fps/frames/speed scrubs coalesce per gesture; loop/auto-fps toggles are
  single steps); `setLoopMode` is undoable including seamless's `endFrame`
  extension, with an idempotence guard. Load/system syncs keep raw
  `setConfig`. +5 tests.
- **Palette selection lives in the flame** (`renderSettings.palette`,
  optional schema field, entries embedded): apply/remove is ONE history entry
  covering colors + palette (no more half-reverts leaving grading on), and
  the palette survives save/share/load. +1 schema test.
- **Blend composition lives in the flame** (`renderSettings.blendFlame` as
  re-validated plain data + `.blendWeight`): pick/adjust/clear/morph-setup
  are ordinary history entries — the "Remove blend flame" X is no longer an
  unrecoverable click — and blends survive save/share/load. Gallery hover
  previews write silently. +1 schema test.
- **Custom-variation deletes are guarded and recoverable**: deleting a
  variation the current flame uses asks for confirmation
  (ConfirmDeleteVariationModal), and every delete offers a 10s toast Undo
  that re-registers the variation under its original id
  (`restoreCustomVariation`). The library is app-level state, so recovery
  goes through the toast rather than Ctrl+Z.

## [0.9.4] - 2026-07-02

### Added

- **Track-changes diamond (keyframe on change).** New global persisted opt-in (`editor/keyframe-on-change`, default off; replaces `keyframeOnRandomize` / the "Keyframe on randomize" checkbox). While on, every edit records keyframes at the current frame — including the _first_ keyframe, unlike the timeline's Auto mode (which is unchanged and composes with it). Wired through shared helpers in `utils/keyframeOnChange.ts`: `keyframeEditedParam` (ScrubInput scrubs + typed commits, Slider, AngleEditor), `keyframeChangedParams` (affine/color dice), and `createGestureKeyframer` (affine graph drags — 2D translate `c,f`, scale/rotate `a,b,d,e`, 3D translate `d,h`, per-axis `a,e,i`/`b,f,j`/`c,g,k` — and color-wheel drags, debounced 300 ms with full paths captured per gesture and flush-on-unmount). All recording is gated on `timeline.animationEnabled()` so a persisted ON state can't write ghost keyframes outside animation mode. UI: `TrackChangesDiamond` (gradient gem, per-instance SVG ids) overlays the affine + color canvases and heads both list editors; `enableChangeTracking` threads from `MainWorkspace` so preview-flame editors (variation modal) stay inert.
- **New Flame** button (`FloatingActions`, plus icon): `history.replace` to `initExample`/`initExample3D` per current dimension (undoable), plain-load path via `setLoadedAnimation({tracks: []})`; unsaved work (flame + tracks) is flushed to Recents first since tracks aren't in change history.
- **Timeline "Animate" button** (Sparkle icon) replaces the one-shot `Gen` + `Subtle` (removed: `randomizeParams`, `buildParamPool`, `subtleBlend`, `randomValueForPath`; `randomizeColorsParams` lost its `subtle` param). It opens the sidebar Flame Randomizer with its Animation Settings section expanded and scrolls to it — `FlameRandomizerCard` is now controlled (`open`/`onToggleOpen` + `expandAnimationEpoch`), and `openAnimationGenerator` also dismisses the blend gallery / quick-pick overlays (ordering matters: overlays close before the epoch bump so a remount can't swallow the expansion).
- **Autosave & save-awareness.** Dirty tracking via a baseline JSON snapshot (flame + tracks) reset on loads (LoadFlame modal, drag-drop, welcome pick, shared link, randomizer-history load, 2D/3D switch) and saves; each starting point rotates a per-session autosave id so sessions can't clobber each other's entry. Silent save-to-Recents on `pagehide` (incl. bfcache freezes) whenever dirty — independent of the periodic setting. Periodic autosave: first dirty tick asks once via an action toast (Yes/No persisted in `editor/autosave-recents`), then upserts one entry per session on a configurable interval (`Data Management` card: enabled + 1/2/5/10 min pills). Outgoing dirty work is also flushed before any load/new/mode-switch replaces the flame. `upsertRecentFlame` reports write failures (quota) so a failed save never marks the flame clean, and rewrites use structural-only validation so a schema regression can't mass-drop stored flames. One-time 5-minute save/export reminder with a persisted "Don't show again". Toasts support action buttons (`ToastAction`), dismiss-before-run.
- **3D variation browser affine panel**: removed the `dims() !== 3` gate in `VariationSelector` — `AffineEditor`/`AffineListEditor` already handle 12-coef 3D affines.

### Changed

- **Handle layering & stacked-handle picking.** `createSelectedLastEntries` (new util) orders transform entries with the selected id last while preserving tuple identity, so `<For>` _moves_ rows instead of recreating them — the selected handle paints on top, natively receives stacked clicks, and an in-flight select-on-press drag survives the reorder (`createDragHandler` aborts on unmount). Applied to the affine editor and color wheel. The affine editor additionally renders each transform in two passes (`part: 'box' | 'center'`): all scale/rotate boxes paint below all center dots, so one transform's edges can never cover another's grab point; dimmed (non-selected) grips keep `pointer-events: none`.
- Timeline undo hardening: `undoStack` capped at 100 snapshots and continuous same-param/same-frame re-records (auto-keyframe / track-changes during a scrub) coalesce into a single undo entry (`lastKeyframeUndo` run-tracking, broken by any other push/undo/redo).

### Fixed

- Sidebar tour copy updated for the diamond (was describing the removed "Keyframe on randomize" checkbox).
- Plain-flame drag-drop now routes through `setLoadedAnimation({tracks: []})` like the modal, clearing stale timeline tracks and resetting dirty tracking.

## [0.9.3] - 2026-06-27

### Added

- **Graceful WebGPU fallback / degraded shell.** When WebGPU is unavailable or the device is lost mid-session, the app degrades instead of going blank or hanging: a `gpuStatus` signal (`lib/gpuStatus.ts`) drives a degraded `RootContext`, `AutoCanvas` gates every surface behind a `PreviewPoster` ("WebGPU preview unavailable" + a support link), and a WebGPU init timeout guarantees the resource resolves so the shell always mounts. `WebgpuAdapter` listens for `uncapturederror`/device-loss and flips the status; render loops halt immediately on loss (no console spiral); recovery is reload-only. `pagehideCleanup` frees GPU resources on teardown (flag-gated experiment, default off).
- **Debug panel GPU stats.** The perf panel now shows live gallery-preview count and tracked GPU-buffer MiB, surfaced as signals from `vramLog.ts` (cheap `+=` per alloc/free; console tracing still gated on `VITE_DEBUG_VRAM`). Lets you watch the gallery's preview gating keep canvases bounded without console spam.
- **GPU-enabled e2e suite** (`packages/app/e2e/variation-gallery.gpu.spec.ts`, local-only). Real-GPU regression cover: gallery memory stays bounded under fast/sweep scrolling, closing the picker frees previews, parametric edits re-render their tile. Reusable helpers in `e2e/helpers/gallery.ts`. The `*.gpu.spec.ts` suffix keeps these out of CI (`playwright.config.ts` `testIgnore`) and into the headed `chromium-gpu` project (`playwright.resilience.config.ts`).

### Changed

- **Variation-gallery previews are visibility-gated and scroll-debounced.** A single shared `IntersectionObserver` rooted on the scroll container (`createSharedIntersectionObserver` in `utils/useIntersectionObserver.ts`) mounts a tile's live preview only while it's within — or near (`rootMargin`) — the gallery viewport, replacing the time-based `DelayedShow` that mounted all ~800. A global debounced `isScrolling` signal (`utils/isScrolling.ts`) defers mounting until ~180ms after the last scroll, so fast/jerky scrolling no longer spawns hundreds of half-rendered canvases. Live canvases stay bounded to the on-screen window (~20-30) instead of climbing into the tens of GB; `ComputeGate` still throttles concurrent renders, and each `VariationPreview` snapshots to a static `<img>` and frees its canvas when done.
- **Gallery VRAM bounds.** Thumbnail point count capped; compiled IFS compute pipeline cached per `(root, signature)` instead of recompiled per preview.

### Fixed

- **Firefox: gallery tiles no longer squeeze, collapse, or overlap.** Tiles size via the `padding-bottom: 56.25%` trick, **not** `aspect-ratio` — a grid item sized only by `aspect-ratio` with absolutely-positioned children doesn't size its auto grid row, so tiles overflowed and overlapped (~40%) in both engines. A `min-height` floor (safe with the global `border-box`) means even a GPU device-loss reflow that drops the resolved percentage padding to ~0 can't collapse a tile into a pile of stacked labels.
- **Firefox: gallery scrollbar no longer overlaps the last column.** `scrollbar-gutter: stable` is a no-op under Firefox overlay scrollbars (Linux/GTK), so `VariationSelector`'s gallery reserves a real `padding-right` gutter, which clears the bar for both overlay and classic scrollbars.
- **Main IFS point-count readout no longer clobbered by gallery previews.** Global point-count writes were gated on `!props.onAccumulatedPointCount`, which neither the main renderer nor `VariationPreview` passes; previews overwrote the main readout when a picker was open. Gated on `isExportRenderer` (the main workspace renderer) instead, matching `renderTimings`.
- **Live-preview count and VRAM ledger could drift negative.** The count is now set-membership by a per-preview token (idempotent — a cleanup without its matching mount can't push it below zero), and `Flam3` frees the exact byte count it allocated (`pointCountPerBatch` is reactive and can differ by free time).
- **Editing a parametric variation re-renders its gallery tile.** A per-item version bump (`paramRev`) discards that tile's cached snapshot when its sliders change, so the edited tile goes live and re-renders to quality (previously only the right-side preview updated).
- **Per-preview GPU buffer leak** (`pointPositions`/`pointColors` were never destroyed on unmount — ~24MB each at 1e6 points); legible posters, labelled GPU resources, gated editor loops, hushed teardown noise.

## [0.9.2] - 2026-06-26

### Added

- **Share flames with embedded custom variations**: `SharePayload` gained an optional `customVariations` field; `ShareLinkModal` has an "Include N custom variations" toggle (on by default when the flame references any), collected via `collectFlameCustomVariations`. On load, every embedded variation is re-validated through the same allowlist compiler as locally-authored code (`importSharedVariations`) — never trusted as-is — and registered _transiently_ (in-memory, not persisted). A consent modal (`ImportVariationsModal`) lets the recipient pick which to save via toggleable pills (select-all, scrolls when many). Variations whose WGSL already matches one in the library are detected by content and surfaced under "Already in your library" (the flame is remapped to the existing copy, never overwritten); id collisions are re-keyed.
- **Share a single custom variation** via a self-contained `?cv=` link (`encodeVariationShareUrl` / `decodeVariationShare`, inline deflate+base64, no shortener). A per-item Share action in the Custom Variations sidebar and a Share button in the Custom Variation Editor tab bar (disabled until the variation compiles) both open the link modal. Opening a `?cv=` link decodes + re-validates the variation and shows a load modal (`ShareVariationModal`) with a live GPU preview before saving; when the variation is already owned it shows "Close" instead of "Save to library".
- **Custom-variation marker** in the per-transform variation list: an accent dot for live custom variations, red when the flame references one deleted from the library (`isCustomVariationRegistered`, reactive via `customVarsVersion`), with a "Custom Variation &lt;name&gt;" tooltip on the dot.
- **Dev flag `VITE_SKIP_WELCOME`**: when `true` (set it in `.env.local`), skips the welcome screen on startup — and with it the on-startup hardware-tier detection that lives inside it — falling back to the 'high' tier. Off by default; for local dev and for driving the app with Playwright/agents.

### Changed

- **`getNormalizedVariationName`** now returns a custom variation's human name (from the registry) for `custom_*` ids, so the variation browser, transform chips, quick picker, docs and search all show the name instead of the opaque `custom_<uuid>` id (falls back to the id if the def isn't registered).
- **Custom-variation previews** (the editor preview and the shared-variation load preview) now mirror the VariationSelector gallery settings — exposure floored to 1.3, gamma 5.0, gaussian-disk point init, colorSpeed 0 — extracted to a shared `makeCustomVariationPreviewFlame`; they previously rendered much darker than the gallery.
- **Loop guard** in `compileCustomVariationCode` (runs before transpile, for every custom variation — local or shared): only statically-counted `for` loops pass; `while`/`do-while` and dynamic-bound `for` are rejected with a hint. Caps: per-loop iterations (1024), nesting depth (3), combined iterations along any nested path (4096), loop count per variation (16). A 16 KB source-length cap bounds untrusted parse/compile cost.
- **flam3 XML export** omits custom variations (no flam3/Apophysis equivalent); a transform left with none falls back to `linear="1"`, and the "Copy flam3 XML" action toasts how many were dropped.

### Fixed

- **Math Mode tutorial** (`TutorialModal`): the injected MathJax SVG was run through DOMPurify, which strips the `<svg>` wrapper, `viewBox` and glyph `<defs>`, collapsing each equation to a thin rule line. The markdown shell is now sanitized first and the trusted MathJax SVG injected into the placeholders afterward (never through DOMPurify); `svg.fontCache='none'` makes each SVG self-contained; math glyphs use `color: inherit`.
- **Inline math in table cells**: `renderMarkdown` swapped inline `\(...\)` math for an empty `<mathinline>` element before running `marked`, which escapes such an element's opening tag inside GFM table cells — leaking a literal `<mathinline id="0">` onto the page (e.g. the Exponential & Logarithmic tutorial page). Inline placeholders are now an inert alphanumeric text token that `marked` passes through verbatim.
- **Editor tab-bar buttons**: the Share and "?" buttons no longer sit flush against each other (6px gap; WGSL/Math tabs stay joined).

### Security

- Custom-variation code arriving via a shared flame or a `?cv=` link is re-validated through the exact same allowlist compiler as locally-authored code (acorn AST parse → tinyest → banned-name denylist → `Object.hasOwn` builtin allowlist → arity → typegpu → sandboxed GPU WGSL) — the payload's claims are never trusted, and shared variations are registered transiently rather than silently persisted. The loop guard and 16 KB length cap bound untrusted parse/compile/GPU cost.

## [0.9.1] - 2026-06-25

### Added

- **Variation documentation**: a docs "pill" in the variation browser opens an in-app reference for every variation. Parameter types and ranges are derived from the editors themselves; each entry shows its math formula and the generated WGSL for both 2D and 3D variations, alongside IFS-pipeline and API guides. Documentation/formulas were backfilled across the full set — 87 simple (non-parametric) variations, ~200 general-group parametric variations, all 43 3D variations, and the post/pre/crop/cut/blur/dc transforms — including a fix for over-escaped backslashes in 12 3D formulas.
- **Home-page link** in the Help/About hero icon row: a new stroke-style `Globe` icon (`icons/globe.svg`, registered in `icons/index.ts`) links to `https://about.chaos-master.com`, opened in a new tab. Placed first in the row, ahead of the Ko-fi / GitHub / Discord links.

### Changed

- **LoadFlameModal**: the subtitle, upload/drop zone, dimension filter and gallery now live inside a single scroll container (`.scrollBody`, renamed from `.galleryScroll`), so the whole modal body scrolls as one unit instead of pinning the upload zone at the top. This frees vertical space for the gallery on small / mobile / tablet viewports. The modal title bar (with the close button) stays fixed.
- **Focus ring** (`styles/index.css`, global `:focus-visible`): introduced a `--focus-ring-color` token (`#6366f1` light / `#818cf8` dark — the app's indigo accent) to replace the hard-coded violet `#7c3aed`, and slimmed the ring from `2px` outline / `2px` offset to `1.5px` / `1px`. Still keyboard-focus only and `!important`, so the WCAG 2.4.7 behavior is preserved.
- **Sidebar add-flame buttons** reordered to `New transform → Add symmetry → Migration` (was `Migration → New transform → Add symmetry`), in `MainWorkspace.tsx`.
- **Bottom-right floating controls** consolidated into one row: the standalone fixed-position `BenchmarkButton` now renders inside `SoftwareVersion`'s `.versionContainer` (ordered Benchmark → Docs → version/About) instead of floating separately at `bottom: 2.75rem`. Dropped its own `position: fixed` and tuned its size to match the Docs / About pill height.

### Fixed

- **Migration**: the import-warnings panel is now height-bounded and scrolls instead of overflowing the modal when an imported file produces many warnings.
- **Timeline**: render the held/seeked frame on scrub release, not just the frame counter.

### Chore

- Bumped the app package version `0.9.0` → `0.9.1` (the in-app version badge reads `version` straight from `package.json` via `src/version.ts`).
- CI (already on `main`): deploy workflows skip on forks via a job-level `github.repository` gate; the eslint job's heap was raised to avoid OOM; workflows run on Node 24.

## [0.9.0] - 2026-06-20

Consolidated production release covering the full `0.9.0`–`0.9.10` development
series (the in-development patch versions were squashed into this single `0.9.0`
entry to match the released app version and tag `v0.9.0`).

### Added

- **Share to Discord** is now bot-protected: a Cloudflare Turnstile check plus per-IP rate limits guard every share. If the post can't go through, a manual fallback lets you download the image (the flame is embedded in the PNG) or copy a share link.
- New built-in example **"Clifford Reverie"** (Clifford attractor woven with csch2_bs, swirl and popcorn).
- **Smart Animate**: a one-click animation generator that combines a curated preset from each category (camera, render, color, affine) into a full, designed-feeling loop — alongside the existing pick-the-aspects **Randomize Animation**.
- A **Clear existing keyframes first** toggle for the animation randomizer (on by default) — turn it off to layer a new animation onto your existing keyframes.
- **Morph**: a **Morph…** action picks an end flame and animates the current flame into it across the timeline (an animated version of Blend), editable like any keyframe track.
- **Loop styles** for the timeline: **Seamless** (plays there-and-back so the last frame flows into the first) and **Cycle** (each animated property wraps on its own timing) — both make a GIF-style loop without adding keyframes. Combine with a morph for an A→B→A loop.
- **Smooth (spline) interpolation**: each keyframe can use **Linear**, **Spline** (smooth Catmull-Rom curve), or **Constant** (stepped), set from the keyframe inspector or by right-clicking a keyframe.
- **Curve editor**: a **Curve** toggle on the dope sheet shows the selected parameter as a value-over-time graph — drag points to change value or retime them, double-click to add, right-click to set easing/interpolation.
- **New animation presets**: Kaleidoscope (spins the final transform — great with Symmetry), Bloom, Shear Sway, and Glow Pulse.
- **Randomizer preview gallery**: browse a page of random-flame previews and click one to apply it, instead of click-spamming Generate. An **Advanced gallery** modal adds bigger previews, a count selector, mutation "breeding", and preview size/brightness controls.
- **Inspect before applying**: a hi-res preview action on each gallery item shows a flame large and at high quality before you load it; gallery thumbnails also render sharper on more capable GPUs.
- **Variation groups in the randomizer**: enable or disable whole categories of variations (General, Blur, …) at once; new flames default to General + Blur.
- **Collapse all transforms**: a sidebar button folds every transform card at once.
- **Benchmark workload badge**: the results view and the shareable image now show which benchmark (Small / Medium / Large) was run.
- **Frame-preview options** in the animation export: preview every Nth frame for a quick overview of long animations, a **Render more** button, and Low / Mid / High quality presets.
- **Background exports**: image and (opt-in) animation exports render in the background, so you can keep editing while they finish. A top-right Exports panel tracks each job with progress, 2D/3D and file-type badges, and frame count, plus **Stop & Save** and **Cancel**.
- **Export resolution & aspect ratio**: pick 1K / 2K / 4K and an aspect ratio (Auto, 1:1, 16:9, 9:16, 4:3) for both image and video exports.
- **Fly-mode roll & free flight**: in 3D fly mode, **Q/E** roll the camera and **Space/C** move up/down, for full six-degrees-of-freedom navigation.
- **Live FPS readout** while playing the timeline in Auto FPS mode.
- **Keyframe on randomize**: an opt-in toggle in the colour and affine editors so a single randomize keyframes every changed value at once.
- **Deselect a transform** by right-clicking (or long-pressing on touch) its affine handle.
- **GPU details on Firefox**: the device panels now show your GPU on Firefox.
- **Point Batch** render setting (animatable): how many points each chain plots per batch — set it to 1 for the classic behaviour.
- **3D auto-exposure**: a toggle and **Strength** slider that keep close-range 3D flames from blowing out as you zoom in.
- **Mitchell–Netravali filter** (2D and 3D) for sharper resampling, toggled from the action widget.
- **Transform selection**: click a transform's colour swatch to select it and dim the rest; `Esc` clears it.
- **Colour editor grid/list views** and animatable per-transform colours — the randomizer can animate colours too, not just the palette.
- **Export preview shows the blended flame**, so it matches the result.
- **Benchmark**: small/medium/large flame selector, achievement badges, and save-as-PNG.
- **Fly mode for 3D flames**: a first-person navigation toggle (action widget, second row, 3D only) that lets you move _through_ the fractal. `W`/`S` fly along the view direction, `A`/`D` strafe, `Q`/`E` descend/ascend. Click the canvas to capture the mouse for first-person look via the **Pointer Lock** API (move to look, `Esc` to release; drag-to-look is the fallback when lock is unavailable). Movement speed is adjustable live by scrolling while flying, and a **Speed** scrub appears in the View Controls next to the camera options.
- **Smart affine mutation mode**: the Flame Randomizer's _Mutate_ now offers **Smart** vs **Full** affine handling. Smart composes the existing affine with random, well-defined rotate / scale / flip / translate operations (2D and 3D), so mutations stay recognisable instead of collapsing the map; Full keeps the previous per-coefficient randomization. The mode is remembered between sessions.
- **Copy full (permanent) share link**: the Share dialog now explains that short `?s=` links expire after 60 days and adds a **Copy full link** action for the self-contained `?flame=` link, which carries all the data inline and never expires.
- **Storage usage & data management (About panel)**: a new _Storage & Data_ section shows how much space each group uses (settings, recent flames, generated history, logo/favicon history) with item counts and a total. A **Danger Zone** offers two separate, confirm-gated actions — clear all settings, or delete all stored flames — each listing exactly how many items and how much space will be recovered.
- **Backup / export all flames as a ZIP**: from the same panel, export a ZIP of your flames as JSON descriptors and/or PNGs with the flame embedded (from the stored history thumbnails). Recent, generated and logo/favicon groups are individually selectable, the export content is switchable (**JSON + PNG / JSON only / PNG only**), and a `manifest.json` records the export. (Built on `fflate`; fresh high-resolution batch renders are a planned follow-up — any flame can already be loaded and re-exported at full quality.)
- **Rich link-sharing previews (Open Graph)**: shared flame links now produce a social preview card on Discord, Slack, X, Facebook and LinkedIn that shows the actual rendered flame. When you create a share link the app renders the flame, downscales it, embeds the flame descriptor into the PNG, and stores it on Cloudflare R2 (content-addressed by the payload hash); the Worker serves the image and injects `og:` / `twitter:` meta tags for both `?s=` short links and `?flame=` long links. Downloading the preview image lets you load the flame straight back into the app. Runs entirely on the Cloudflare free tier.
- **Request-benchmark deep link**: a `?benchmark` query param (also `?benchmark=1` / `?benchmark=true`) skips the welcome screen and opens the benchmark dialog on load, so the app lands one click ("Run Benchmark") from a standardized GPU benchmark. `?benchmark=auto` additionally starts the run automatically; `?benchmark=0` / `?benchmark=false` are treated as off.
- **More 3D variations**: Added 11 new 3D variations — 7 parametric (`rectangles3D`, `splits3D`, `modulus3D`, `separation3D`, `blob3D`, `bent2_3D`, `zScale3D`) and 4 simple (`hemisphere3D`, `scry3D`, `square3D`, `blur3D`) — ported from their 2D counterparts and extended along the z axis.
- **3D starting flame preset**: Added `initExample3D`, a clean single-`linear3D` identity flame, to the example/preset list as a blank-slate 3D starting point.
- **Curated 3D variation previews**: Added tuned `previewFlames3D` overrides (pre-affine, params, exposure and camera) for `pdj3D`, `rectangles3D`, `fan3D` and `sinusoidal3D` so their gallery thumbnails present the variation shape naturally instead of the flat identity default — the 3D analog of the existing 2D `previewFlames` overrides.
- **3D Fractal Flame Rendering**: Implemented a WebGPU-based 3D rendering pipeline for IFS fractal flames.
- **3D Example Gallery**: Added new architectural 3D examples (Examples 32-44) and 6 3D animated preset loops.
- **Smooth 3D Controls**: Added instant key-loop panning (W/A/S/D and arrows) for smooth 3D camera navigation.
- **Performance Cap**: Integrated dynamic rendering caps (capping active frames to 8 iterations) during viewport orbiting, panning, and timeline playback to keep interactions responsive.

### Changed

- **Security**: the Discord webhook is no longer embedded in the app bundle — sharing goes through the Worker, which holds the webhook as a secret. The **Join Discord** invite is likewise served via a `/discord` redirect (kept out of the bundle and rotatable) instead of being hard-coded.
- The variation browser's large preview now renders at full quality on capable (high/ultra) GPUs instead of a heavily throttled mode that looked noisy/over-bright and updated jerkily.
- Palette animation presets are clearer: **Palette Sweep / Palette Bounce / Palette Speed Up / Palette Speed Wave** (was the ambiguous "Phase"/"Speed").
- The **Subtle** randomize toggle now clearly shows when it's on.
- In 3D, the camera **θ (theta)** value is shown wrapped to 0–360° instead of growing without bound.
- **Colour editor**: left-click a wheel handle to select it and click again to deselect (right-click still deselects).
- **One active selection** across the randomizer card — the gallery and recent-history highlights no longer show at the same time.
- **Animation export previews** now match the chosen export **aspect ratio** (including the hover popup), and the preview controls are reorganised into a cleaner settings panel that locks while previews render.
- **Exposure** value in the render settings shows two decimals, so it no longer flickers under 3D auto-exposure.
- **Stable transform order**: transforms stay put — new ones appear at the bottom, and undo restores an item to its original place.
- **Clearer animation button**: a distinct icon and tooltip for each state (enable / pause / disable).
- **Expanded guided tours** covering the timeline, Point Batch, symmetry, randomizer, metadata, 2D/3D and fly mode — with every step landing on the right control.
- **Protected transforms**: editing a selected transform no longer disturbs the others, with clearer affine handle states.
- **Action-widget row regrouped** with clearer tooltips.
- **Randomize transform colour** now picks any hue evenly (it used to lean toward red/orange).
- **Variation thumbnails** are brighter and crisper.
- **3D zoom floor**: orbit zoom is clamped (use fly mode to go closer) so extreme zoom can't blow out brightness.
- **Theme toggle moved from `D` to `Ctrl/Cmd+D`**: plain `D` is part of the 3D camera's WASD pan controls, so it double-fired (panning the camera _and_ flipping the theme). The dark/light toggle now lives on `Ctrl/Cmd+D`, and the 3D camera ignores movement keys pressed with a modifier. The About panel's shortcut list reflects the new binding and gains a dedicated **3D Camera** section documenting orbit (left-drag), pan (right/middle-drag, WASD/arrows) and scroll-to-zoom.
- **Schema-validated preview flames (2D & 3D)**: Refactored the flame descriptor schema into a shared `makeFlameDescriptorSchema` factory that produces both 2D (`FlameDescriptor`) and 3D (`FlameDescriptor3D`) descriptors. The variation-preview and randomizer flame builders now go through `defineExample`/`defineExample3D` instead of unchecked `as unknown as FlameDescriptor` casts, so every render default is filled consistently.
- **Dimension-aware flame validation**: `validateFlame` now dispatches to the 3D schema when a descriptor declares `dimensions: 3`, preserving 12-parameter 3D affines (`a`–`l`) instead of silently stripping them to a 2D affine on load.
- **Color grading defaults**: Restored the missing `vibrancy` fallback in the color-grading uniform writer to match its sibling fields, hardening against any flame that omits the field.
- **Brighter, closer 3D variation previews**: Raised the 3D preview exposure and pulled the preview camera closer (via `getDefaultFlameByVarType3D`) so 3D variation thumbnails read clearly at gallery size.
- **Directional Lighting Shadow Model**: Refactored `lightFactor` calculations in the shader to use saturated interpolation, preventing negative scaling and harsh black creases when `lightPower > 1.0`.
- **Smoother Shading Normals**: Lowered normal estimation `zScale` from 150.0 to 100.0 to reduce noise artifacts.

### Fixed

- **Mitchell-Netravali (MN) filter grain**: the MN sample weight is now clamped to ≥ 0 before the fixed-point cast. Negative kernel lobes cast to `u32` are undefined in WGSL and wrapped to huge values on some GPUs, producing bright speckle grain (worst while panning/zooming, clearing when still). Fixed in both the 2D and 3D pipelines.
- Selecting a variation in the browser no longer over-brightens the preview — the flame keeps its own exposure (variation thumbnails stay bright only for legibility).
- The timeline/dope-sheet **resize handle now works on touch devices** (e.g. iPhone), not just larger screens.
- The dope-sheet **Curve** and **Seek** toggles now reflect their on/off state immediately when tapped.
- **Animation export**: the per-frame point counter no longer reads "0 / 0" for 2D flames, and the finished-export thumbnail shows the real first frame instead of a blank/green rectangle.
- Animated **edge-fade colour** now actually applies during playback/export (the keyframe track was writing to the wrong place).
- **Animation presets**: Scale, Rotate 90°, Drift and the auto-animation spin now move the flame correctly (they used the wrong affine coefficients), and the **Pan** presets actually move the camera during playback.
- **3D fly mode**: mouse-look no longer veers off after you roll the camera, and exiting fly mode re-levels the horizon for orbiting.
- The timeline playhead now spans **all** tracks when scrolled, not just the visible ones.
- Keyframe values display with sane precision instead of a long string of decimals.
- Fixed a shader-compilation error in the **Pixel Flow** variation.
- Custom variations are now categorised correctly.
- Quality-preset buttons highlight on hover instead of dimming.
- The hi-res flame inspect no longer darkens as points accumulate.
- **Timeline scrubbing on tablets** no longer loses the touch and stops partway.
- **Pause stays clickable during playback**, and the dope sheet stays readable while playing.
- **2D and 3D keyframes stay separate** when switching a flame between 2D and 3D.
- **3D export fixes**: 3D flames export correctly, and the orbit "clap" near the poles is gone.
- **Export progress** no longer flickers, and **Stop & Export** can't be double-clicked while a job finalizes.
- **About panel** layout on mobile.
- **More variation thumbnails** render visibly (framing and brightness fixes).
- **Safer flame loading** for older and 3D saved flames.
- Slow-mixing flames no longer darken as they keep rendering.
- The 3D final transform no longer collapses into a flat "pancake" when its handle is dragged.
- Variation thumbnails no longer render colourless, shrinking, or invisible.
- The quick-variation gallery keeps its thumbnails when a category filter is applied.
- Colour editor: handle NaN guard, grid/list toggle placement, and toolbar cleanup.
- **Right/middle-click drag-to-pan in the 3D view did nothing**: the 3D camera routed middle- and right-button drags to its pan handler, but the shared drag helper (`createDragHandler`) silently ignored every button except the left one, so mouse panning never started — only WASD/arrow-key panning worked. The drag helper now takes an optional `button` set, and the 3D camera registers pan on the middle (1) and right (2) buttons while orbit keeps the left button. Right-click still suppresses the context menu over the canvas.
- **3D pan speed was unusable at zoom extremes**: pan distance scaled linearly with the orbit radius, so panning was wildly fast when zoomed far out and crawled when zoomed in close. The radius factor is now clamped to a sane range for both mouse and keyboard panning.
- **`D` could get stuck in 3D camera/fly mode**: `D` is also the theme-shortcut letter, so when a modifier joined a held `D` (or it repeated modified) the camera kept its keyup-less "down" state and drifted. Movement keys pressed with a modifier are now released, and all held keys are dropped when the window loses focus. While flying, movement keys are also claimed in the capture phase so page-level browser extensions (e.g. Vimium's single-key `d`) can't intercept or half-swallow them.
- **Animation-randomizer keyframes flagged as invalid**: the dope sheet's "orphaned track" check used a hand-maintained allowlist that omitted `finalTransform` (and `blendWeight`, `colorInitMode`, background/edge colors, …), so valid keyframes — e.g. the _Final Transform Spin_ preset — were shown red with a "tracking target is missing" warning. The check now derives the set of valid built-in parameters from the authoritative parameter list.
- **Variation previews rendered as blank gray blobs**: Preview flames built for the variation selector and quick-picker gallery skipped schema validation after the 3D expansion, leaving render defaults unset. A missing transform `visible` forced the IFS probability to 0 (no shape) and a missing `vibrancy` multiplied chroma by 0 (no color). Previews now show correct, colored variation shapes in both 2D and 3D.
- **Dark halo around 3D variation previews**: the 3D preview thumbnails ran the adaptive density-estimation blur that the 2D thumbnails skip, which smeared the projected cloud's sparse edge into a vignette. The 3D thumbnails now render without it, matching the 2D path.
- **3D parametric variations showed no parameters**: the variation selector and the main-workspace sidebar gated the parameter editor on a 2D-only check (`isParametricVariation`), so 3D parametric variations (e.g. `pdj3D`) exposed no sliders. Both now use a combined 2D/3D parametric check (`isAnyParametricVariationType`).
- **`fan3D` azimuthal seam**: the wedge wrap used `i32()` truncation toward zero instead of `floor`, so azimuths below `-spreadTheta/2` folded the wrong way and left a seam on the −x side. Now uses `floor` for a correct modulo across the full angular range.
- **WebGPU Memory Leaks**: Solved a critical VRAM leak and crash by untracking animated timeline frames during blur pipeline checks and implementing cleanups for WebGPU pipeline buffers.
- **Adaptive Blur Depth**: Restored Z-depth copying in the adaptive blur pipeline so that depth coloring and directional lighting apply correctly to blurred frames.
- **Blend Gallery Exclusion**: Excluded 3D flames from the 2D blending view.

### Performance

- **~3.4× faster rendering**: flames now resolve much faster (about 5 → 17 billion points/sec on the reference flame) by plotting every iteration after warmup and reusing work between passes. Tune it with the new **Point Batch** setting.
- The brightest regions no longer overflow into dark or garbage pixels.

### Security

- Patched the **esbuild** and **ws** advisories.

### Internal

- Extracted shared share-link and OG-preview helpers (`utils/shareLink.ts`, `utils/blob.ts`) so the Share Link modal and the Discord share build links identically — a short link when available, with graceful fallback to the inline `?flame=` link.
- Local dev: added a `wr-dev` script (`wrangler dev --env dev`); the vite dev server now proxies `/api` and `/discord` to the Worker and fails fast when it isn't running; added a pre-commit hook that auto-formats staged files.
- Dependencies: bumped `wrangler` to 4.103.0 and pinned `undici` to `^7.28.0`, clearing the open security advisories.
- Resolved a long-standing case where local `pnpm typecheck` could pass while CI failed on the same commit: the build output (`dist/`) was being type-checked, which silently widened the validation (valibot) types to `any`. The type-check now excludes build output, strict `noImplicitAny` is enabled, and a pre-push hook keeps local and CI in lockstep.

## [0.8.9] - 2026-06-11

### Added

- **Custom Variation Editor**: Integrated a CodeMirror 6 custom code editor with live WGSL compilation and AST arity verification.
- **LaTeX Math Mode**: Added Math Mode to transpile LaTeX equations to WGSL with MathJAX equation typesetting previews.
- **Math Mode Tutorial**: Added a step-by-step interactive tutorial modal with clickable indicator dots and scrollable, responsive layouts.
- **Hardware Benchmark Suite**: Introduced an off-screen WebGPU performance benchmark, console telemetry, leaderboard panel, and a "Copy as Image" result card exporter.
- **Added Variations**: Integrated pre-blur, post-rotate, post-spherical, post-spinZ, and a wide array of new simple variations.

### Changed

- **Variation Refactor**: Refactored variation categories to better organize and manage flame parametric variations.
- **Animation Exposure**: Scaled up default exposure levels by +1.5 across all timeline animation examples for a brighter default experience.
- Silenced verbose timeline rendering logs to reduce console clutter.
- **Export Progress UI**: The progress bar now displays an explicit "Encoding Video..." status and prevents cancellation during the critical muxing finalization phase.
- **Hardware Tier Benchmark**: Fixed a bug where Chromium would aggressively throttle the benchmark's `requestAnimationFrame` to 1 FPS because the off-screen canvas was `opacity: 0` and 1x1 pixels. The container is now `10x10` pixels with `opacity: 0.01` to ensure high-end GPUs can run at maximum frame rates.
- **Dynamic Iteration Scaler**: Changed the timing fallback clamp from `0.1ms` to `0.001ms`. High-refresh-rate monitors without native WebGPU timestamp support will no longer artificially bottleneck the compute workload. Fixed a severe mathematical dead-zone in the scaler where `Math.floor()` would permanently trap the iterations at `1` if the browser's fixed overhead was greater than the target budget (by switching to `Math.round()`).
- **Benchmark Stability**: The benchmark frame budget is now bounded to 50ms (~20 FPS) instead of aggressively freezing the browser. This gracefully achieves 100% GPU saturation without triggering Timeout Detection and Recovery (TDR) crashes on weak tablet GPUs.

### Fixed

- **WebGPU Memory Limits**: Animation export at 4x upscale no longer crashes due to `Out of Memory` errors. The WebGPU adapter now explicitly requests the hardware's maximum supported buffer sizes (e.g., 2GB) rather than defaulting to the baseline 256MB.
- **Encoder Fail-Fast**: Fixed a bug where asynchronous video encoder failures (such as Firefox refusing massive 8K resolutions) were swallowed silently, causing the app to needlessly process all frames before crashing at the end. The pipeline now halts immediately on encoder failure.
- **Highlight Roll-off**: Fixed a bug where `highlightPower` did nothing because the tone-mapped value was prematurely saturated before gamma correction. Highlights can now naturally exceed `1.0` and be gracefully desaturated.
- **VRAM Lifecycle Race Condition**: Fixed a bug where `Flam3.tsx` unmounting would trigger buffer destruction while a GPU command was still in flight, causing VRAM accumulation/leaks and console errors.
- **Blend Flame Clear Button**: Fixed the CSS for the 'clear blend flame' (x) button to be properly visible in the UI.

## [0.8.8] - 2026-06-10

### Changed

- **HDR Highlight Power**: Uncapped luminance clamping to allow true HDR highlights to bloom. `highlightPower` now elegantly rolls-off bright cores into white rather than producing harsh clipping bands.
- **Exposure and Contrast**: Decoupled exposure and contrast math. Exposure now acts as a pre-log multiplier simulating linear light gathering, while contrast scales the post-log density curve. Note: This breaks backwards compatibility with previously saved exposure/contrast states as they are no longer mathematical duplicates.
- **Palette Colors**: Palette gradient mapping now dynamically shifts in response to Exposure and Contrast adjustments.
- Silenced verbose timeline rendering logs to reduce console clutter.
- **Color Grading Math**: Decoupled exposure and contrast. Exposure now correctly acts as a linear multiplier on bucket density before the logarithmic scale, while Contrast applies a power curve to the log-density.
- **Hardware Tier Benchmark**: Fixed a bug where Chromium would aggressively throttle the benchmark's `requestAnimationFrame` to 1 FPS because the off-screen canvas was `opacity: 0` and 1x1 pixels. The container is now `10x10` pixels with `opacity: 0.01` to ensure high-end GPUs can run at maximum frame rates.
- **Dynamic Iteration Scaler**: Changed the timing fallback clamp from `0.1ms` to `0.001ms`. High-refresh-rate monitors without native WebGPU timestamp support will no longer artificially bottleneck the compute workload. Fixed a severe mathematical dead-zone in the scaler where `Math.floor()` would permanently trap the iterations at `1` if the browser's fixed overhead was greater than the target budget (by switching to `Math.round()`).
- **Benchmark Stability**: The benchmark frame budget is now bounded to 50ms (~20 FPS) instead of aggressively freezing the browser. This gracefully achieves 100% GPU saturation without triggering Timeout Detection and Recovery (TDR) crashes on weak tablet GPUs.

### Fixed

- **WebGPU Memory Limits**: Animation export at 4x upscale no longer crashes due to `Out of Memory` errors. The WebGPU adapter now explicitly requests the hardware's maximum supported buffer sizes (e.g., 2GB) rather than defaulting to the baseline 256MB.
- **Encoder Fail-Fast**: Fixed a bug where asynchronous video encoder failures (such as Firefox refusing massive 8K resolutions) were swallowed silently, causing the app to needlessly process all frames before crashing at the end. The pipeline now halts immediately on encoder failure.
- **Highlight Roll-off**: Fixed a bug where `highlightPower` did nothing because the tone-mapped value was prematurely saturated before gamma correction. Highlights can now naturally exceed `1.0` and be gracefully desaturated.
- **VRAM Lifecycle Race Condition**: Fixed a bug where `Flam3.tsx` unmounting would trigger buffer destruction while a GPU command was still in flight, causing VRAM accumulation/leaks and console errors.
- **Blend Flame Clear Button**: Fixed the CSS for the 'clear blend flame' (x) button to be properly visible in the UI.

## [0.8.7] - 2026-05-29

### Added

- **Guided App Tours**: Implemented an interactive tour system using the Spotlight API to help onboard new users. Includes general App Tour, and specialized step-by-step Creation Tours.
- **Shortened URLs**: Added support for generating shortened sharing URLs for flames.
- **Discord Share Integration**: Added one-click Discord sharing directly from the application.

### Changed

- **Unified Animation Widget**: Merged the Enable Animation and Play/Pause buttons into a single smart toggle in the floating actions widget.
- **Timeline Auto-Hide**: Fully synchronized Timeline UI with Animation Mode. Hiding the Timeline automatically disables Animation Mode and vice versa.
- **Logo/Favicon Generator**: Generator now smartly initializes loaded with the exact flame you currently have on the canvas, instead of a random flame.
- **Command Logging**: `[cmd:execute]` API execution logs are now silenced by default and only emit when `IS_DEV` mode is active, reducing console noise during spotlight tours.

### Fixed

- **Generator Concurrency Bug**: Fixed `[Invalid Texture]` and `[Invalid CommandBuffer]` WebGPU crashes that occurred when rapidly clicking the "Generate Random" button in the Logo/Favicon exporter.

## [0.8.6] - 2026-05-27

### Changed

- **About panel**: Compact mode toggle changed from a stateful toggle to explicit On/Off setter, preventing race conditions.
- **About panel shortcuts layout**: Keyboard shortcut grid on small screens now uses a more compact grid layout instead of stacked columns, with smaller key caps.
- **Welcome screen branding**: Title uses gradient text, tech pills have distinct accent colors (cyan/blue/green), and a new version info button links to the About panel.

### Fixed

- **Duplicate `view-transition-name` error**: Fixed browser error "Unexpected duplicate view-transition-name: modal" that occurred when opening the Changelog from the About panel. Both stacked dialogs shared the same CSS transition name.
- **Escape key closing wrong modal**: Pressing Escape while the Changelog was open on top of the About panel would close the About panel instead. Fixed by wiring the native dialog cancel event to dismiss the topmost modal, and removing the conflicting global keyboard shortcut handler.

## [0.8.5] - 2026-05-27

### Changed

- **Vibrancy Logic**: Decoupled Vibrancy from the Topographical Density map. Vibrancy now acts as a true saturation multiplier for the flame's structural colors, while the topographical palette overlay is kept gracefully bounded.
- **Palette Settings UI**: Palette rendering options (Speed, Phase, Mode) are now visually dimmed and disabled in the sidebar when no palette is selected.
- **Palette Speed Scale**: Adjusted the Palette Speed slider to max out at 10 to encourage smoother gradient mapping (removing the hard schema bound to allow custom scrubbing for power users).
- **UI Theme**: Decoupled UI dark/light theme from the draw mode. Switching draw mode (light/paint) no longer changes the UI appearance. A new "UI Theme" toggle is available in the About panel (General Settings), and the `D` keyboard shortcut now toggles the UI theme. Theme preference is persisted to localStorage.

### Fixed

- **Cyclic Palette Wrapping**: Fixed sharp color banding at gradient boundaries by implementing perfect cyclic interpolation wrap-around for palette sampling in the shader.
- **Background Color**: The user's explicit background color choice is now always respected. Previously, setting white in light draw mode would auto-swap to black.

## [0.8.4] - 2026-05-27

### Changed

- **Variation pill touch preview**: Touch-and-hold on variation pills (list mode) now triggers a live preview on the canvas, matching the gallery mode behavior. Context menu suppressed during long press.

### Fixed

- **Guided tour spotlight**: Consolidated step-change effects to prevent racing between immediate and delayed position measurement. Card positioning now uses actual DOM dimensions instead of hardcoded estimates, preventing the tooltip from overlapping the target on smaller screens.
- **Tour `beforeShow` hooks**: All sidebar and timeline tour steps now ensure their required panel is open before spotlighting, fixing missing targets when panels were toggled between steps.

## [0.8.3] - 2026-05-27

### Changed

- **Render dialog responsive layout**: Image and animation export tabs now stack vertically on small screens with a compact preview pane and scrollable controls.
- **Keyboard shortcuts mobile layout**: Shortcuts in the About panel stack vertically on narrow screens for better readability.
- **Commit SHA badge**: Styled as a green pill in the About panel.

### Fixed

- **Modal height on iOS/mobile**: Changelog and render dialogs no longer collapse to near-zero height on mobile Safari. Replaced flex-based height resolution with explicit viewport-capped max-heights.
- **Modal close button styling**: Synchronized close button design across all modals (Changelog, Render, etc.) with polished icon button style.
- **Keyboard shortcuts collapsing**: Fixed shortcuts grid disappearing on small screens due to flex shrink behavior with `overflow: hidden`.
- **GitHub icon color on iOS**: Fixed icon rendering black instead of inheriting theme color by adding explicit `fill="currentColor"` to the SVG.
- **Changelog fetch path**: Uses `BASE_URL` abstraction instead of hardcoded root path, fixing 404s on non-root deployments.
- **View controls occlusion**: Added padding to avoid overlap with the version tag; horizontal scrolling enabled for touch devices.
- **Unused Button import**: Cleaned up dead import in ModalTitleBar.

## [0.8.2] - 2026-05-27

### Added

- **Mobile floating actions widget**: Double-tap the drag handle to collapse the widget into a compact dot in the top-right corner. Tap the dot to restore. Fully draggable in all directions on touch devices.
- **Copy Device Info**: New button in the About panel copies full GPU and browser metadata (user agent, screen, WebGPU device, VRAM, CPU cores) to clipboard for easy bug reporting.
- **MobileContext**: Shared reactive mobile/touch detection context (`useMobile`) for consistent responsive behavior across components.
- **Guided Tours section**: App Tour, Sidebar Tour, and Timeline Tour buttons added to the About panel.

### Changed

- **About panel redesigned**: Compact hero layout with title, icons, and version badges on a single row. Section titles now use small uppercase with accent bars (matching sidebar style). Keyboard shortcuts rendered as realistic keycaps with gradient and shadow. Tour buttons feature accent-bar hover effect.
- **About panel width**: Increased from 30rem to 34rem for a more spacious layout on desktop; still responsive on mobile.
- **GPU info pills**: Two-color pill system -- green for hardware specs (Device, Max Buffer, VRAM), blue for identification (Vendor, Architecture).
- **Branding**: Renamed version display from "Chaos Master" to "CM", removed alpha tag for a cleaner look.
- **Debug panel**: Converted close button to a chevron toggle tab on the panel edge. Starts collapsed by default on small screens. Flex wrapper layout prevents occlusion with timeline controls.
- **Console log viewer**: Constrained width with horizontal scrolling to prevent long log lines from blowing out the About panel.
- **Changelog icon**: Fixed stroke-based SVG rendering (was invisible due to `fill: currentColor` on a stroke-only icon).
- Removed verbose WebGPU/canvas `console.info` debug logs from `WebgpuAdapter.ts` and `AutoCanvas.tsx` that were added during iOS debugging.

### Fixed

- **iOS WebGPU crash**: Fixed canvas context initialization by ensuring the canvas element is attached to the DOM before calling `getContext('webgpu')`, resolving crashes on iOS Safari/WebKit.
- **iOS touch support**: Added touch event handling for dope sheet resize bar and timeline scrubbing.
- **iOS `structuredClone` compatibility**: Replaced `structuredClone` usage with manual cloning for environments where it is unavailable.
- **SolidJS fragment error**: Refactored GPU info grid to use `For` with a data array instead of nested fragments inside elements, which is not valid in SolidJS.
- **Lint errors**: Fixed 7 lint violations (`no-restricted-globals` for `navigator`/`performance`, `no-floating-promises`) across `ConsoleLog.tsx` and `ErrorHandling.tsx`.

## [0.8.1] - 2026-05-26

### Added

- **Symmetry System**: Full symmetry panel with rotational (Cn) and dihedral (Dn) symmetry groups. Compact 2-column gallery shows per-transform angle editors, visibility toggles, and remove buttons.
- **Symmetry Angle Keyframing**: Symmetry transform angles can be keyframed in the timeline. All 4 rotation matrix components (a, b, d, e) are keyframed simultaneously for correct interpolation.
- **AngleEditor inline mode**: New `mode="inline"` renders a self-contained circular knob with degree value overlaid inside the track, used for compact symmetry gallery items.
- **Adaptive Density Estimation**: flam3-style density estimation filter with per-pixel adaptive Gaussian blur. Quality and estimator curve controls exposed as sidebar sliders.

### Changed

- **GPU Pipeline Optimization**: Density estimation uniform updates (quality/curve) now write directly to GPU uniform buffers instead of recreating the entire pipeline on every slider change.
- **Palette buttons restyled**: "Load More" and "Import flam3 Palettes" buttons now use the app's neutral design language with proper dark/light theme support instead of the previous solid-fill style.
- **Symmetry controls layout**: Type dropdown and Folds scrub input now display correctly on their own grid rows. Fixed ScrubInput's `grid-column: 1 / -1` override that prevented it from sitting next to its label.
- Symmetry gallery items use right-aligned action icons (eye/remove) via a `.sym-actions` flex container with `margin-left: auto`.
- Type dropdown font reduced to 0.65rem for visual balance.
- AngleEditor inline track increased to 30px with 0.55rem font for better readability.

### Fixed

- **Paint mode background color**: Switching to paint draw mode now correctly auto-swaps the background to white when the current background is default black (and vice versa). Previously, the auto-swap only triggered when `backgroundColor` was `undefined`, but new flames always had it explicitly set to `[0,0,0]`.
- **"No preview to commit" console warning**: Silenced the benign `console.warn` in `createStoreHistory.commit()` that fired when `pointerUp`/`pointerCancel` events occurred without a matching `startPreview` (e.g., click-without-drag, browser-initiated cancel).
- **AngleEditor fluid dragging**: Fixed angle editors snapping to discrete values instead of continuous rotation by correcting the drag handler's angle calculation.

## [0.8.0] - 2026-05-22

### Added

- **Timeline & DopeSheet**: A massive new keyframe animation system. Animate flame transforms and variations over time using a non-linear timeline editor.
- **Auto-Animation Generator**: A one-click generative tool to automatically populate timeline tracks with smooth, mathematical interpolations and continuous rotations.
- **Export Animations**: Render animated flames frame-by-frame directly in the browser and export them as image sequences or sprite sheets.
- Advanced resize handles and UI layouts to seamlessly dock the Timeline at the bottom of the viewport.

### Changed

- Replaced old floating action widgets with a unified set of tools that seamlessly integrate the new timeline features.
- Improved Palette Selector UI with softer padding and more elegant interactive elements.

## [0.7.9] - 2026-05-18

### Added

- Point initialization modes for the IFS pipeline: random square, random disc, and Perlin noise, each configurable per-flame.
- Perlin noise variation (`perlinNoise`) in the parametric variation set.
- `GateContext` to cap the number of concurrently running WebGPU flame instances in the variation selector, preventing GPU saturation.
- VRAM usage logging utility (`vramLog`) for GPU memory diagnostics.
- `isDefined` utility helper.
- WebGPU/Firefox crash audit notes in `docs/audit/`.
- Project conventions document in `docs/audit/`.
- `sitemap.xml` for the deployed app.
- Additional built-in example flame (`example8`).

### Changed

- Variation selector now kills preview canvases once a flame reaches high render quality, reducing idle GPU load.
- Preview canvases are limited by an intersection-observer-gated concurrency pool, so off-screen thumbnails do not consume WebGPU resources.
- Point init mode is now surfaced as a selector inside the variation selector previewer.
- `AffineEditor` SVG matrix calculation guarded against non-finite values to prevent `NaN` attribute errors.
- `VariationSelector` reactivity loop fixed: store reads inside side-effects are now wrapped with `untrack`/`void` to prevent `Maximum call stack size exceeded` crashes.
- `ifsPipeline` refactored to decouple uniform updates from pipeline recompilation, reducing VRAM churn on Firefox/Linux AMD (RDNA4).
- Blur and color-grading pipelines hardened against concurrent dispatch during rapid UI interactions.
- `ComputeGate` capacity management updated for more predictable back-pressure behavior.
- `HelpModal` content and layout updated.
- Wrangler and domain configuration updated for dev and prod deployment targets.

### Fixed

- `TypeError: t is not a function` crash caused by redundant `produce()` wrappers around store setters in the variation selector.
- SVG affine transform displaying `NaN` values when camera matrix contained non-finite entries.
- Point init preview failing to update when the initialization mode was toggled, caused by incorrect `untrack` placement in `Flam3.tsx`.
- Lint warnings for declaration-vs-usage shadowing in `AffineEditor` and related components.

## [0.7.8] - 2026-05-17

### Added

- Deployment scripts for dev and prod environments.
- In-app changelog viewer.

## [0.7.0] - 2026-04-10

### Added

- WebGPU based IFS Flame Generator core.
- Affine transform editor.
- Variation selector with real-time preview.
- Support for multiple variations per transform.
- Exposure and skip iterations controls.
- Color initialization modes.
- Dark and light theme support.
- Export to PNG with embedded flame metadata.
- Shareable links with state encoded in URL.

## [0.6.0] - 2026-02-15

### Changed

- Improved rendering performance using TypeGPU.
- Refactored IFS pipeline for better scalability.

## [0.5.0] - 2025-12-20

### Added

- Basic histogram rendering pipeline.
- Quality presets (Low, Medium, High, Ultra).

## [0.4.0] - 2025-11-10

### Added

- Support for parametric variations.
- Undo/Redo history for flame state.

## [0.3.0] - 2025-09-25

### Added

- Drag and drop support for loading flames from PNGs.
- Basic variation set (linear, sinusoidal, spherical, swirl).

## [0.2.0] - 2025-08-15

### Added

- View controls (zoom, pan, pixel ratio).
- Background color selection.

## [0.1.0] - 2025-07-01

### Added

- Initial prototype of the flame generator.
- Basic UI with Solid.js.
