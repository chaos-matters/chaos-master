# Session recorder — what is covered

Companion to `docs/plans/semantic-recorder-plan.md`. That plan says how the
recorder works; this says **which controls it actually captures today**, and
what a recording still misses.

Coverage includes the flame document, the timeline's separate history, audio
wiring, viewport state and cross-system undo/redo. Direct setters still exist
for derived animation/export writes and preview copies; those are deliberately
not user actions.

## How to read it

A control is **covered** when it dispatches a registered command or emits a
validated result snapshot, which means the recorder logs it and a replay
reproduces its authored workspace output. An **uncovered document or timeline
write** still works normally — it writes anonymously, which the recorder
counts as an _unnamed write_ and reports in the pill and in the saved file's
`unnamedWriteCount`. A log with a non-zero count is telling you it cannot fully
reproduce that session. Each one is also saved by name in `uncapturedSteps`
(when it happened and why it was not captured, for example "Exposure, made
outside the recorded commands, at 0:43"), and the pill, the library and the
replay panel open the count into that list. A take saved before the names
existed says "Details were not saved by the version that recorded it."
instead.

Some state lives outside both histories, so the unnamed-write detector cannot
see it. Those gaps are called out explicitly below rather than being hidden
behind a misleading zero. The recorder also does not try to be a clickstream:
opening a modal, changing a search filter, or browsing candidates is not a
step unless it changes authored workspace/output state.

This inventory is about authored workspace/output changes. Navigation-only
gestures — scrolling, hover, selecting or collapsing a card, switching an
editor tab, and opening a picker without choosing anything — are presentation,
not session steps. Follow-cam reconstructs the owning transform, affine,
colour, timeline, or audio surface. Stable controls use exact anchors; result
snapshots and broader workflows carry a validated semantic origin that points
to their safe owning surface when no single persistent control exists.

**Not recorded is not the same as broken.** Nothing below changes how the
editor behaves; it only changes whether a session can replay it.

## Covered

| Area                  | Controls                                                                                                                                                                                                                                                                                                                                       | Command / replay value                                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render settings       | 3D auto-exposure toggle and manual re-base, clearing background colour back to Auto, gamma, exposure, contrast, vibrancy, highlight power, skip iters, point batch, density estimation, estimator curve, palette mode/phase/speed, background colour, draw mode, colour-init, point-init, depth colour, light power, 3D auto-exposure strength | `flame.setRenderSetting` (dotted path vocabulary)                                                                                                                   |
| Camera                | pan, zoom, pinch, orbit, look, fly, 3D theta/phi/radius/fov/roll/target                                                                                                                                                                                                                                                                        | `flame.setRenderSetting` on `camera.*` / `camera3D.*`; agents use `camera.center/panTo/panBy/zoomTo/zoomBy/frame`, which resolve to the same anchors                |
| Transform card        | probability, colour speed, add ("+" and custom-variation "Add to flame"), show/hide, delete (including last-one-resets), randomise colour                                                                                                                                                                                                      | `flame.setProbability`, `flame.setColorSpeed`, `flame.setTransformVisible`, `flame.deleteTransform`, `flame.setTransformColor`                                      |
| Variations            | weight, parametric params (whole-object editors too), add ("+"), show/hide, delete (including last-one-resets), dice randomise, quick-picker type change, variation-browser apply                                                                                                                                                              | `flame.setVariationWeight`, `flame.setVariationParams`, `flame.setVariationVisible`, `flame.deleteVariation`, `flame.setVariation`, `flame.applyVariationSelection` |
| Affine editor         | handle drags (translate, rotate, scale), pre/post, 2D and 3D; LIST coefficient scrubs, dice and reset                                                                                                                                                                                                                                          | `flame.setAffine`, `flame.setTransformAffine`                                                                                                                       |
| Colour editors        | colour wheel drag, colour scrub inputs, dice, reset, randomise ALL colours                                                                                                                                                                                                                                                                     | `flame.setTransformColor`, `flame.setAllTransformColors`                                                                                                            |
| Palette               | apply, remove; natural-colour restore provenance across load, undo/redo and replay forks                                                                                                                                                                                                                                                       | `flame.applyPalette`, `flame.removePalette`, plus the bounded optional session/history snapshot                                                                     |
| Blend / morph         | pick partner (the step names the 40% weight the preview showed), clear partner, blend weight, morph setup                                                                                                                                                                                                                                      | `flame.setBlendFlame`, `flame.setBlendWeight`, `flame.setupMorph`                                                                                                   |
| Symmetry              | rotational and dihedral, n-fold; per-transform angle, show/hide and remove in the symmetry list                                                                                                                                                                                                                                                | `flame.applySymmetry`, `flame.setTransformAffine`, `flame.setTransformVisible`, `flame.removeTransform`                                                             |
| Document / generators | new flame; gallery, file, history, FLAM3, migration and logo-generator loads; randomise and mutate from the desktop card, the phone rail, the tablet deck and the agent tools; random-gallery apply; chosen breed, evolve, simulator and ancestry results; Art Director Load Candidate; the Arena's fighter Load                               | the exact resulting descriptor in `flame.load`                                                                                                                      |
| Metadata              | flame name, author and description, including the atomic patch committed from Export                                                                                                                                                                                                                                                           | `flame.setMetadata`                                                                                                                                                 |
| Undo / redo           | toolbar buttons and Ctrl+Z / Ctrl+Y, including one that reaches back before the take                                                                                                                                                                                                                                                           | the resulting `flame.load` or `recorder.restoreWorkspaceSnapshot`, so replay never depends on the viewer's private history stacks                                   |
| Final transform       | set/replace, handle drags, LIST coefficient scrubs and dice                                                                                                                                                                                                                                                                                    | `flame.setFinalTransform`, `flame.setFinalAffine`                                                                                                                   |
| Timeline              | animation on/off, current frame, duration, fps/auto-fps, playback scale, loop/mode, auto-keyframe, add/remove/move/retime keyframes, values/interpolation, remove/clear tracks, curve edits, presets, random/smart animation, morph tracks and whole-animation loads                                                                           | atomic `timeline.*` commands; compound and randomized edits become one value-pinned `timeline.loadTimeline` snapshot                                                |
| Audio wiring          | preset choice, every per-target row (feature, target, sensitivity, range, attack/release), reactivity on/off, file vs microphone, upload/clear resource identity                                                                                                                                                                               | identity-aware full snapshots carried by `audio.setMapping`, `audio.setEnabled`, `audio.setSource`, and `audio.applySnapshot`                                       |
| Sonification          | enabled state, model, scale, voices, timing, spatial and effects controls                                                                                                                                                                                                                                                                      | `sonification.setEnabled`, `sonification.setConfig`, and a bounded versioned snapshot                                                                               |
| Viewport              | quality preset, live canvas resolution, adaptive filter, stochastic filter, fly mode, timeline panel show/hide                                                                                                                                                                                                                                 | `view.*`                                                                                                                                                            |
| 2D ↔ 3D switch        | the toolbar toggle                                                                                                                                                                                                                                                                                                                             | `flame.load` + `timeline.loadTimeline` carrying the restored state                                                                                                  |
| Arcade narration      | Agent narration lines during Teach and Cinema (no UI control; issued by the `arcade_narrate` tool)                                                                                                                                                                                                                                             | `lesson.note` (the text is the caption on replay)                                                                                                                   |

### Exact output, condensed intent

Several rich workflows deliberately record their **finished value**, not every
internal choice that produced it:

- **Randomise, Mutate, history/candidate apply and originated file/gallery
  loads** carry the complete resulting flame in `flame.load`, plus a bounded
  origin that restores the initiating button or picker. Randomise and Mutate do
  so wherever they run: the desktop card, the phone rail, the tablet deck,
  `randomize_flame`, `mutate_flame` and `execute_command`. Migration and
  generated logo loads remain exact value-pinned actions with their existing
  labels, but do not yet carry a dedicated source origin. Replay never rerolls
  any of them. A take saved by an earlier version can hold seeded
  `flame.randomize` and `flame.mutate` steps from the rail, the deck or an
  agent. Those still replay, through the generator of the app that replays
  them, so a change to that generator can change what they build.
- **Art Director Load Candidate and the Arena's fighter Load** carry the loaded
  flame in `flame.load`, captioned for the candidate or the fighter ("Art
  Director: Candidate 2", "Arena: Ember"), and focus the Genetics menu, where both open.
- **An agent's change that a person cuts short.** A change an agent glides in
  (`execute_command` with `glideMs` or with Glide on, `glide.toFlame`) stops
  where it is when the person edits, and its step becomes a `flame.load` of the
  flame the document kept, under the agent's caption. The step is rewritten at
  the moment the undo entry is amended to that frame, so undo and replay agree.
  A glide that lands (its deadline, the next agent command, an undo) keeps its
  step. Record pressed while a glide runs lands it first, so the take starts
  from the flame the change arrives at.
- **Breed, Evolve, Population Simulator and Ancestry** carry the chosen child
  in `flame.load` and focus the genetics entry point. Browsing generations,
  changing genetics settings and comparing candidates inside those tools are
  not represented as recipe steps.
- **Random Animate, Smart Animate, Colors and timeline presets** carry the
  completed tracks in one `timeline.loadTimeline` snapshot. Replay never
  repeats `Math.random`; the validated origin preserves the initiating button,
  and Random Animate also carries its chosen preset ids as bounded caption
  detail.
- **Sonification** carries a bounded, independently versioned snapshot of the
  enabled state plus model, scale, voices, timing, space and effects. Each
  authored panel control is a semantic command; replay Undo/Redo restores the
  complete snapshot. AudioContext/device lifetime and the local “keep playing
  when closed” preference remain runtime-only.

An explicit recorded **Enable** is output intent, so replay reveals the
Sonification panel with its stop control; otherwise the app's hidden-audio
safety effect would immediately silence it. Replay Undo/Redo restores the
captured panel presentation and authored snapshot. With keep-playing off, a
user panel close or panel switch records **Disable** before hiding the panel;
with it on, the authored output remains enabled and only presentation changes.
If the user later changes that unrecorded preference, the current local safety
preference still wins when restoring a hidden panel. Closing the full editor
sidebar (including its mobile drawer) follows the same rule: the user-owned
hide records **Disable** first, while replay-owned presentation changes defer
the audio engine until their final authored state is known.

This is output-exact and compact, but it intentionally does not become a full
clickstream of generator/genetics exploration before a result is applied.

## Authored state not represented yet

The **Signal** column says whether the current recorder can warn about the gap.
Selecting a Home flame while a take is active is blocked with a toast; the
handoff is never allowed to replace the document underneath that recording.

| Area              | State / action                                          | Signal                           | Why it is still open                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Custom variations | committed WGSL/maths code                               | none for the code blob           | A code edit should not decompose into keystrokes. A portable take needs bounded starting definitions as well as semantic committed revisions, preflight compilation, transient registry state, collision handling and replay Undo/Redo restoration. The code lives in its own registry (`flame/variations/custom/CustomVariationRegistry.ts`), outside both histories, so nothing counts it. |
| Startup           | shared-URL apply, backup restore                        | unnamed-write or remount warning | These normally run before a recording. A recording that crosses one is marked rather than pretending continuity.                                                                                                                                                                                                                                                                             |
| Tours             | `tour:restore` snapshot                                 | unnamed write                    | `history.replace(..., 'tour:restore')` pushes an entry outside any command, so the take counts it as not captured. Deliberate: tour machinery, not a user-authored edit.                                                                                                                                                                                                                     |
| Audio             | the audio **file** itself                               | required-track metadata          | A buffer cannot ride in a JSON session. Wiring and required track name replay, but reactivity only enables when the matching file is already loaded (or an existing live microphone analyser is available).                                                                                                                                                                                  |
| Audio             | playback clock and per-frame modulation                 | none                             | Play, pause and seek are external runtime state, and audio bytes and playback position are not embedded. Modulation is a render overlay: it never writes the document, so a take stays exact and nothing is counted. The picture during playback still depends on the audio clock, which a take does not hold.                                                                               |
| Timeline          | loaded-animation autoplay, raw seeks                    | unreplayable transport marker    | Autoplay starts under suppression and a raw seek bypasses the commands, so neither is a step. Play and Pause themselves are recorded as `timeline.setPlaying(playing, frame)` steps, including a pause a workspace flow makes on the raw timeline.                                                                                                                                           |
| Video             | 3D auto-exposure follower, roll re-level after fly mode | none                             | Both are editor rules that write outside the take. The editor's replay runs them again; the artwork video builds its frames from the take alone and runs neither, so a 3D take that zooms with Auto exposure on, or leaves fly mode, can end the video on another exposure or roll than the editor.                                                                                          |

**The timeline is now watched.** Its `pushUndo` reports to the recorder the
same way the flame history's `onEntryPushed` does, so an uncovered timeline
edit raises the unnamed-write count instead of being invisible. Before this
pass a session could claim "0 unnamed writes" while half the app went
unrecorded — the count was a statement about the flame document only.

## Deliberate session boundaries

These are not missing output mutations and are intentionally outside the v1
artifact:

- modal open/close, hover previews, card/tab selection, searches and filters;
- randomizer ranges/preferences and genetics exploration before a result is
  applied (the applied result itself is exact);
- custom-palette-library create/edit/delete (the applied palette data is
  embedded in the flame action);
- timeline/audio transport clocks, analyzer progress and microphone
  permission/resource acquisition;
- export, download, clipboard, share and queue side effects. Metadata committed
  back to the flame and generated artwork loaded back into the editor are
  recorded. Opening Export is the deliberate modal exception: toolbar and
  keyboard both dispatch `export.png`; the external export remains excluded.

## Follow-up completeness audit

The 2026-08-15 follow-up landed bounded semantic origins for pinned flame and
timeline results; exact anchors and preparation for generator, timeline,
view, blend/morph, symmetry and transform-visibility controls; audio-panel
preparation; toolbar Render parity with the keyboard command; pointer-id
filtering for timeline drags; and a GPU-free static UI wiring ratchet. Replay
preparation reveals the Randomizer without authoring a sonification stop, and
reopens a collapsed symmetry card before targeting its controls.

The deliberate remaining work is:

1. Design portable custom-variation capture as a separate trust-boundary
   project: bounded starting definitions, semantic committed revisions,
   preflight compilation, transient registration/collision handling and
   replay Undo/Redo restoration. A single `variation.setCode` action is not
   sufficient when a take starts with an existing custom variation.
2. Add dedicated semantic origins for migration and generated-logo loads.
3. Collapse companion presentation commands from one-click workflows where
   they produce redundant adjacent captions.
4. Add a representative Playwright recording journey that clicks the real UI
   and asserts `unnamedWriteCount === 0`. The static ratchet protects known
   architecture, but cannot prove every new runtime control.

### Recommended sequence after recorder accessibility polish

This order is intentionally saved here rather than in a personal dotfile so
the reasoning travels with the recorder implementation:

1. **Runtime confidence:** add the representative Playwright journey above.
   Prefer GPU-independent controls in CI and keep the fuller WebGPU journey as
   a documented local test if the software-GPU runner remains unreliable.
2. **Library scale:** split IndexedDB summary metadata from session payloads.
   Listing Recordings should not hydrate and validate up to 100 payloads of up
   to 8 MiB each; load one payload only for Replay or Download and migrate the
   current rows in place.
3. **Replay narrative:** combine redundant companion presentation commands
   from Random/Smart Animate, Morph, animation loads and dimension switches;
   add the small migration/generated-logo origins in the same semantic-polish
   pass.
4. **Custom variations:** complete the trust-boundary design above before
   putting executable WGSL into a portable session. Until then, the loader's
   “external sessions are data, never code” guarantee remains true.
5. **Architecture, protected by the browser journey:** extract typed
   capture/apply ports for flame, timeline, audio, sonification, view and
   replay presentation, then move the live replay transaction out of
   `MainWorkspace` into a workspace replay controller. Preserve the current
   restoration ordering rather than attempting one large rewrite.
6. **Before format v2:** add golden released `.steps.json` fixtures and a
   session/action migration dispatcher. The current v1 schema is intentionally
   strict; the migration seam should land before the first breaking command
   or artifact change. Until then, `app.version` is written into every take
   and read nowhere, so a take from another version opens without a word, and
   any seeded steps it holds run through today's generator.

Smaller hardening can ride with the nearest item: reject duplicate command ids
in development/tests, bound unnamed-write diagnostics to a counter plus a
small ring, cache immutable replay preflight results for repeated seeks, guard
unsaved caption drafts on Close, and make recording discard/library deletion
recoverable rather than immediate. The next recorder-chrome edit should also
centralize the repeated panel material, button and responsive target tokens so
one surface cannot silently miss a density or accessibility fix.

## Resolved performance and fidelity findings

**1. Audio-reactive modulation no longer writes the document.** It is a
render overlay on the flame the canvas draws, so it never reaches undo or the
recorder: a take stays exact, nothing is counted, and long audio runs keep
undo and recorder memory bounded.

**2. ~~Wheel zoom logs one action per tick.~~ Fixed.** The original diagnosis
here was wrong: `WheelZoomCamera2D`/`3D` do bracket a whole gesture in one
`startPreview`/`commit`, so the undo stack was always one entry per gesture.
The flood came from the recorder's own coalescing, which only matched the
_immediately preceding_ action — and zoom-about-a-point alternates
`camera.zoom` and `camera.position`, so nothing ever matched. Coalescing now
keys anchors by command + target within the gesture, and one scroll-zoom is
one step again.

## Where recordings live

Stopping a recording saves it to IndexedDB (`chaos-master-sessions`, capped
at 100) rather than pushing a file at you. The **Recordings** button opens
the library, where each entry can be replayed, renamed (click the name),
downloaded as `.steps.json`, or deleted. A storage failure falls back to downloading the file, so a
recording is never lost to a full or unavailable database.

A take is kept even when the page goes before Stop. Leaving for the explorer
or the Benchmark Lab while a take records asks first, and going saves the take
to Recordings before the tab leaves; Stay keeps it recording. A reload, a tab
close or a history jump asks through the browser's own prompt. If the page goes
anyway, or dies without asking (a crash, a phone killing the app), the draft
the app keeps of a running take (`chaos-master-sessions`, table `drafts`,
written at most once a second while the take changes and when the page is
hidden) becomes a saved take the next time the editor starts, and a toast says
so. A take another open tab is still recording is left to that tab. An
agent's take keeps no draft.

Three ways to bring a session back:

- the **Recordings** library,
- **Open steps** (file picker), or
- **dropping** a `.steps.json` on the canvas — which loads no flame, just
  offers the session against whatever is open. A dropped `.json` that holds a
  flame (a descriptor, a share link's Copy JSON, a Recents record) opens as
  that flame instead. Dropping one of our PNGs or MP4s loads the flame _and_
  offers its session.

Opening or dropping an external take imports it into **Recordings** before
replay, so closing the replay never loses the file from the browser library.
Opening the exact same session again reuses its existing entry; edited caption
or hold variants remain separate recordings.

Everything that arrives from outside is data, never code. The loader caps raw
and decompressed session sizes, action/argument counts, nesting and string
budgets, validates the initial flame/timeline/audio schemas, and preflights all
commands before loading the session's starting state. Unknown command ids,
wall-clock transport and arguments of the wrong shape abort before the first
step, without touching the workspace. A value that passes that check and that
the command then declines, such as a gamma given as text, is skipped, and the
replay still reports the step as done. High-risk structural
commands (load, symmetry, randomize/mutate and timeline/audio snapshots) add
their own exact shape and allocation bounds.

## The follow-cam

`docs/channel-content-plan.md` §7 calls this the feature that decides whether
the videos are followable: a dense UI at full size while something small
changes in a corner is the number one reason tool videos lose people.

**Each recorded step carries a hint** — `param:gamma`, `ui:dope-sheet`,
`focus:tx:<id>` — saying _what to look at_, never where. Replay resolves the
hint to an element, keeps the IFS canvas fully luminous, quiets the surrounding
chrome, and captions the step. Two consequences worth stating:

- A session recorded in one window size directs correctly in another, and a
  hint whose control has moved in the markup can be fixed in
  `recorder/focus.ts` rather than being stale in every file ever recorded.
- Stable transform and variation identities keep repeated controls distinct;
  replay opens the relevant sidebar/timeline, expands the owning transform,
  selects it, and switches the affine or colour surface and mode before
  resolving the exact target.
- Because the hint lives in the recording, **a viewer's replay is directed
  too**, not just re-executed. That is the difference from a screen capture.

Hints are derived centrally from the command id and args (`focusHintFor`),
reusing the `data-tour-target` vocabulary the tours already keep honest; a
command can declare its own `focus` when the args do not say what changed.
A hint that resolves to nothing still leaves the flame unobscured; camera
moves therefore show their payoff directly rather than dimming the artwork.

When a resolved control is outside a scrollable sidebar, follow-cam reveals it
with `scrollIntoView({ block: 'nearest' })` before positioning the spotlight.
The focus button in the replay transport toggles this mode; the editor never
dims itself while you work, only during a replay.

## Authored captions and pacing

`docs/replay-duel-plan.md` §4 asks for three things from the file format.
All three are in:

| Field     | What it does                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------- |
| `note`    | An authored caption that overrides the derived label. "shear it sideways", not "Set gamma to 2.42". |
| `holdMs`  | How long to hold the step, overriding the measured gap (validated up to ten minutes).               |
| `focus`   | The follow-cam hint above.                                                                          |
| `initial` | Already present — the defined starting state both sides of a duel need.                             |

Edit them with the pencil button on any step in the replay list; **Save captions**
writes the result to the library as a new entry, leaving the raw take alone.

## Publishable replay video

The replay panel offers two deliberately different publication modes. Both use
the panel's current caption and hold edits at the selected replay speed without
requiring a separate save. A take with uncaptured steps exports the way it
replays: the steps it did not capture were never in its actions, so the video
skips them. Before such an export starts, the panel lists what will be skipped
and says from which step on the video may differ from the take; the next press
of the export button starts it.

**Artwork** queues a 1920 × 1080 landscape MP4 in the normal Exports tracker.
That frame matches the editor camera's landscape composition: the 2D camera
holds its vertical extent and reveals more of the flame horizontally, whereas
a square render would crop the authored view. The exporter
reconstructs the take in a private command context, so it never drives the open
workspace or borrows its current flame. Non-visual steps reuse the last artwork
frame instead of waiting for a renderer change that cannot occur. The MP4 burns
in the Lumen Apeiron replay tag, current caption, step count and progress line;
the complete `.steps` session is also embedded as metadata for round-trip
loading.

**Full interface** records the ordinary in-app replay in real time: the actual
flame, panels, timeline, follow-cam spotlight and captions visible in the
current viewport. The browser must ask which surface to share on every export;
choose **This Tab** and keep it visible until the replay finishes. The recorder
cannot select a tab or retain capture permission on the user's behalf. This
mode preserves the viewport aspect ratio and caps capture at a 1920-pixel long
edge and a 1080p pixel budget. It downloads an MP4 with embedded session data
when the browser's offline encoder is available, or a WebM without embedded
session metadata through the browser recorder fallback.

These are complementary outputs, not quality levels. Artwork is deterministic,
backgroundable and purpose-composed for a social post. Full interface is a
faithful recording of the app and therefore runs in the foreground at real
replay speed under the browser's screen-capture permission.

Replay video is silent in these first modes. Sessions intentionally contain
no audio bytes, and the exporter will not substitute an unrelated file or live
microphone from the current workspace. Aspect presets, explicit soundtrack
mixing, richer brand templates and semantic focus/gesture callout lines are
tracked in the plan's M6 follow-ups.

Artwork also refuses a take that renders a custom variation. Recorder v1 does
not package executable WGSL definitions, so accepting that take would make the
pixels depend on the exporting browser's local variation library rather than
the saved session. Full-interface capture can record what a locally configured
editor visibly renders, but it does not make the embedded session portable to a
browser that lacks those custom definitions.

Artwork requires the browser's offline video encoder and fails clearly instead
of substituting a non-deterministic real-time render. Full interface can fall
back to the browser recorder because real-time capture is its explicit
contract. Empty takes and videos longer than the current two-minute safety
limit are rejected before either expensive render or privacy-sensitive share
prompt begins.

## The dock (recorder UI)

Everything lives in one dock in the bottom-left: the record pill, and above it
the replay and library panels it opens.

- **Show/hide** — the record-dot toggle in the FloatingActions toolbar, or the
  dock's close button. Hiding is refused while a recording is running, so the Stop
  button can never disappear mid-take.
- **Collapse** — the chevron button drops the step list and the library, keeping the pill
  and the replay transport. This is the answer to a loaded session covering a
  third of the canvas; playback still works collapsed.
- **Transparency** — the half-circle button opens a resting-opacity slider plus a "fade" checkbox that
  dims the dock while the canvas is animating, exporting, or replaying, so it
  stays out of a screen recording. Hovering or focusing the dock always brings
  it back to full opacity, whatever the slider says.
- **Drag** — grab the dots at the left of the pill. Docked (the default) it
  sits in the bottom bar's flow; dragging switches it to fixed positioning so
  the bar does not keep a hole where it was. Double-click the grip to dock it
  again. Position, opacity, collapsed and visible states all persist.

On touch layouts the dock is not in a bottom bar:

- **Phone, and a tablet narrower than the deck** — no dock. More offers
  **Record**, and while a take runs **Stop and save**; the More button shows a
  recording dot meanwhile. No library or replay there.
- **Tablet with the deck** — the dock sits in the canvas's bottom leading
  corner, beside the navigation rail, hidden until More's **Show recorder**.
  That choice has its own preference, apart from the desktop's. While a take
  runs the dock stays up whatever it says.
- **Home or the Arcade over the editor** — while a take runs behind them, a
  **Recording** chip at the top offers **Stop and save**.

## Practical notes for recording

- Start the recording **before** the work you want captured; the log embeds
  the document as it was at that moment.
- To embed steps in an ordinary export, stop the recording first — the export
  picks up the **last finished** session. To publish the steps themselves as a
  video, open that take in Replay and choose **Artwork** or **Full interface**.
- `unnamedWriteCount` in the saved file is the honest measure of untracked
  flame/timeline writes, and `uncapturedSteps` names them. Zero means every watched document edit was
  represented; state explicitly listed under “Authored state not represented
  yet” remains outside that detector, and a matching external audio source is
  still required when the take used one.

## Sessions nobody recorded

A session can also be **synthesized** from a finished flame — planned backwards
from the descriptor rather than logged while someone worked
(`packages/app/src/recorder/synthesize/`, and `packages/app/scripts/README.md`
for the offline generator that writes one). It is the same
format, built from the same commands, with the same labels and follow-cam
hints, so replay, the step list and the video exporters need no special case.
One optional field, `synthetic: { strategy, seed, snapped, residual }`,
separates the two, and the Replay panel uses it to say **“A possible way to
build this”** instead of implying a recording. The field is additive, so the
format version is unchanged and older sessions still load.

The coverage table above is exactly what such a plan can express. What it
cannot — symmetry transforms (`_sym__…`, which only `flame.applySymmetry` can
mint), unregistered or custom variation types, and `edgeFadeColor`, which has
no `setRenderSetting` path — is carried by a single closing `flame.load` and
listed in `synthetic.residual`, so a reconstruction never quietly lands on a
different flame.

## Housekeeping worth knowing about

Three source files contained a **literal NUL byte** — two of them using one as
a string-join separator (`join('\0')` written as the raw character), one in a
doc comment. Git treats such a file as binary: no diff, no blame, no merge.
All three now use the `\0` escape, which is the same byte at runtime and
plain text on disk (`recorder/recorder.ts`, `utils/timeline.ts`,
`utils/flameImport.ts`).
