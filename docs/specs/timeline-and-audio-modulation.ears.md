# Timeline keyframing and audio-reactive modulation — EARS requirements

**Version:** 0.9.14 (`packages/app/package.json`) with the audio-reactive fixes of
chaos-matters/chaos-master#192 on top — the behaviour this describes
**Date:** 2026-09-28
**Scope:** The two systems that make a flame move over time — the timeline
(tracks, keyframes, interpolation, loop synthesis, auto-keyframing, transport)
and audio-reactive modulation (feature extraction, mapping evaluation,
attack/release envelopes, the wiring editor). It deliberately does **not** cover
the offline animation exporter (`utils/animationExport.ts`,
`ExportPngDialog`) beyond the audio modulation it replays (REQ-TA-039), the
recorder/replay wrappers in `recorder/timelineActions.ts`,
the Sonification panel, the WebMCP `arcade_*` audio tools, or the Timeline
panel's DOM layout — a missing requirement about any of those is out of bounds,
not a gap.

**Source:**

- `packages/app/src/utils/timeline.ts` — track/keyframe store, `resolveKeyframeValue`,
  loop synthesis (`resolveLoopValue`/`resolveSeamless`/`resolveCycle`), undo and
  coalescing, transport, `applyTracksToFlame`
- `packages/app/src/utils/easing.ts` — `applyEasing`, `catmullRom`, `clamp` (the copy
  the timeline actually imports)
- `packages/core/src/math/easing.ts` — a byte-identical second copy, re-exported from
  `packages/core/src/index.ts` (see REQ-TA-013)
- `packages/app/src/hooks/useWorkspaceTimelineBinding.ts` — the resolver/writer pair
  the timeline reads parameter values through and writes animated values back with
- `packages/app/src/utils/keyframeOnChange.ts` — the two auto-recording modes
  (Auto keyframe, track-changes) every slider calls after applying a value
- `packages/app/src/utils/audioAnalysis.ts` — FFT bands, beat/onset detection, the
  file and live analyzers, `getAudioFeatureNormalized`
- `packages/core/src/audio/` — the pure signal steps the analyzers share: band levels
  (`bandNormalization.ts`, against a file's whole track or the last 30 s of a live
  band, and the gate that keeps beats and onsets off noise), the running histogram a
  live input's levels are read from (`levelHistogram.ts`), beat picking
  (`peakPicking.ts`, centred for a file, causal for a live input), onsets
  (`onsetDetection.ts`) and the Hann window (`spectralWindow.ts`)
- `packages/app/src/utils/useAudioReactive.ts` — the 30 Hz transport + modulation loop
- `packages/app/src/utils/audioMapping.ts` — the mapping stage: envelopes, the mapped
  value and the dirty check (`resolveAudioMappingValues`)
- `packages/app/src/utils/audioTargets.ts` — the writers that lay settled values onto a
  copy of the flame (`applyAudioTargetValues`)
- `packages/app/src/utils/audioModulator.ts` — one modulation stream, the mapping stage
  then the comfort governor, owned by the live overlay and by each export
- `packages/app/src/comfort/` — the comfort governor and its presets (REQ-TA-039), and the
  limit on the light of the whole frame with what each colour pass does with it (REQ-TA-045)
- `packages/app/src/flame/frameBrightnessPass.ts` and `packages/app/src/flame/colorGrading.ts`
  — that limit on the GPU: the pass that measures the frame on a grid with the colour pass's
  own grading, the window of frames shown, the factor found on that grid, and the colour pass
  that scales the light by it (REQ-TA-045)
- `packages/app/src/flame/adaptiveFilter.ts` — the density filter of a canvas, run for new points
  or another setting of its own only (REQ-TA-049)
- `packages/app/src/utils/exportAudioModulation.ts` — the modulation an export replays
  and writes into each frame it renders
- `packages/app/src/utils/audioWiringPresets.ts` — render-only and flame-aware presets
- `packages/app/src/components/CanvasViewport/CanvasViewport.tsx` and
  `packages/app/src/lib/WheelZoomCamera2D.tsx` — the zoom the canvas draws at, a zoom row's
  included, and the authored zoom every gesture writes (REQ-TA-046)
- `packages/app/src/components/AudioWiringModal/AudioWiringModal.tsx` — the wiring editor
  (connect/replace, defaults, its own undo stack, import/export, shortcuts)
- `packages/app/src/flame/Flam3.tsx:511-563` (`deepClone`), `:1185-1192` (`isAutoFpsReady`) — where the timeline overlay is
  applied to the rendered flame and where playback advances
- `packages/app/src/components/Timeline/hooks/useSeekScrubber.ts` — scrub gesture
- `packages/app/src/lib/loadUndo.ts` — what one Undo of a load brings back besides the
  flame (REQ-TA-050)

**Tests:**

- `packages/app/src/utils/timeline.test.ts` — resolution, all six easing curves,
  `constant`/`spline` interp, loop modes, `applyTracksToFlame`, transport arithmetic
- `packages/app/src/utils/timelineUndo.test.ts` — undo/redo, coalescing, no-op guards,
  load boundaries, value write-back
- `packages/app/src/lib/loadUndo.test.ts` — the Undo and Redo of a load, and a take that
  holds them (REQ-TA-050)
- `packages/app/src/utils/timeline.variation.test.ts` — `VariationParameterMaps` and
  `resolveVariationParameter`
- `packages/app/src/hooks/useWorkspaceTimelineBinding.test.ts` — resolver/writer round
  trips for render settings, camera, transforms and variations
- `packages/app/src/utils/audioAnalysisMappings.test.ts` — per-target appliers,
  attack/release envelope, dirty-check
- `packages/core/src/audio/bandNormalization.test.ts` — band levels in decibels against
  a track's own range, and against the last 30 s of a live band with its zero lifted
  by how far noise moves it; the frames loud enough to hold a beat or an onset
- `packages/core/src/audio/levelHistogram.test.ts` — the histogram of levels weighted
  by the audio time each stood, over a window of seconds
- `packages/core/src/audio/peakPicking.test.ts` — beats against a threshold that
  follows the music, centred for a file and causal for a live input, cleared by a
  margin over the loud flux, only where a band stands over its zero, and a minimum
  gap held in seconds and rounded up to whole frames
- `packages/core/src/audio/onsetDetection.test.ts` — the log spectral flux and the
  onsets picked from it, for a file and for a live input, only where a band stands
  over its zero
- `packages/core/src/audio/spectralWindow.test.ts` — the Hann window
- `packages/app/src/utils/audioAnalysis.test.ts` — the file analyzer on synthetic
  signals: band levels, a frame at any index, the raw `rms`, beats, onsets on a click
  track, and no beat or onset in a file of room noise
- `packages/app/src/utils/audioAnalysis.demoTracks.test.ts` — the onsets of the two
  bundled demo tracks
- `packages/app/src/utils/audioAnalysis.live.test.ts` — the microphone request and
  the start of a suspended context; the live frame processor: onsets and beats on a
  click track at 30 to 144 polls a second at 44.1 and 48 kHz, the three callers that
  share one input, a clock that steps under a late timer, a knock, band levels on room
  noise, after music and after a burst, and no beat or onset in room noise
- `packages/app/src/utils/audioMappingClamp.test.ts` — schema clamping, integer
  `skipIters`, probability floor, degenerate ranges
- `packages/app/src/utils/audioWiringPresets.test.ts` — preset determinism, targets that
  exist, ranges inside the schema, every exposure and zoom row in factors, only Drift
  driving zoom, and a default wiring that scales the brightness the flame has
- `packages/app/src/utils/audioRelativeRows.test.ts` — factors on the flame's own value,
  saved rows restated, and rows moved between a target that scales and one that sets
- `packages/app/src/utils/useAudioReactive.test.ts` — modulation suspension, easing in
  from the authored flame and again after a mic restart, a preset chosen mid-track, a
  target governed home when its mapping is unwired, and a beat on a frame a late file
  tick passed
- `packages/app/src/comfort/comfortGovernor.test.ts` and `comfortPresets.test.ts` — the
  comfort caps in the units the renderer shows, the brightness and zoom windows, the
  schema's bounds, seeding, preset switches, stalls, steps of no time and non-finite
  input (REQ-TA-039)
- `packages/app/src/components/Duel/DuelStage.music.test.tsx` — the player's half of a duel
  held and zoomed as the workspace's canvas is, the rival's left alone, and its palette one
  object while the music plays (REQ-TA-045, REQ-TA-046)
- `packages/app/src/comfort/frameBrightness.test.ts`, `frameBrightnessControl.test.ts`,
  `packages/app/src/utils/renderedFlame.test.ts` and `packages/app/src/flame/colorGrading.resolve.test.ts`
  — the frame brightness limit: its window, the frame before counting and anchoring it,
  rebases, a lift that never lands over its aim, the strongest lift, what each canvas and the
  exports do with it, and the colour pass it runs in (REQ-TA-045)
- `packages/app/src/lib/WheelZoomCamera2D.viewZoom.test.tsx` and
  `packages/app/src/components/CanvasViewport/CanvasViewport.wiring.test.tsx` — the canvas
  drawn at a zoom row's zoom, a wheel step on the authored zoom, the point under the pointer,
  and a frame of music that leaves the zoom where it was (REQ-TA-046)
- `packages/app/src/utils/audioModulator.test.ts` — easing in, targets leaving and
  returning to the wiring, a return inside the window a release left, releases that end
  in every case, a row asking past the schema, one step length for envelope and
  governor (REQ-TA-039)
- `packages/app/src/utils/exportAudioModulation.test.ts` and `exportAudioWiring.test.ts` —
  an export's modulation against the live step, frames read by time, the comfort windows
  held in the video's time, and what an export frame carries (REQ-TA-039)
- `packages/app/src/components/ExportJobs/OffscreenAnimationRender.audio.test.tsx` — the
  start of a background export with music, before and after its track is analysed
  (REQ-TA-039)
- `packages/app/src/utils/audioTargets.test.ts` — the writers, by id, and the value they
  keep for one that is not finite (REQ-TA-032)
- `packages/app/src/components/AudioReactivePanel/AudioReactivePanel.test.tsx` —
  `defaultTarget` and `flameTargetKey` round trips
- `tests/timeline.ci.spec.ts` — end-to-end, in CI: the transport steps and seeks the
  playhead, the Frames field sets the length, play and pause toggle, and one settings
  change is one undo step. It does not count played frames: they advance in the
  renderer, which the software adapter can fail to mount.
- `packages/app/src/components/AudioWiringModal/AudioWiringModal.paste.test.tsx` —
  pasting wiring onto another transform (REQ-TA-040)
- `packages/app/src/components/AudioWiringModal/AudioWiringModal.import.test.tsx` —
  an import that does not fit, or that the workspace refuses, keeps the panel open
  (REQ-TA-037)
- `packages/app/src/utils/jsonQueryParam.test.ts` — the audio wiring in a share link:
  carried, dropped on its own when it does not fit, absent from older links (REQ-TA-041)
- `packages/app/src/components/ShareLinkModal/ShareLinkModal.test.tsx` — the share
  dialog's audio wiring switch, and the default wiring it leaves out (REQ-TA-041)
- `packages/app/src/commands/builtins/audio.test.ts` and
  `packages/app/src/hooks/useWorkspaceReplay.legacyWiring.test.ts` — legacy wiring stored
  with keys the moment it is set (REQ-TA-040)
- `packages/app/src/lib/audioWiringLoad.test.ts` — putting loaded wiring back never
  switches audio on (REQ-TA-041)
- `packages/app/src/utils/recentFlames.test.ts`, `packages/app/src/hooks/useWorkspaceAutosave.test.ts`,
  `packages/app/src/components/LoadFlameModal/flameLoad.test.ts`, `packages/app/src/lib/pauseSave.test.ts`,
  `packages/app/src/lib/workspaceHandoff.test.ts`, `packages/app/src/components/ExportJobs/ExportJobHost.recents.test.ts`
  and `packages/app/src/components/ExportPngDialog/quickExport.test.tsx` — the audio wiring a
  Recents entry keeps, the exports' entries included, and every way an entry opens (REQ-TA-041)
- `packages/app/src/utils/useLoadFlameFromFile.test.ts`, `packages/app/src/utils/useAppDragAndDrop.test.ts`
  and `packages/app/src/utils/flameImport.test.ts` — a flame's JSON dropped on the canvas
  opens as that flame, with its wiring (REQ-TA-041)
- `packages/app/src/utils/audioEnvelope.test.ts`,
  `packages/app/src/components/AudioWiringModal/ParamsPanel.test.tsx` and
  `packages/app/src/components/AudioReactivePanel/AudioReactivePanel.envelope.test.tsx` —
  the attack and release a row runs at, as the editor and the panel rows show them
  (REQ-TA-042)
- _Gap:_ nothing else tests `AudioWiringModal.tsx` (unit or e2e) — REQ-TA-035,
  REQ-TA-036 and REQ-TA-038 are entirely unguarded. `keyframeOnChange.ts` likewise has no test,
  so REQ-TA-020 is unguarded. See **Coverage gaps** at the end for the full list.

---

## Requirements

### Tracks and keyframes

### REQ-TA-001 — A track exists exactly as long as it holds keyframes

**When** a keyframe is written for a parameter path that has no track, the
timeline shall create a track for that path holding only that keyframe; **when**
the last keyframe is removed from a track, the timeline shall drop the track
entirely rather than keep an empty one.

_(`utils/timeline.ts:1044-1088` (`addKeyframeImpl`) creates; `:1095-1109` filters `keyframes.length > 0`.)_

### REQ-TA-002 — Re-keying a frame updates in place and keeps what the caller did not pass

**When** a keyframe is written at a frame that already holds one for that path,
the timeline shall replace that keyframe's value and shall preserve its existing
`easing` and `interp` for any of the two the caller omitted — so a value scrub
does not silently reset a keyframe to linear.

_(`utils/timeline.ts:1056-1077` — `easing: easing ?? kf.easing`, `interp: interp ?? kf.interp`.)_

### REQ-TA-003 — Keyframing at the playhead writes through to the flame

**When** a keyframe is written at a frame equal to the current frame and a value
writer is registered, the timeline shall also push that value into the flame
descriptor through the writer, so the canvas and the keyframe agree without
waiting for the next resolve.

_(`utils/timeline.ts:1090-1092` (`valueWriterFn`).)_

### REQ-TA-004 — An edit that changes nothing costs no undo entry

**If** `removeKeyframe` names a frame with no keyframe, `removeAllKeyframesForPath`
names a path with no track, `clearAllTracks` runs on an empty timeline, or
`setLoopMode` is handed the mode already in effect, **then** the timeline shall
return without pushing an undo entry and without clearing the redo stacks — a
Ctrl+Z must never be spent on a no-op, and must never destroy a live redo.

_(`utils/timeline.ts:1127-1132` (`removeKeyframe`), `:1535-1540` (`removeAllKeyframesForPath`), `:1709-1713` (`clearAllTracks`), `:1747-1749` (`stringify`); guarded by
`timelineUndo.test.ts:84-107` (`nothing`), `:300` "an idempotent loop-mode set burns no undo entry".)_

### REQ-TA-005 — Structural operations refuse non-interpolatable keyframes

**If** the keyframe named by `splitKeyframeAtFrame`, `moveKeyframe`,
`relocateKeyframe`, `applyMirroredValueFromTrack` or `setKeyframeInterp` holds
`null` or a boolean, **then** the operation shall be a no-op and shall report
failure to callers that return a status, rather than write a value the resolver
cannot blend.

_(`utils/timeline.ts:1153-1162` `setKeyframeInterp`, `:1290-1310` `splitKeyframeAtFrame`,
`:1364-1385` `applyMirroredValueFromTrack`, `:1658-1677` `moveKeyframe`,
`:1698-1699` `relocateKeyframe`; guarded by `utils/timeline.test.ts:252` "should handle boolean values correctly", `:354` "should return false if source value is boolean".)_

### REQ-TA-006 — A keyframe drag never clobbers its neighbour

**If** `relocateKeyframe` is asked to move a keyframe onto a frame that already
holds one on the same track, **then** it shall leave both keyframes untouched.
`relocateKeyframe` shall push no undo entry of its own, because the drag gesture
that owns it already opened one.

_(`utils/timeline.ts:1696-1708` (`relocateKeyframe`).)_

### REQ-TA-007 — Loading tracks is a document boundary

**When** `loadTracks` runs, the timeline shall deep-clone the incoming tracks and
keyframes, clear both undo and redo stacks, end any open coalescing run, and
clear `previewHeld` — so Ctrl+Z after opening another flame cannot restore the
previous flame's tracks onto the new one, and a stale redo cannot overwrite what
was just loaded. The Undo of the load itself brings the previous flame's tracks
back with that flame (REQ-TA-050).

_(`utils/timeline.ts:1754-1778` (`loadTracks`); guarded by `timelineUndo.test.ts:353-385` "load boundaries".)_

---

### Resolving a value at a frame

### REQ-TA-008 — The later keyframe owns the segment

The keyframe resolver shall take both the easing curve and the interpolation
mode for the segment `prev → next` from **`next`**, defaulting to `'linear'` for
each when unset — so a curve authored on a keyframe describes how the animation
arrives at it, not how it leaves it.

_(`utils/timeline.ts:631-632` (`easedT`); exercised throughout `utils/timeline.test.ts:393-410` "should use easeIn interpolation", which
authors the curve on the second keyframe.)_

### REQ-TA-009 — Outside the keyframe span the value holds

**If** the requested frame is at or before the first keyframe, **then** the
resolver shall return the first keyframe's value; **if** it is at or after the
last, it shall return the last keyframe's value; **if** two keyframes share a
frame, it shall return the earlier one's value. A track with no keyframes shall
resolve to `null`.

_(`utils/timeline.ts:600-610` (`sort`), `:624` (`frameRange`); the after-last hold is exercised indirectly by
`utils/timeline.test.ts:759` "seamless ramps from the held end value back to the start value", the empty case by `:439` "should return null for non-existent track".)_

### REQ-TA-010 — Six easing curves, applied to the normalized segment position

The resolver shall map the segment position `t = clamp((frame - prev.frame) /
(next.frame - prev.frame), 0, 1)` through the segment's curve before
interpolating, supporting exactly `linear`, `easeIn` (cubic), `easeOut`
(inverse cubic), `easeInOut`, `bounce` and `elastic`, and shall treat any
unrecognised curve as `linear`.

_(`utils/timeline.ts:627-631` (`rawT`), `core/src/math/easing.ts:7-24` (`applyEasing`); every curve guarded by
`utils/timeline.test.ts:393-410` "should use easeIn interpolation".)_

### REQ-TA-011 — Interpolation mode is orthogonal to easing

**Where** a segment's `interp` is `'constant'`, the resolver shall hold the
previous keyframe's value for the whole segment; **where** it is `'spline'`, the
resolver shall interpolate with Catmull-Rom (tension 0.5) using the two adjacent
keyframes as tangent controls, substituting the boundary value when a neighbour
is missing or is of a different shape; otherwise it shall interpolate linearly.
The eased `t` shall be fed to all three modes alike.

_(`utils/timeline.ts:534-585` (`interpolateNumberKeyframe`), `:632-661` (`linear`); guarded by `utils/timeline.test.ts:795-836` "spline (Catmull-Rom) interpolation".)_

### REQ-TA-012 — Arrays blend component-wise; strings and booleans hold

**While** both endpoints of a segment are numeric arrays of equal length, the
resolver shall interpolate them component-wise (RGB and RGBA colour tracks);
**if** the endpoints are strings, booleans, or arrays of differing length,
**then** it shall hold the previous value rather than produce a blended one, and
snap to the target only once the segment completes.

_(`utils/timeline.ts:553-585` (`interpolateArrayKeyframe`), `:645-666` (`isArray`), `:440-458` (`lerpKfValues`); array blending guarded by
`utils/timeline.test.ts:845` "interpolates array (colour) values with spline", `:444` "should handle array values".)_

### REQ-TA-013 — One implementation of the interpolation math

The monorepo shall hold exactly one implementation of `applyEasing`,
`catmullRom`, `lerp` and `clamp`, so that a fix to a curve reaches every caller.

<!-- cite-check: pinned 9dfe19c7 -->

> **Fixed deviation** (#115, `984926e4`; this note describes the code at `a5c2f26f`): `packages/core/src/math/easing.ts` is byte-identical to
> `packages/app/src/utils/easing.ts` (`diff` reports no difference). The core copy
> is re-exported by `packages/core/src/index.ts:5` and imported by nothing —
> repo-wide, the only importers of `applyEasing`/`catmullRom` are
> `packages/app/src/utils/timeline.ts:3` and `timeline.test.ts:2`, both of which
> resolve to the **app** copy. The math was copied into core rather than moved, so
> a change to the app twin silently leaves core stale and vice versa.

<!-- cite-check: live -->

---

### Loop synthesis

### REQ-TA-014 — With loop synthesis off, resolution is untouched

**Where** `config.loopMode` is `'off'` or absent, `loopOptsFromConfig` shall
return `null` and `resolveLoopValue` shall be exactly `resolveKeyframeValue`.

_(`utils/timeline.ts:418-436` (`loopOptsFromConfig`), `:460-474` (`resolveLoopValue`); guarded by `utils/timeline.test.ts:753` "equals resolveKeyframeValue when opts is null", `:680` "off leaves resolution unchanged".)_

### REQ-TA-015 — Seamless mode synthesizes a there-and-back tail

**Where** `loopMode` is `'seamless'`, the resolver shall, for frames in the
trailing window `(userEnd, endFrame]`, ramp each track from its held value at
`userEnd` back to its value at `startFrame` along an `easeInOut` curve, so that
`value(endFrame) === value(startFrame)` for every track. **If** either endpoint
resolves to `null`, or `endFrame <= userEnd`, **then** it shall fall back to
ordinary keyframe resolution. `userEnd` is the last keyframe frame across all
tracks.

_(`utils/timeline.ts:388-400` (`getUserEndFrame`), `:477-502` (`resolveSeamless`); guarded by `utils/timeline.test.ts:660` "seamless resolves endFrame back to the start value", `:759` "seamless ramps from the held end value back to the start value".)_

### REQ-TA-016 — Cycle mode wraps each track on its own phase

**Where** `loopMode` is `'cycle'`, the resolver shall treat
`[startFrame, endFrame]` as one period `P`, resolve normally inside a track's own
keyframe span, and outside it interpolate across the wrap from that track's last
keyframe to its first keyframe shifted by `+P`, easing with the **first**
keyframe's curve. **If** the track has fewer than two keyframes, `P <= 0`, or the
track's keyframes already span the full period, **then** it shall fall back to
ordinary resolution.

_(`utils/timeline.ts:505-532` (`resolveCycle`); guarded by `utils/timeline.test.ts:669` "cycle resolves start and end to the same value (seamless wrap)", `:773` "cycle interior interpolates normally", `:779` "cycle wraps the last keyframe back to the first across the period".)_

### REQ-TA-017 — Selecting a loop mode adds no keyframes and is undoable

**When** `setLoopMode` runs, it shall change only the config: `'cycle'` and
`'seamless'` shall additionally enable `loop`, and `'seamless'` shall extend
`endFrame` past the last keyframe by the forward span (so the return tail takes
as long as the forward animation) only when `endFrame` does not already exceed
`userEnd`. `'cycle'` shall never extend `endFrame`. The whole change shall record
one undo entry, because a silently rewritten `endFrame` must be reversible.

_(`utils/timeline.ts:1724-1752` (`setLoopMode`); guarded by `utils/timeline.test.ts:603` "seamless: adds no keyframes, enables loop, extends endFrame by span", `:640` "seamless is idempotent — re-selecting does not pile up frames", `:650` "cycle: enables loop and never extends endFrame" and
`timelineUndo.test.ts:287` "seamless loop mode is undoable, including its endFrame rewrite".)_

---

### Writing tracks onto a flame

### REQ-TA-018 — Only tracks that are present and correctly typed are written

**When** `applyTracksToFlame` runs, it shall write a value into the flame only
for parameter paths that have a track, and only when the resolved value matches
the target's type (number for scalars, string for `drawMode`/`colorInitMode`/
`pointInitMode`, a 3-element array for `backgroundColor`, a 4-element array for
`edgeFadeColor`) — leaving every unanimated field of the flame exactly as it was.
Camera tracks shall additionally be skipped when the flame carries no
`camera`/`camera3D` object to write into.

_(`utils/timeline.ts:1860-2010` (`applyTrackNumber`), `:2120-2135` (`applyTracksToFlame`); guarded by `utils/timeline.test.ts:956` "applies 2D camera tracks correctly", `:976` "applies 3D camera tracks correctly",
`:1005` "applies render settings tracks correctly including color arrays", `:1081` "applies transform and variation tracks correctly".)_

### REQ-TA-019 — The final transform is seeded before it is animated

**If** a flame with `finalTransform` tracks has no `finalTransform`, **then**
`applyTracksToFlame` shall seed one with the identity matrix matching the flame's
dimensionality — the 12-parameter 3D identity when `renderSettings.dimensions === 3`,
the 6-parameter 2D identity otherwise — before applying the `finalTransform.*`
tracks.

_(`utils/timeline.ts:2091-2118` (`applyFinalTransformTracks`); guarded by `utils/timeline.test.ts:1127` "seeds and applies 2D finalTransform tracks", `:1171` "seeds and applies 3D finalTransform tracks with 12-param identity".)_

---

### Auto-keyframing on edit

### REQ-TA-020 — Two recording modes, both gated on the animation UI

**Where** Auto keyframe is on, an edit shall re-record a keyframe at the current
frame only for paths that **already** have a track; **where** the track-changes
diamond is on, an edit shall record a keyframe for every path it changed, creating
the first keyframe for a previously unanimated one. **If** `animationEnabled` is
false, **then** neither mode shall record anything, so a persisted "on" state
cannot leave ghost keyframes behind after the user leaves animation mode.

_(`keyframeOnChange.ts:21-55` (`keyframeChangedParams`); `autoKeyframe` persists under
`timeline-auto-keyframe` and defaults **on** — `utils/timeline.ts:762-765` (`setAutoKeyframe`);
`keyframeOnChange` persists under `editor/keyframe-on-change` and defaults **off**.)_

### REQ-TA-021 — Editing a keyframed parameter at its own keyframe records the new value

**When** the playhead sits exactly on a keyframe for a parameter and the user
edits that parameter, the value resolver shall return the freshly edited value
from the flame descriptor, so auto-keyframing overwrites the keyframe with the
edit.

<!-- cite-check: pinned 9dfe19c7 -->

> **Fixed deviation** (#90, `abd83151`; this note describes the code at `a5c2f26f`): `packages/app/src/hooks/useWorkspaceTimelineBinding.ts:87-96`
> — `getFlameCameraSetting` consults `getTimelineCameraKeyframeValue` (`:35-45`)
> _before_ checking whether the path is a camera path at all, and `getFlameValue`
> (`:374-384`) routes **every** path that is not a render setting through it. So for
> any transform, variation-weight or variation-parameter path, if the timeline is
> driving the view and a keyframe exists at the current frame, the resolver returns
> the **old keyframe value** instead of the edited one. `addKeyframesAtCurrentFrame`
> then re-keys that stale value, and `addKeyframeImpl` (`utils/timeline.ts:1020`, `valueWriterFn`) writes it
> straight back into the flame — the edit is discarded and the slider snaps back.
> Before the `MainWorkspace` decomposition (commit `88070311`) this short-circuit was
> inlined in seven camera `case` arms only (`camera.x`, `camera.y`, `camera.zoom`,
> `camera3D.theta`, `camera3D.phi`, `camera3D.radius`, `camera3D.fov` — never
> `camera.rotation`); the extraction widened it to all paths.

<!-- cite-check: live -->

### REQ-TA-022 — The keyframe override applies to camera paths only

**While** the timeline is driving the view, the value resolver shall prefer the
keyframe value over the flame descriptor's value **only** for the seven camera
paths that the timeline overlay, rather than the base flame, owns
(`camera.x`, `camera.y`, `camera.zoom`, `camera3D.theta`, `camera3D.phi`,
`camera3D.radius`, `camera3D.fov`). Every other path shall resolve from the live
flame descriptor.

<!-- cite-check: pinned 9dfe19c7 -->

> **Fixed deviation** (#90, `abd83151`; this note describes the code at `a5c2f26f`): `packages/app/src/hooks/useWorkspaceTimelineBinding.ts:87-96`
> — the override is reached for every non-render-setting path, not just the seven
> camera ones. Same root cause as REQ-TA-021; fixing it means testing
> `CAMERA_GETTERS[path]` before consulting the keyframe, not after.

<!-- cite-check: live -->

### REQ-TA-023 — One gesture is one undo step

**While** the same set of parameter paths is being re-recorded at the same frame,
successive `addKeyframesAtCurrentFrame` calls shall coalesce into the undo entry
the first of them pushed — so a slider scrub that fires per pointer-move costs
one Ctrl+Z, not hundreds. The run shall end **when** any of the following happens:
the playhead moves, the owning input calls `breakUndoCoalescing` at gesture end,
a different path set or frame is recorded, an undo or redo runs, or the caller
passes `coalesce: false` (dice rolls, diamond clicks, debounced flushes), each of
which shall be its own step.

_(`utils/timeline.ts:710-716` (`setCurrentFrame`), `:884-886` (`breakUndoCoalescing`), `:1617-1640` (`addKeyframeValuesAtFrame`), `:1645-1656` (`toggleKeyframeAtCurrentFrame`); guarded by
`timelineUndo.test.ts:109-208` "addKeyframesAtCurrentFrame (grouped writes)".)_

---

### Transport: scrubbing versus playing

### REQ-TA-024 — One definition of "the timeline owns the view"

The timeline shall expose `isDrivingView()` as
`animationEnabled() && (isPlaying() || isScrubbing() || previewHeld())`, and every
consumer that overlays animated values onto the rendered flame shall gate on that
accessor rather than on `isPlaying()` alone — otherwise a frame reached by
clicking or stepping renders its camera but not its transforms.

_(`utils/timeline.ts:773-774` (`isDrivingView`); consumed at `Flam3.tsx:550-553` (`isActive`).)_

### REQ-TA-025 — A seeked frame outlives the gesture that reached it

**When** the playhead is moved by any means — `goToFrame`, `advanceFrame`,
`goBackFrame` or `play` — the timeline shall latch `previewHeld`, so the canvas
keeps showing that frame's animated state after the pointer is released instead of
snapping back to the base flame. **While** a scrub drag is in progress
`isScrubbing` shall be true, and it shall be cleared on pointerup, pointercancel
or unmount. `previewHeld` shall be cleared only by `loadTracks`, `clearAllTracks`,
the Home hand-off reset, and a camera edit the held frame would hide: any
`camera3D` write, a whole `camera` write, and a 2D pan or zoom whose own track
(`camera.x`, `camera.y` or `camera.zoom`) has keyframes. A 2D pan or zoom on an
untracked camera keeps the frame held, its `camera.rotation` included.

_(`commands/builtins/renderSettings.ts:141-154` (`tracksDriveAny`), `:188-194` (`camera3D`), `:216-222` (`camera`), `:268-273` (`setPreviewHeld`);
`utils/timeline.ts:1436-1504` (`advanceFrame`), `:1709-1710` (`clearAllTracks`), `:1754-1755` (`loadTracks`);
`useSeekScrubber.ts:11-17` (`finishSeek`), `:33-36` (`finishSeek`), `:68-70` (`onCleanup`); `MainWorkspace.tsx:2104-2110` (`pause`).)_

### REQ-TA-026 — Playback advances at the configured rate, or on quality with Auto FPS

**While** playback is running and Auto FPS is off, the renderer shall advance
`config.timeScale` frames every `1000 / config.fps` ms. **Where** Auto FPS is on,
that interval shall not run at all; the render loop shall advance one frame each
time the current frame reaches target quality, and the timeline shall report the
achieved rate as an exponential moving average (`0.8` prior, `0.2` new sample),
reported as `undefined` whenever playback stops.

_(`Flam3.tsx:551-575` (`createEffect`) and `:1185-1192` (`isAutoFpsReady`); `utils/timeline.ts:1436-1457` (`advanceFrame`), `:757-761` (`resetFpsMeter`).)_

### REQ-TA-027 — Playback without loop stops at the end

**When** `advanceFrame` passes `config.endFrame`, the timeline shall return the
playhead to `config.startFrame`, and **if** `config.loop` is false, **then** it
shall additionally stop playback and reset the FPS meter. `play` shall rewind to
`startFrame` first **if** looping is off and the playhead is already at or past
the end.

_(`utils/timeline.ts:1461-1469` (`setIsPlaying`), `:1495-1501` (`play`); guarded by `utils/timeline.test.ts:469-490` "should wrap to start frame when at end".)_

---

### Audio-reactive modulation

### REQ-TA-028 — Every audio feature reaches the mapper as 0-1

The analyzer shall expose thirteen features and normalize each into `[0, 1]`
before mapping: eight FFT bands (`subBass`…`fullSpectrum`) as their level in
decibels placed on `[0, 1]` against the range that band covers over the whole
track (its 10th percentile reads 0 and its 98th reads 1, with the zero no more
than 45 dB below the top and a span of at least 6 dB), `rms` as the raw frame
level capped at 1 (never normalised like the bands, so wirings made before band
levels keep their ranges), `centroid` divided by 20 kHz and
capped, `flatness` as computed, `onset` as a strength on the frame an onset
peaks and `0` between onsets (a peak of the log spectral flux, measured against
the track's loud onset flux, its 99th percentile, that clears the mean + 1.5σ of
the second around it by 0.05 of that loud flux, at least 50 ms after the last,
its strength that measure capped at 1), and
`beat` as `1` on a detected beat and `0` otherwise, a beat being a rise of the
band flux above the mean + 1.5σ of the 4 s around it by at least 5% of the loud
band flux there, its 99th percentile, at least 0.1 s after the last one. Both
gaps shall be counted in whole frames at the analyzer's real frame rate, rounded
up, so no two events land closer than the gap (0.1 s is 3 frames at 24 fps, and
50 ms 2 frames at 25 fps). A beat or an onset shall land only on a frame where
some band stands at least 9 dB over its zero: that band's 10th percentile over
the track, lifted by how far noise alone moves a band of its bins (16 dB /
n^0.45 for n bins), so a file of room noise holds none. The file analyzer shall
read a frame at any index: NaN as the first frame, a fraction as the frame it is
in, and past either end the frame at that end. An unrecognised feature name
shall yield `0`. The microphone has no whole track to measure against; REQ-TA-043
says how it reaches the same `[0, 1]`.

_(`audioMapping.ts:148-170` (`getAudioFeatureNormalized`), `audioAnalysis.ts:108-162` (`getFftBands`); beats at `:206-224` (`computeBeats`), picked by
`peakPicking.ts:116-138` (`detectBeatFrames`) against `:70-105` (`centredQuantiles`) at the rate `audioAnalysis.ts:257` (`fps`) gives; onsets from the flux at `:283`
(`logSpectralFlux`), picked by `onsetDetection.ts:69-97` (`detectOnsets`); both gaps by `peakPicking.ts:30-32`
(`gapInFrames`). Every frame's spectrum is the Hann-windowed `fftSize` samples centred on it, `audioAnalysis.ts:88-106`
(`frameSpectrum`), and any index reads a frame at `:310-318` (`getFrameData`).)_

_(The frames a beat or an onset may land on: `audioAnalysis.ts:294-299` (`trackAudibleFrames`), by
`bandNormalization.ts:134-150` (`trackAudibleFrames`) against `:119` (`EVENT_MIN_RISE_DB`) and
`:108-110` (`noiseWobbleDb`). Guarded by `bandNormalization.test.ts:105` "holds a frame audible when
some band stands 9 dB or more over its zero", `:113` "holds a frame audible when a band stands 9 dB
over its quiet level lifted by its noise wobble", `:57` "lifts the quiet level by what it is given,
as the file gate does by noise" and `audioAnalysis.test.ts:99` "finds no beat and no onset in a file
of room noise at %i dB, at 24, 30 and 60 fps".)_

_(Band levels at `bandNormalization.ts:57-66` (`trackBandRange`), put on every frame of
a file at `audioAnalysis.ts:303` (`normalizeTrackBands`); the raw `rms` at `:280`
(`computeRms`). Guarded by `bandNormalization.test.ts:39` "reads the 10th percentile
as 0 and the 98th as 1", `:48` "keeps the zero within 45 dB of the top, so a silent
intro does not squash the music", `audioAnalysis.test.ts:18` "reads a band from 0 to 1
over the range it covers in its track", `:26` "reads a frame at any index: NaN as the
first, a fraction as the frame it is in" and `:41` "keeps rms as the raw level of the
frame".)_

_(Beats guarded by `peakPicking.test.ts:37` "keeps the beats of a quiet passage that
follows a loud one", `:47` "holds the minimum gap at 0.1 s whatever the frame rate",
`:59` "rounds the minimum gap up to whole frames at 24 and 25 fps",
`:74` "marks the frame where the flux peaks, not the first frame that rises",
`:85` "needs a beat to clear its threshold by 5% of the loud flux around it",
`:94` "finds no beat on a frame where no band stands over its zero",
`audioAnalysis.test.ts:48` "keeps the beats of a quiet passage that follows a loud
one" and `:65` "holds the minimum gap between beats at 0.1 s at 60 fps".)_

_(Onsets guarded by `onsetDetection.test.ts:29` "marks the peaks that clear the local
threshold, strong against the loud onsets", `:49` "rounds the 50 ms gap up to whole
frames at 24 and 25 fps", `:64` "finds no onset in silence", `:68` "finds no onset on a
frame where no band stands over its zero", `:76` "finds no onset in a steady hiss",
`audioAnalysis.test.ts:78` "finds an onset at every click of a 120 BPM click track at %i
fps, %s s off the frame grid, and none in silence" and `audioAnalysis.demoTracks.test.ts:45`
"%s has %i onsets at 30 fps".)_

### REQ-TA-043 — The microphone is heard as music, timed in seconds

**Where** the source is the microphone, the analyzer shall ask for it with echo
cancellation, noise suppression and automatic gain control off, and shall start
an audio context the browser hands over suspended; **if** the context will not
start, **then** the analyzer shall give the microphone back and fail the start,
so the panel shows why. It shall take each spectrum through a Hann window. A band
shall read as its level in decibels placed on `[0, 1]` by the rule of a file's
band (REQ-TA-028) over the last 30 s of audio, with its zero lifted by how far
noise alone moves a band of its bins (16 dB / n^0.45 for n bins: 16 dB for one
bin, 5.95 dB for nine, 2.38 dB for 69), so steady room noise and silence read about
0 from the first second and again within seconds of music stopping. Until the
band has heard 5 s, its zero shall move down from the median to the 10th
percentile. The levels shall be kept in a histogram of 0.5 dB bins, each weighted
by the audio time it stood, at most 0.1 s, so the range does not depend on how
often the input is polled, and a 50 ms burst is too little of 30 s to move the
top. `rms` shall stay the raw level, as it does for a file.
An onset shall be a rise of the log spectral flux past the mean + 1.5σ of the
last second, by at least 5% of the loud flux of the last 10 s, its 99th
percentile and never below 1e-4, no sooner than 50 ms after the last one, its
strength the flux against that loud flux capped at 1; a beat, a rise of the band
flux past the mean + 1.5σ of the last 2 s, by at least 5% of the loud band flux
of those 2 s, its 99th percentile, no sooner than 0.1 s after the last one. A
beat or an onset shall land only while some band stands at least 9 dB over its
zero, so room noise fires none. Every window, gap and hold shall be measured in
seconds on the audio clock, so what is found does not depend on how often the
input is polled. A caller polling within 5 ms of audio time of the last analysis
shall get that analysis again, and a beat or an onset, once found, shall stay up
for 100 ms of audio time: one 33 ms poll of the modulation loop, plus a 21 ms
step of the clock the main thread reads, plus a timer that runs late. So the
modulation loop sees every one while the wiring editor's meters and node graph
poll the same input.

_(`audioAnalysis.ts:335-341` (`MIC_CONSTRAINTS`), `:347` (`LIVE_HOP_SECONDS`), `:356`
(`LIVE_EVENT_HOLD_SECONDS`), `:374-445` (`createLiveFrameProcessor`), the gate at `:422`
(`isAudible`), `:450-501` (`createLiveAnalyzer`); `bandNormalization.ts:181-211`
(`createLiveBandNormalizer`), `:156` (`LIVE_BAND_WINDOW_SECONDS`), `:162`
(`LIVE_BAND_SETTLE_SECONDS`), `:123-125` (`isAudible`); `levelHistogram.ts:34-93`
(`createLevelHistogram`); `peakPicking.ts:156-192` (`createCausalPicker`), `:200-217`
(`createLiveBeatDetector`); `onsetDetection.ts:106-128` (`createLiveOnsetDetector`), `:36`
(`LIVE_ONSET_LOUD_SECONDS`).)_

_(Guarded by `audioAnalysis.live.test.ts:125` "is asked for as music, with the browser
call processing off", `:104` "starts a suspended audio context, and leaves a running one
be", `:114` "fails the start when the context will not run, and gives the microphone
back", `:151` "finds an onset and a beat at every click polled %i times a second at %i Hz,
and none in silence", `:180` "shows the modulation loop every event while the node graph
and the meters poll the same input %s s after it", `:207` "shows the modulation loop every
event on a clock that steps, even when its timer is late", `:264` "does not let one knock
19 dB over the clicks quieten the onsets 2 s after it", `:299` "gives a caller that polls
within 5 ms of the last analysis the same frame", `:307` "holds a beat for 100 ms of audio,
however often it is polled", `:323` "reads a band from its quiet level, 0, to its loud one,
1", `:375` "read room noise at %i dB as about 0 in every band, from the first second and
still at 120 s", `:395` "read about 0 in every band within 5 s of the music stopping, and
long after", `:415` "keep every band within 0.1 of their reading 2 s after a burst 30 dB
over the clicks", `:460` "find no onset and no beat in room noise at %i dB, polled by one
caller or three".)_

_(And by `bandNormalization.test.ts:140` "is how far a band of n bins wobbles on noise, from
14.6 dB for one bin down", `:168` "reads a band at its quiet level as 0 and at its loud level
as 1", `:196` "reads 0 for a band that moves no more than its bins wobble on noise", `:204`
"holds its zero at the median until it has heard 5 s", `:218` "forgets a loud passage 30 s
after it", `levelHistogram.test.ts:16` "weighs each level by the audio time since the one
before", `:28` "counts a level for no more than 0.1 s, however long since the last", `:35`
"forgets a level once it is older than the window", `peakPicking.test.ts:136` "finds the
same beats whether it is asked 30 or 60 times a second", `:152` "needs a beat to clear its
threshold by 5% of the loud flux of the last 2 s", `:161` "finds no beat while no band
stands over its zero", `onsetDetection.test.ts:100` "measures an onset against the loud
flux of the last 10 s, its 99th percentile", `:111` "does not let one knock ten times louder
quieten the onsets 2 s after it", `:126` "forgets a loud passage within 10 s of its end" and
`:153` "finds no onset while no band stands over its zero".)_

### REQ-TA-029 — Attack and release are a one-pole envelope on the normalized feature

**Where** a mapping declares `attackMs` or `releaseMs`, the mapper shall smooth
the normalized feature with `next = prev + (dt / (tc + dt)) * (value - prev)`,
using `attackMs` as `tc` while the value is rising and `releaseMs` while it is
falling, falling back to whichever of the two is set when the other is absent.
**If** both are absent or zero, **then** the feature shall pass through
unsmoothed. `prev` shall come from the per-target smoothing state, seeded with the
current value on the first frame so a mapping does not ramp up from zero.

_(`audioMapping.ts:232-252` (`computeSmoothedEnvelope`), called from `:358-364` (`smoothed`), which takes its
times from `audioEnvelope.ts:19-27` (`effectiveEnvelope`); guarded by
`audioAnalysisMappings.test.ts:303` "applies attack and release envelope smoothing across consecutive frames".)_

### REQ-TA-030 — The mapped value is `lo + smoothed × sensitivity × (hi − lo)`

The mapper shall convert a smoothed feature into a target value as
`range[0] + smoothed * sensitivity * (range[1] - range[0])`. Sensitivity scales
the span rather than clipping it, so a sensitivity above 1 can carry the value
past `range[1]`; keeping the result inside the schema is the comfort governor's
job for what it steps (REQ-TA-039) and the writers' for what they write
(REQ-TA-032), not this formula's.

_(`audioMapping.ts:178-184` (`mappingToVal`), `:371` (`mappingToVal`); guarded by `audioAnalysisMappings.test.ts:100` "scales the output by the mapping sensitivity".)_

### REQ-TA-031 — Sub-threshold movement does not re-render

**If** a target's smoothed value would move its output by less than 0.2% of the
mapping's output range (never less than `1e-6`) from the value last applied to
that target, **then** the mapper shall skip writing it, shall keep the previously
applied value as the comparison baseline, and shall still record the new smoothed
value so the envelope keeps advancing. A target whose limited output (REQ-TA-039)
is still travelling shall count as moved once it has gone that same distance from
the value last published. **If** no target changed on a frame, the mapper shall
report the frame unchanged, and the live loop shall publish nothing for it while an
overlay is up, so the render loop sees no new work.

_(`audioMapping.ts:202-205` (`dirtyThreshold`), `:268-290` (`settleTargetValue`), `:293-302` (`outputMoved`), `:330-389` (`resolveAudioMappingValues`),
`useAudioReactive.ts:98-102` (`publishModulation`); guarded by
`audioAnalysisMappings.test.ts:338` "reports no change when a frame moves nothing past the dirty threshold",
`audioMapping.test.ts:74` "holds a move below 0.2% of the output range" and `:88` "keeps a frame changed while the limited output is still moving".)_

### REQ-TA-032 — Audio modulation cannot leave the flame schema-invalid

**When** the mapper writes a render setting, it shall hold the value to that
setting's schema domain with the projection the timeline and the commands use
(`projectFlameValue`): floor an integer setting such as `skipIters` the way the
renderer reads it, wrap the cyclic `palettePhase`, clamp every other bound, and
substitute `0` for a non-finite value. **When** it writes a transform probability, it shall clamp to
a floor of `0.001`, never zero or negative. **When** it writes a variation
weight, a transform's affine coefficient, a transform's colour coordinate or a
final-transform coefficient, it shall write only a finite value and otherwise keep
the one the flame has. **If** the target names a transform
or a variation the flame does not have (REQ-TA-040 says how a target names
them), **then** the write shall be skipped rather than create the missing object.
**If** the flame has no final transform, **then** the write shall start from the
identity it renders with, in the key layout of its dimensions, and ease in from there.

Rationale, not decoration: the live overlay writes only a copy of the authored
flame, but an image export embeds the modulated flame in the file it writes, and one
out-of-range `palettePhase` makes that flame permanently un-breedable,
un-exportable and un-openable in the ancestry tree.

_(`audioTargets.ts:27-41` (`heldRenderSetting`), `:193-233` (`applyTransformPropertyTarget`), `:177-191` (`applyTransformAffineTarget`), `:235-245` (`applyVariationWeightTarget`), `:247-257` (`applyFinalAffineTarget`); guarded by
`audioMappingClamp.test.ts:80` "keeps a wildly out-of-range palettePhase valid" and `audioAnalysisMappings.test.ts:194` "enforces safe probability lower bound for transform probability target", `:262` "gracefully handles out-of-bounds transform indices", `audioTargets.test.ts:172` "keeps the authored weight when the settled value is not a number", `:242` "%s keeps its authored value for %d",
`:292` "moves the identity a %dD flame renders with, and only its own term" and
`:303` "eases in from the identity a %dD flame renders with".)_

### REQ-TA-033 — Auditioning a track is not the same as driving the flame

**While** a decoded file is loaded, the audio transport — context, buffer source,
seek and the playback-position readout — shall run regardless of whether audio
reactivity is enabled and regardless of whether the analysis pass has finished;
only the modulation step shall wait on both. **Where** the source is the
microphone, both transport and modulation shall be gated on reactivity being
enabled, so an idle mic capture is never held open.

_(`useAudioReactive.ts:192-325` (`source`) for file mode — note the analyzer is consulted only
at `:271` (`analyzer`); `:333-364` (`source`) for mic mode.)_

### REQ-TA-034 — Replay suspension freezes modulation and its clock

**While** `modulationSuspended` is true — a recorder replay owns the document —
the audio loop shall write nothing to the flame and shall forget where its clock
stood, rather than charge the envelope for the whole suspended interval: the
microphone loop clears its `lastTickTime`, so the first tick after resuming uses a
fresh `dt`, and the file loop forgets the analyzer frame it stepped last, so the
first tick after resuming steps the frame under the playhead alone. The transport
clock shall keep advancing. **While** a file track is paused, the overlay shall hold
the last step; a suspension, or audio switched off, shall take it down all the same.

_(`useAudioReactive.ts:266-275` (`modulationSuspended`), `:337-341` (`modulationSuspended`), `:279` (`paused`); guarded, for the
microphone, by `useAudioReactive.test.ts:54` "freezes both the overlay and smoothing time while replay owns the document" and, for a
paused track, by `:238` "shows the authored flame when $when on a paused track".)_

### REQ-TA-051 — Closing the audio panel gives the flame its own look back

**When** the audio panel closes and music does not play on without it ("keep
playing when closed", Show mode, Arcade Beats), playback shall pause and the
overlay shall come down, so the flame shows what is authored. **While** the
panel is open, a paused track shall hold the last step (REQ-TA-034).

_(`useAudioReactive.ts:434` (`createHiddenAudioPolicy`), wired at
`MainWorkspace.tsx:954` (`audioModulationSuspended`); guarded by
`audioPanelCloseOverlay.test.ts`.)_

---

### The wiring editor

### REQ-TA-035 — One wire per target

**When** the user connects an audio source to a target that already has a wire,
the wiring editor shall remove the existing mapping, add the new one, and surface
a non-blocking replacement toast naming the displaced source for 2.5 s. **If** the
target is already wired to that same source, **then** the editor shall select the
existing wire and change nothing.

_(`AudioWiringModal.tsx:247-271` (`doConnect`).)_

### REQ-TA-036 — A new wire is audible by default

**When** a wire is created by drag or click, the editor shall give the entry
`sensitivity: 0.3`, `attackMs: 40`, `releaseMs: 150`, and a range of `[0, 1]`.
**Where** the target is exposure or camera zoom, the range shall be `[1, 2]` in
factors (REQ-TA-044), so silence shows the flame as authored and the music adds.

_(`wiringRows.ts:12-22` (`newWire`), `:6-10` (`NEW_ENTRY_DEFAULTS`), `audioRelativeRows.ts:110-115` (`newRange`); guarded by
`wiringRows.test.ts:12` "starts %o at the flame as authored", `:24` "sets every other target between 0 and 1".)_

### REQ-TA-037 — Imported wiring is checked against the wiring schema before it is applied

**If** pasted or loaded wiring text is not JSON, or does not fit the schema the
flame and the commands use for wiring rows (`AudioMappingEntries`: at most 512
rows, each with a known feature, a well-formed target and a finite sensitivity
and range), **then** the editor shall keep the import panel open with the
complaints in words, each naming its row and field (the first three, and a
count of the rest), and leave the current mappings untouched. **If** the
workspace refuses wiring the editor passed on, **then** the panel shall stay
open and say that nothing changed. A valid import shall replace the mappings,
record an undo entry and close the panel. `audio.setMapping` shall refuse a
mapping the schema rejects before it is recorded, and tell its caller; a
refused mapping shall change nothing, so it shall not take the workspace back
from a timed replay either.

_(`wiringImport.ts:13-32` (`parseWiringImport`), `packages/core/src/schema/audioWiring.ts:128-136` (`validateAudioMappingEntriesWithErrors`),
`AudioWiringModal.tsx:616-640` (`applyImport`), `commands/builtins/audio.ts:115-120` (`rejectArgs`), `commands/registry.ts:537-541` (`refusal`), `:597-602` (`rejectArgs`); guarded by
`AudioWiringModal.import.test.tsx:55` "keeps the panel open and says why when a row does not fit",
`:67` "keeps the panel open when the workspace refuses the wiring" and
`commands/builtins/audio.test.ts:224` "is refused before it is recorded, and the caller hears so" and
`commands/registry.test.ts:487` "leave a replay preview alone, while an accepted one hands it back". The editor keeps its own
50-entry undo stack at `AudioWiringModal.tsx:109` (`MAX_UNDO`), `:285-293` (`saveForUndo`), cleared of redo on every mutating operation.)_

### REQ-TA-038 — Editor shortcuts never steal keys from a text field

**If** a keydown originates from an `INPUT`, `TEXTAREA` or `SELECT`, **then** the
editor shall not handle undo/redo or delete for it. Escape shall unwind exactly
one layer per press, in the order import panel → pending paste → active drag →
pending connection → selected wire → close the modal. **While** a dialog is open
over the editor, Escape shall be the dialog's and change nothing in the editor.

_(`AudioWiringModal.tsx:453-511` (`isEditableTarget`); the dialog's turn is
`lib/openDialog.ts:6` (`dialogIsOpen`), guarded by `openDialog.test.tsx`.)_

### REQ-TA-039 — Audio-driven motion is held to a comfort preset

**When** a mapping drives a target, the value shown shall pass the comfort
governor of the active preset, `subtle`, `standard` or `intense`, in the units the
renderer shows it in:

- zoom shall move no faster than 0.15 / 0.35 / 0.7 e-folds per second and span no
  more than 0 / 0.02 / 0.05 e-folds inside any 5 s, so on `subtle` audio holds zoom
  still;
- `palettePhase` shall turn no faster than 15 / 45 / 120 degrees per second the
  shorter way round;
- a brightness setting shall move no faster than 0.3 / 0.6 / 1.5 per second and
  span no more than 0.10 / 0.18 / 0.35 inside any 500 ms: exposure in its own units
  (it is already an ln gain, and may be negative), vibrancy and highlight, light and
  depth colour power linearly, contrast and gamma in ln units down to their schema
  minimum;
- affine coefficients, transform properties and variation weights shall move no
  faster than their preset's caps.

**Where** a row scales the flame (REQ-TA-044), the caps and windows shall hold its
distance from the value the flame has, not the sum of the two.

A window holds every pair of outputs up to its length apart, the pair exactly one
window apart included. The caps limit parameters, each by itself; REQ-TA-045
limits the light of the rendered frame. The governor shall take a mapped value, and the authored value
it starts from, as near as the renderer can show it: inside the schema's range for
a render setting (zoom's is the camera's) and no lower than `0.001` for a
transform probability, so a row that asks past a bound turns back the frame its
music does.

A target's first governed frame shall start from the value the authored flame
shows. **When** a target's mapping leaves the wiring — a row removed, a preset
without it, its target switched, the last row cleared — the target shall keep
being governed back to its authored value, or the nearest value it can show, and
leave the overlay once within its mapping's dirty threshold of it (REQ-TA-031);
one that returns before then shall turn round from the value on screen. Home, it
shall stay governed, off the overlay, for one window of its own, 500 ms for a
brightness setting and 5 s for zoom. Through that window the governor shall
record the value the authored flame shows, which a timeline or an edit may still
move, as shown and without caps, and one that returns inside the window shall
turn round from that value and be held to everything the window showed, its
release included. The overlay shall stay up, with nothing on it if nothing else
is, until no target is on its way home or resting there, and only then come
down. One the flame no longer carries shall leave at once. Only the overlay
coming down — audio off, a mic restart, a replay taking the document — or a
release the preset holds still, zoom on `subtle`, may cut to the authored value in
one frame, and the governor shall start over for what it cut. The `subtle` cut is
as large as the zoom the row built up before the switch, up to the row's whole
span. A preset change shall apply from the current values
without a jump: each window keeps the outputs already in it and holds them to
the new range. A step of no time, or of a value that is not finite, shall move
nothing, and on a target's first step such a value shall show the authored one.
A stalled tick shall count as 0.1 s at most, so the frame after a stall moves one
capped 0.1 s step.

_(`comfortGovernor.ts:393-461` (`createComfortGovernor`), `:279-318` (`advance`), `:263-276` (`record`), `:107-142` (`renderRule`), `:52-78` (`schemaSlew`), `comfortPresets.ts:104-108` (`COMFORT_CAPS`),
`audioModulator.ts:90-248` (`createAudioModulator`), `:101-158` (`release`), `:239-241` (`idle`), `useAudioReactive.ts:133-139` (`settleModulation`); guarded by `comfortGovernor.test.ts:57` "holds a slow square wave inside the window range on %s at %i fps",
`:81` "holds a 12 Hz square wave on exposure inside the window range", `:231` "holds %s %s to the window range across its domain",
`:302` "holds %s at its schema bound %d and turns back the next frame",
`:346` "holds %s zoom under %s at %i fps to its range inside any 5 s", `:393` "holds zoom at its authored value in Subtle",
`:422` "never turns palettePhase faster than the hue cap", `:498` "moves at most one capped step after a stall",
`:521` "starts the next step from a tracked value, which the window holds like an output",
`:585` "shows the authored value for a first value of %d, then eases in from it", `:619` "keeps the window through a switch to a wider preset",
`audioModulator.test.ts:132` "turns Pulse's bass row at sensitivity 2 back as soon as the bass drops, on %s",
`:197` "governs a departing target back to its authored value", `:222` "eases a target back in when its mapping returns",
`:241` "keeps the window of a target home from its release when it returns, on %s %i frames after",
`:276` "keeps the 5 s zoom window of a target home from its release, on %s %i frames after",
`:310` "ends a zoom release on Subtle, which holds zoom still, by cutting to the authored zoom",
`:341` "ends a probability release when the authored weight is under the writer's floor",
`:367` "ends the release of a value authored past the schema at the bound",
`:404` "returns on %s from the screen when the authored value moves %i a second through the rest, %i frames after arrival",
`:480` "switches Bloom to Drift and back inside 300 ms without a flash",
`useAudioReactive.test.ts:260` "eases the overlay in from it, and again after the mic restarts",
`:361` "governs its target home before the overlay comes down" and
`:563` "holds the %s window when the row returns %i frames after its target is home".)_

**While** a file drives the flame, the live loop shall step every analyzer frame the
playback clock passed since its last tick, each one analyzer frame long, reading the
analyzer at its real rate: a frame is a whole number of samples, so 44.1 kHz asked
for 24 frames a second runs at 24.0065. After a stall it shall step only the last
0.1 s of frames, and after a seek back only the frame under the playhead. An export
shall step every analyzer frame up to the one at output frame n's time, n / fps,
and the frames one output frame steps shall share its 1 / fps, so governed time is
the video's own: every comfort window holds in the time the video plays in, a
preview and an export of the same track agree, and no beat between two frames is
lost. **While** an export draws on the main canvas, the live overlay shall stay off
it: those frames carry the audio of their own time (REQ-RR-053). **While** a
background export analyses its track, the workspace shall stay on screen and no
frame shall be captured; **when** the analysis is done, the export shall start its
first frame again on an empty buffer, with the music of that frame. **If** the
analysis fails, **then** the job shall end with its error.

_(`useAudioReactive.ts:261-294` (`analyzerFrameRate`), `exportAudioModulation.ts:45-120` (`createExportAudioModulation`),
`audioModulator.ts:47-59` (`analyzerFrameRate`), `components/ExportJobs/OffscreenAnimationRender.tsx:269` (`analyseTrack`); guarded by `useAudioReactive.test.ts:462` "still delivers a beat that sits on the frame the tick skipped",
`exportAudioModulation.test.ts:142-142` "steps every analyzer frame up to the one at each output frame's time, at %i fps from %i Hz",
`:187` "holds the %s windows in video time at %i fps from %i Hz",
`:235` "hears a real analyzer's music at the output frame of its time" and
`exportAudioWiring.test.ts:45` "carries the eased, governed values, not the mapped ones",
`audioModulationOverlay.test.ts:242` "stays off the frames a main-canvas export draws",
`OffscreenAnimationRender.audio.test.tsx:205` "leaves the workspace on the page while the track is analysed",
`:211` "draws the first frame again once it knows the music",
`:228` "starts that frame on an empty buffer where motion blur holds one" and
`:237` "puts a failed analysis on the job".)_

The preset shall be chosen in the Audio Reactive panel's Comfort control and
remembered across sessions. With no choice made it shall be `subtle` when the
system asks for reduced motion and `standard` otherwise. A preset chosen while
audio drives the flame shall apply from the next frame.

_(`comfortPreference.ts:22-27` (`initialComfortPreset`), `:44-47` (`setComfortPreset`); guarded by
`comfortPreference.test.ts:40` "is subtle when the system asks for reduced motion", `:46` "remembers a choice, which wins over the system" and
`useAudioReactive.test.ts:314` "follows a preset chosen while the overlay runs".)_

### REQ-TA-045 — The light of the picture is held to the comfort preset

**While** an audio overlay drives the canvas, the mean relative luminance of what the
canvas shows (WCAG weights on linear light, the background and edge fade included) shall
move no more than 0.03 / 0.045 / 0.09 (`subtle` / `standard` / `intense`) between any two
frames on screen inside any 500 ms, whatever the music moves: several settings on one beat,
or a shape that changes how much of a bright flame is lit. The colour pass shall grade each
new frame as it always has, then scale the light of every texel's finished colour by one
factor (decoded from sRGB, scaled, clipped at white, encoded again): the factor nearest 1
that keeps the frame inside the range of the frames shown in the last 500 ms. A frame over
that range shall be dimmed onto it exactly, on any background. A frame under it shall take
the least lift that reaches it, found on the light of a fixed grid of 256 by 144 of its own
texels, and shall not land over it. A frame no lift up to 4 brings inside shall take that
lift: there alone may the light fall further than the range. The window shall hold each
frame at the light it shows at its factor, measured on the same grid, and while the limit
runs the colour pass shall dither what it shows, so a canvas of 8 bits keeps that light. The
frame before shall always count, however long it stayed on screen, and shall anchor the
range when the window's frames already lie further apart: after a fall no lift could hold,
the light shall rise again by the range and no further, and after a switch to a narrower
preset the frame may stay where it is. The measured luminance shall be held 0.0015 inside
the range, for the grid's error against the whole frame. All of it shall run on the GPU in
the frame it limits, with nothing read back to limit it.

**When** an edit, an undo, a loaded flame, a hovered preview or a timeline step changes the
flame under the overlay, that frame shall show at the factor the frame before had, and
every frame in the window shall move by the light it adds: the change shows at once, and
the music stays held from there. **While** the track is paused, every frame shall do so, so
the factor holds and does not drift. **While** the music plays on a picture that has
stopped changing, the canvas shall show it again, some 15 times a second whatever the
screen's rate, until the factor it reads back from a frame is 1, so a still picture is not
left dimmed or lifted. The factor shall be read back only from a frame that stood for 58
ms: **while** the music moves the picture 30 times a second, nothing is. **When** the
overlay comes down, the next frame shall show as graded and the next overlay shall start
over; **while** none is up, the measure shall not run, and the canvas shall show, byte for
byte, what the colour pass drew before this limit existed. A timeline that moves the flame
on every frame rebases every frame, so while one plays, the limit holds the music only on
the frames between its steps. Each canvas that draws the flame shall be held by the frames
it showed itself: the player's half of a duel is held as the workspace's canvas is, and
apart from it.

**While** an export renders with music, on the main canvas or in the background, the limit
shall step once per output frame, 1 / fps long, at that frame's final image: progress
presents, motion blur sub-frames and a frame drawn twice shall show at the factor they have,
and an output frame whose flame the timeline changed shall rebase, so a video whose
keyframes move the flame on every frame is not held. A still export or a share picture taken
while the music plays shall keep the factor on screen, and the present pump shall repeat the
last factor.

_(`comfort/frameBrightness.ts:230` (`limitFrame`), `:279` (`nearerScale`), `:129` (`scaleLight`),
`:145` (`dither`), `:24` (`FRAME_GRID`), `:44` (`LIGHT_LIFT_END`),
`:32` (`FRAME_ESTIMATE_MARGIN`), `:59` (`WINDOW_SLACK_SECONDS`),
`frameBrightnessControl.ts:66` (`createLiveFrameBrightness`),
`:118` (`createExportFrameBrightness`),
`flame/frameBrightnessPass.ts:209` (`createFrameBrightnessPass`), `:59` (`createFrameMeasure`),
`:101` (`limitEntry`), `:165` (`solveEntry`), `:32` (`STANDS_MS`),
`:271` (`holding`),
`flame/colorGrading.ts:170` (`gradeTexel`), `:457` (`fragment`),
`utils/renderedFlame.ts:78` (`lastValues`), `:90` (`frameBrightness`),
`utils/exportAudioModulation.ts:62` (`frameBrightness`),
`flame/Flam3.tsx:1015` (`frameBrightnessPass`), `:1059` (`holding`), `:554` (`timelinePose`),
`utils/animationExport.ts:183` (`setExportFrameBrightness`),
`components/ExportJobs/OffscreenAnimationRender.tsx:127` (`frameBrightness`); guarded by
`frameBrightness.test.ts:138` "holds a slow square wave of 0.2 to 0.4 inside the %s range at %i fps",
`:104` "holds a picture on white by dimming it: more light never means a darker frame",
`:121` "lands a lift on its aim and never over it, however much of the picture clips at white",
`:153` "counts the frame before however long it stayed on screen",
`:161` "forgets a frame once it left the screen more than 500 ms ago",
`:181` "keeps the factor on a rebase and moves the window by the light the change adds",
`:195` "moves the window by every rebase in a row",
`:214` "takes the strongest lift when none reaches the window",
`:223` "lets the light rise again by the range after a fall no lift could hold, and no further",
`:232` "does not climb while it lifts and dims frames onto a light it may only keep",
`:246` "holds a frame next to the frame before after a switch to a narrower preset",
`:281` "is dithered, so a wide even area keeps the light it was graded to",
`:311` "dims %s by exactly its factor",
`frameBrightnessControl.test.ts:78` "rebases every frame while the track is paused",
`:88` "rebases a frame the timeline posed at another frame",
`:99` "holds the factor while a still export or a share picture takes the canvas",
`:129` "steps once per output frame, at its final image, 1 / fps long",
`renderedFlame.test.ts:66` "to limit each new frame of music, and to rebase an edit under it",
`:100` "of each canvas apart: a duel shows the flame while the canvas under it still draws",
`DuelStage.music.test.tsx:61` "holds the light of the player's half and shows its music's zoom, and leaves the rival's alone",
`colorGrading.resolve.test.ts:95` "grades as it always has and scales the light only while the limit runs",
`:109` "is measured with one grade of its own per texel",
`:120` "finds the factor on the texels it measured, and records the light the frame shows at it",
`:178` "is told the light is held until the factor read back after a frame is 1",
`:215` "reads nothing back while the music moves the picture",
`:241` "shows a held picture again some 15 times a second on a %i Hz screen",
`:268` "hears nothing from a read a newer frame overtook",
`:292` "builds no new measure: one per draw mode serves every colour pass" and
`exportAudioModulation.test.ts:285` "steps once per output frame, and rebases a frame whose flame the timeline changed".)_

### REQ-TA-046 — The canvas shows a zoom row, and every gesture keeps the authored zoom

**Where** a row drives zoom (REQ-TA-044), the 2D canvas shall draw at the camera's zoom,
the timeline's or else the document's, times the factor the music makes of the flame's own
zoom, and a pointer on the canvas shall map to the flame through that same zoom, so the
point under it stays where the picture shows it. The zoom slider and readout, the wheel,
pinch and pan, the camera commands, history, autosave and a recording shall keep the
authored zoom: a wheel step while the music plays shall multiply the authored zoom by
exactly that step. A frame of music that leaves the zoom where it was shall not move the
camera. **While** a main-canvas export runs, the canvas shall draw the export's own frames
through their own camera, which carry the keyframes and the music of their time (REQ-RR-053),
with no live factor on top, a playhead held after a seek included. The player's
half of a duel shall draw at the same zoom. A 3D flame's orbit takes no zoom row, live or in
an export.

Every change of the zoom on show starts the canvas's accumulation over, as any camera move
does. At the 30 a second a zoom row can make, a frame on screen holds a median of about half
the points a still frame stops at, and under a tenth of them for a sixth to a fifth of the
time, so the picture is grainier while the zoom moves.

_(`utils/renderedFlame.ts:102` (`zoomFactor`), `components/Duel/SeatView.tsx:54` (`viewZoom`),
`components/CanvasViewport/CanvasViewport.tsx:226` (`renderedZoom`), `:330` (`viewZoom`),
`lib/WheelZoomCamera2D.tsx:110` (`viewZoom`), `:27` (`viewZoom`); guarded by
`WheelZoomCamera2D.viewZoom.test.tsx:106` "shows the view zoom and writes the authored zoom by exactly the wheel step",
`:114` "leaves the camera alone when a frame of music keeps the zoom where it was",
`:127` "keeps the point under the pointer where the picture shows it" and
`renderedFlame.test.ts:138` "is a factor on the flame own zoom, and 1 without a zoom row" and
`CanvasViewport.wiring.test.tsx:217` "shows the zoom the music makes of the flame, and gestures keep the authored one".)_

### REQ-TA-040 — A target keeps pointing at what it was wired to

**Where** a transform target carries its transform's key (`transformId`), the
mapper shall find the transform by that key and not by `transformIdx`; **where**
a variation-weight target carries its variation's key (`variationId`), it shall
find the variation by that key and not by type. Per-target state (smoothing, the
comfort limiter, the editor's wires) shall be keyed the same way, so two
variations of one type are two targets. **Where** a target carries no key,
as wiring saved before targets carried them does, it shall resolve by position
and variation type as before. Presets, Randomize and the wiring editor shall
write keys. **When** wiring is set (the `audio.setMapping` command, a replayed
audio snapshot, a session's starting wiring), the workspace shall store each
legacy target with the keys of what sits at its position in the open flame, so
the target follows that transform through a reorder; a target that already
carries keys shall keep them, dangling ones included. **If** a key names a
transform or a variation the flame no longer has, **then** the target shall
drive nothing and its row shall say the transform was deleted. **When** wiring is pasted onto another transform, it shall name
that transform; **when** imported wiring names no transform of the open flame,
its keys shall be dropped and it shall be placed by position.

_(`audioTargets.ts:66-81` (`targetTransform`), `:87-105` (`targetVariation`), `audioMapping.ts:115-117` (`flameTargetKey`),
`audioTargetIds.ts:77-89` (`reconcileTransformTargets`), `:97-114` (`retargetTransform`), `:130-145` (`adoptImportedWiring`), `audioWiringUpgrade.ts:38-52` (`upgradeLegacyWiring`),
`commands/builtins/audio.ts:81` (`upgradeLegacyWiring`), `:159` (`upgradeLegacyWiring`), `hooks/useWorkspaceReplay.ts:296` (`upgradeLegacyWiring`); guarded by
`audioTargets.test.ts:128` "drives two variations of one type separately", `:138` "follows its transform when the flame is reordered",
`:152` "goes inert when its transform or variation is gone", `audioTargetIds.test.ts:130` "takes wiring from another flame by position",
`AudioReactivePanel.rows.test.tsx:87` "says so when the transform a row drives was deleted",
`AudioWiringModal.paste.test.tsx:46` "names the transform the wiring is pasted onto",
`commands/builtins/audio.test.ts:310` "follows its transform after a reorder",
`:319` "goes inert after its transform is deleted, and stays inert when set again",
`:365` "keys a legacy row inside a replayed snapshot too" and
`useWorkspaceReplay.legacyWiring.test.ts:40` "gives a legacy row the keys of the transform at its position".)_

### REQ-TA-044 — An exposure or zoom row scales what the flame has

**Where** a row on exposure or camera zoom carries `relative`, the mapper shall
read its `range` as factors on the value the flame has on that frame, 1 being the
flame as authored: zoom times the factor, and exposure plus the factor's ln, as
exposure is the ln of a gain. Between its ends the row shall move evenly in the
setting's own units, and a brightness factor shall count as at least 0.001.
`relative` shall mean nothing on any other target. Presets, Randomize and the
wiring editor shall write every exposure and zoom row this way. The editor shall
show such a range as times the flame's own value and take no factor under 0.01.

**When** a timeline or an edit moves the setting under such a row, the value shown
shall move with it in the same frame, uncapped: the comfort governor shall hold
only what the audio adds (REQ-TA-039). **When** settled values are written into a
flame that has another value by then, as an edit made while the music is paused or
the sub-frames of one motion-blurred frame leave it, the writer shall carry each
over to stand as far from the flame's value as it was worked out to.

**When** wiring is set by any path REQ-TA-040 names, the workspace shall restate an
exposure or zoom row without `relative`, as wiring saved before factors existed
has it, on the value the open flame has: its ends become the factors, to four
digits, that play over the values it was saved with, however far from the flame's
own, and that the wiring can be saved with again. A factor of 0 or less on
brightness shall count as a thousandth. A row in factors shall be stored as it is,
whatever flame is open. **When** a row moves between a target it
scales and one it sets, it shall start from a new range.

_(`audioRelativeRows.ts:63-75` (`rangeOn`), `:82-104` (`restatedRow`), `:121-130` (`withTarget`), `:136-145` (`carriedTo`), `:47-51` (`relativeRow`),
`audioModulator.ts:169-173` (`rangeOn`), `comfortGovernor.ts:223-230` (`baseOf`), `:242-249` (`rebase`), `audioTargets.ts:288-307` (`applyAudioTargetValues`), `audioWiringUpgrade.ts:38-52` (`upgradeLegacyWiring`),
`ParamsPanel.tsx:87-99` (`setRangeEnd`), `AudioReactivePanel.tsx:480-489` (`withTarget`); guarded by
`audioRelativeRows.test.ts:23` "reads an exposure range as factors on the brightness the flame has", `:30` "reads a zoom range as factors on the zoom the flame has",
`:44` "does not scale a target that is not measured in factors, whatever it says", `:63` "plays a saved row on %o at %d over the values it was saved with, %o",
`:73` "keeps a range far outside what exposure can take one the app can save", `:120` "gives a row moved off exposure a plain range again",
`audioModulator.test.ts:535` "light a flame authored at %d by the same factor", `:550` "follow an edit of the exposure they scale in the same frame",
`comfortGovernor.test.ts:662` "caps the same motion on %s however the flame moves under it",
`audioTargets.test.ts:253` "are carried to the one it has now, so an edit shows under a held overlay",
`commands/builtins/audio.test.ts:333` "restates a saved exposure and zoom row on the open flame, once",
`useWorkspaceReplay.legacyWiring.test.ts:60` "restates a saved exposure row on the flame the replay starts from",
`audioWiringPresets.test.ts:110` "is written in factors, and no other row is",
`ParamsPanel.test.tsx:73` "reads as times the brightness the flame has", `:89` "stays above 0, where there is no brightness to scale" and
`AudioReactivePanel.rows.test.tsx:99` "scales the flame once a row is moved onto exposure, and not after it leaves".)_

### REQ-TA-042 — The editor shows, and can reach, the envelope a row runs at

**Where** a row sets only one of `attackMs` and `releaseMs`, the wiring editor
and the panel rows shall show the other as the time the envelope uses for it
(REQ-TA-029), and **where** it sets neither, both as 0 ms. The editor's attack
slider shall reach 3000 ms and its release slider 6000 ms; **if** a row holds a
longer time, **then** the slider shall widen to it rather than clamp it when
touched. Every row in the audio panel shall show its attack and release.

_(`audioEnvelope.ts:19-27` (`effectiveEnvelope`), `:10` (`ATTACK_MAX_MS`), `:12` (`RELEASE_MAX_MS`),
`ParamsPanel.tsx:178` (`ATTACK_MAX_MS`), `:202` (`RELEASE_MAX_MS`),
`AudioReactivePanel.tsx:1103` (`envelopeLabel`); guarded by
`audioEnvelope.test.ts:15` "runs an unset attack at the release, as the envelope does",
`ParamsPanel.test.tsx:39` "reach a three-second attack and a six-second release",
`:54` "keep an imported time past their end instead of clamping it" and
`AudioReactivePanel.envelope.test.tsx:48` "names the attack and release each row runs at".)_

### Wiring that travels with a flame

### REQ-TA-041 — Audio wiring travels with a flame, and never switches audio on

**When** the share dialog makes a link and the workspace has audio wiring the
user made (it has rows and differs from the default wiring every workspace
starts with), the dialog shall offer to send the wiring along, switched on, and
the link and its Copy JSON shall carry the rows only while it is on. **While**
the wiring is the default, the dialog shall not offer it, and neither the link
nor Copy JSON shall carry it. **When** a share link that carries wiring
opens, the workspace shall make that wiring current and leave audio off if it
was off. **If** the carried wiring does not fit the wiring schema, **then** the
workspace shall drop the wiring and still open the flame. A link that carries
no wiring, including every link made before links could, shall leave the
workspace's wiring as it is.

**When** the workspace writes the open flame to Recents (the autosave, Save for
Later, the flush before another flame opens, the save a native app makes on
pause, an image export from the dialog, the quick export or a script), it
shall store the audio wiring with it, and a change to the wiring
alone shall count as unsaved work. **When** a Recents entry that carries wiring
opens, from the Library, the welcome screen or a cold-start reopen, the
workspace shall make that wiring current and leave audio off if it was off. A
stored wiring that does not fit the wiring schema shall be dropped and its
entry kept, and an entry written before entries carried wiring shall open with
the workspace's wiring unchanged.

**When** a flame's JSON that carries wiring (the share dialog's Copy JSON) is
dropped on the canvas or opened from the Library, the workspace shall open the
flame and make the wiring current the same way. A dropped JSON file shall open
as a flame when it holds one, and as a steps session only when it does not. A
dropped Recents record shall open as its flame and wiring; the tracks and
timeline it keeps at its top level are read by the Library only. **If** a
dropped JSON file is larger than 8 MB, **then** the workspace shall refuse it
by name without calling it a steps session. A `.flame` or `.xml` file dropped on
the canvas shall open as the Load Flame dialog opens it, its first flame and
its gradient.

_(`jsonQueryParam.ts:193-210` (`buildSharePayload`), `:317` (`parseAudioWiring`),
`audioWiringParse.ts:8-14` (`parseAudioWiring`), `lib/audioWiringLoad.ts:13-19` (`restoreLoadedAudioWiring`),
`MainWorkspace.tsx:2721` (`restoreLoadedAudioWiring`), `utils/shareLink.ts:33-41` (`userAudioWiring`), `ShareLinkModal.tsx:58-62` (`sharedAudioWiring`); guarded by
`jsonQueryParam.test.ts:50` "travels with the flame",
`:58` "is dropped on its own when it does not fit, and the flame still opens",
`:70` "is absent from a link made before links carried it",
`ShareLinkModal.test.tsx:101` "sends the wiring along until it is switched off",
`:123` "sends no wiring, and offers none, while the wiring is the default",
`:130` "knows the default after the wiring schema has rebuilt it",
`:139` "copies JSON with the wiring only when the user made it" and
`lib/audioWiringLoad.test.ts:47` "puts the rows back and leaves audio off".)_

_(`recentFlames.ts:128-140` (`readStoredEntry`), `useWorkspaceAutosave.ts:138` (`getAudioMapping`),
`flameLoad.ts:34-46` (`flameLoadOf`), `MainWorkspace.tsx:2476` (`restoreLoadedAudioWiring`),
`:718` (`restoreLoadedAudioWiring`), `pauseSave.ts:246` (`audio`), `ExportJobHost.tsx:88-94` (`saveImageJobToRecents`),
`ExportPngDialog.tsx:1119` (`getAudioMapping`), `:1316` (`getAudioMapping`); guarded by
`recentFlames.test.ts:764` "comes back with the entry Save for Later stored it in",
`:794` "is dropped when it does not fit, and its entry stays",
`ExportJobHost.recents.test.ts:69` "keeps the audio wiring it was exported under",
`quickExport.test.tsx:186` "files the audio wiring with the flame in Recents",
`useWorkspaceAutosave.test.ts:931` "is unsaved work on its own, and the write stores it",
`flameLoad.test.ts:35` "carries the audio wiring, even for an entry with no animation",
`pauseSave.test.ts:521` "reopens it with the audio wiring it was kept with" and
`workspaceHandoff.test.ts:166` "arrives with the flame, and a later seeding without one clears it".)_

_(`useLoadFlameFromFile.ts:35-55` (`readFlameJson`), `:110` (`readFlameJson`), `:71-77` (`MAX_SESSION_JSON_CHARS`), `flameImport.ts:159` (`parseAudioWiring`),
`useAppDragAndDrop.ts:70` (`audio`); guarded by
`useLoadFlameFromFile.test.ts:93` "opens a bare flame descriptor as that flame",
`:99` "opens a share payload with its animation and audio wiring",
`:108` "still opens a steps session as a session",
`:127` "says a JSON file is too large without calling it a steps session",
`:140` "opens a Recents record as its flame and wiring, without its timeline",
`useAppDragAndDrop.test.ts:46` "hands the dropped flame its audio wiring" and
`flameImport.test.ts:214` "drops audio wiring that does not fit, and keeps the flame".)_

### An animation that travels with a flame

### REQ-TA-047 — A damaged animation is left out, and the load says so

**When** a flame comes in from a share link, a dropped or picked file (JSON, PNG,
MP4) or a backup, the numbers in its timeline settings shall be brought into
range, and a keyframe past the last frame a timeline can hold shall be left out:
builds before 0.9.13 set no limit on either, and their links still open. **If** the
animation then does not fit the timeline schema (a track with no keyframes,
settings of the wrong type), **then** it shall be left out whole and the flame
shall open. A link, a drop and the file picker shall say so once: "The flame
opened without its animation: the animation data is damaged." A link whose flame
opened shall not say that it reverted to the default flame.

_(`utils/animationPayload.ts:31` (`readAnimation`), `:76` (`onTimelineFrames`), `:115` (`readConfig`),
`utils/timeline.ts:347` (`clampTimelineConfig`), `MainWorkspace.tsx:2731` (`ANIMATION_DAMAGED_MESSAGE`),
`useAppDragAndDrop.ts:111` (`animationDamaged`), `LoadFlameModal.tsx:781` (`animationDamaged`). Guarded by
`animationPayload.test.ts:75` "leaves out an animation with a track that has no keyframes",
`:96` "brings settings an older build wrote into range",
`:111` "leaves out keyframes past the last frame a timeline can hold",
`:148` "opens the flame without it and says the animation was damaged",
`:172` "opens with its animation" and
`:197` "replaces the open flame, clears the old tracks and says so once".)_

### REQ-TA-050 — One Undo takes a load back, animation and all

**When** a flame replaces the open one from the gallery, a dropped or opened
file, the hand-off from Home or the welcome grid, New Flame, an accepted
migration, the logo generator, the ancestry tree's Load selected, the
simulator's Use best flame, the 2D/3D switch or a shared link, it shall open
without the outgoing flame's animation, and the load shall be one undo step:
one Undo shall bring back the outgoing flame with its tracks, its timeline
settings, whether animation was on and whether the timeline was shown, as they
were just before the load, with playback stopped; Redo shall go forward to the
loaded flame and its own timeline as Undo left them, with playback stopped
too. The flame an Undo brings back shall count as unsaved until it is written,
into a Recents entry of its own that the same undo step uses again each time it
is undone, so that nothing else already stored is written over; a Redo is the
load again, and leaves the loaded flame clean, unless it still had work to save
or its sound wiring, which no Undo touches, changed. The steps made after the
load
shall be undone before it, newest first, and come back after it on Redo. The
outgoing flame's own timeline undo steps from before the load stay cleared
(REQ-TA-007). An edit made after the Undo, to the flame or to the timeline,
shall leave no Redo of the load. A take shall carry that Undo and Redo as the
flame and timeline they leave, with the Pause and the timeline shown or hidden
as steps of their own (REQ-RR-008).

**If** the workspace already opened on the flame a hand-off or a shared link
brings, because it was ready before the workspace mounted, and nothing has
been written over it since, **then** that load shall write no undo step:
nothing else was on screen. It shall still detach the last finished take from
exports, as the write did. A link that resolves after the mount is a load as
above, and so is a hand-off after a link that was ready too.

Randomize, Mutate, the randomizer's history and candidates, the Art Director
and Flame Clash are variations of the open flame and keep its timeline: their
Undo brings back the flame alone. Undo does not put back the audio wiring a
load brought either. The WebMCP tool that loads a share link
(`webmcp/tools/shareLink.ts`) is not covered yet: it loads the link's flame
alone, keeps the open flame's tracks and drops the link's.

_(`lib/loadUndo.ts:76` (`createLoadUndo`), `:110` (`swap`); `MainWorkspace.tsx:2548` (`writeLoad`),
`:2553` (`loadWithoutAnimation`), `:1113` (`acceptDialogFlame`), `:667` (`keepForUndo`),
`:670` (`isOpenedOn`) for a hand-off, `:2699` (`isOpenedOn`) for a shared link, `:387` (`onOpenedOn`);
`lib/initialFlame.ts:25` (`resolveInitialFlame`); `useWorkspaceAutosave.ts:194` (`loadUndoSessions`),
`documentLoad.ts:89` (`documentReplacedByRedo`). Guarded by
`loadUndo.test.ts:403` "brings back the flame and the animation the load left behind",
`:417` "stops a playing animation on the frame it brings back",
`:431` "leaves no Redo of the load once the flame that came back is edited",
`:450` "leaves no Redo of the load once its timeline is edited",
`:465` "is undone by Redo, back to the loaded flame and its own timeline",
`:490` "comes after the edits made since the load, which Undo takes back first",
`:525` "takes two loads back one at a time",
`:543` "leaves the outgoing flame's own timeline steps from before the load behind",
`:568` "follows a gesture that was still open, which lands as its own step first",
the flame opened on by `:313` "writes no undo step: there is nothing to go back to",
`:323` "is a load after a link the workspace was ready for too, written before it",
`:339` "is a load when it arrives after the workspace opened on its own",
`:351` "writes no undo step when the workspace opened on it",
`:361` "arriving after the mount, is undone back to the starter flame and its timeline",
`:374` "does not tie an effect that writes a load, as the link does, to the timeline",
`:389` "without an animation, arriving after the mount, clears a timeline started meanwhile"
`initialFlame.test.ts:17` "is a welcome flame that was ready, and its own hand-off is no load"
and `:41` "says so when it is opened on, so a finished take can be detached";
where it saves by `loadUndo.autosave.test.ts:193` "saves into an entry of its own, and the entries before it stay as they were",
`:217` "is what the next launch reopens after a pause",
`:232` "is saved again when it was dropped unsaved to open the other one",
`:248` "owes nothing again once a Redo puts the load back: a full shelf keeps its flames",
`:262` "takes one entry over any number of crossings, a pause after each",
`:277` "leaves nothing to ask about after an Undo and a Redo of the load",
`:289` "leaves the wiring tuned on the loaded flame to be saved after a Redo",
`:310` "is not what the next launch reopens once a Redo has put the load back",
`useWorkspaceAutosave.test.ts:249` "saves the flame an Undo of a load brings back into an entry of its own"
and `:278` "waits for an edit before the reminder, after an Undo of a load";
in the workspace's source by `documentLoad.test.ts:560` "writes no flame with history.replace but the tour putting one back"
and `:604` "loads the flame the workspace opened on with no undo step";
and in CI `workspace-dialog-answers.ci.spec.ts:103` "the simulator: Use best flame replaces the open flame and its animation",
`:127` "the ancestry tree: Load selected opens a parent without the animation",
`:149` "the gallery: a flame replaces the open one and its animation",
`workspace-dimensions.ci.spec.ts:69` "one Undo takes the switch back, flame and tracks",
`:81` "starts without the tracks, and one Undo brings them back",
`workspace-share.ci.spec.ts:134` "leaves Undo nothing to do when the workspace opened on the link",
`:142` "a short link that resolves late is a load, and one Undo takes it back" and
`:167` "a short link without an animation, resolving late, clears a timeline started meanwhile".
Which loads carry the animation is wired in MainWorkspace, which no unit test
mounts; see **Coverage gaps**.)_

### REQ-TA-048 — A canvas a page covers draws nothing, music or not

**While** Home, the Arcade hub or a duel covers the workspace's canvas, the
canvas shall draw no frame, however often music, an edit or anything else asks
it to; **when** the page goes, its first frame shall show the flame as it is
then, the changes made meanwhile included, and its frames shall go on at the
workspace's rate. A duel that has stepped aside for the sidebar does not cover
the canvas: the sidebar's randomizer keeps a picture of it for every flame in
its history, and each shall show its own flame. An open dialog parks the canvas
as well but leaves it on show through its backdrop: there each change shall
still draw once, so a change made from the dialog reaches the canvas behind it.
An export that renders on this canvas shall run to the end whichever page covers
it.

_(`createInteractiveRenderDriver.ts:52` (`covered`), `:113-120` (`wasCovered`),
`CanvasViewport.tsx:206` (`behindPage`), `Flam3.tsx:1243` (`covered`). Guarded
by `createInteractiveRenderDriver.covered.test.ts:96` "draws nothing while
covered, however often a change asks it to", `:107` "draws the flame as it is
then on the first frame after the page goes", `:125` "draws once when the page
goes while a dialog keeps the canvas parked", `:136` "still draws a change
behind a dialog once, and then waits", `:146` "draws nothing for a canvas built
while covered, until the page goes", `CanvasViewport.wiring.test.tsx:375` "draws
nothing under Home or the Arcade, and an image export still draws" and `:405`
"draws nothing under a duel, until the sidebar is raised over it".)_

### REQ-TA-049 — A redraw that only grades keeps the filtered points

**When** a redraw brings the canvas no new points and no change to the density
filter's quality or curve, as music on exposure, vibrancy or the palette does 30
times a second, the canvas shall grade the filtered points it has and shall not
filter them again. **When** points were added or cleared, or either setting of the
filter changed, the next picture shown shall be filtered first. Where a build
estimates the time of a batch of points without GPU timestamps, as the released
one does, a redraw without points shall not count towards it.

_(`flame/adaptiveFilter.ts:40` (`createAdaptiveFilter`), `:31` (`densityQualityK`),
`flame/Flam3.tsx:1105` (`pointsVersion`), `utils/createTimestampQuery.ts:36` (`item.div`). Guarded by
`Flam3.filterOnce.test.tsx:185` "is graded anew for %s without being filtered again",
`:205` "is filtered again for a setting of the filter",
`:212` "is filtered from its first new points on after an edit",
`:193` "tells the estimate of a batch that a redraw drew none",
`adaptiveFilter.test.ts:37` "filters the points it is given once, however often they are shown" and
`createTimestampQuery.test.ts:34` "stays where it is over redraws without points".)_

### REQ-TA-052 — A canvas that can't keep up draws a smaller picture to the music

**While** music moves the flame's shape or its zoom, on a device whose hardware
tier is Low, Mid or not known yet, and a full picture takes its GPU more than 50
ms, the canvas shall draw the flame at half its width and height with a quarter
of the points, stretched over the whole canvas, as bright and its glow as wide
as in the full picture. **When** the small pictures show that a full one would
take less than that, the canvas shall go back to it while the music plays; where
that does not last 5 s, it shall stay small until the music rests. **When** the
music has not moved the picture for 0.4 s, the canvas shall go on showing the
small one until the full one is no rougher, or has its first batch if its
colours change meanwhile, and then fade the full one in over it. From then on an
edit shall show in full at once, and so shall a flame the canvas has not drawn
yet and each change behind a dialog. A device of tier High or Ultra, measured or
picked in Settings, shall always draw the full picture, and so shall any device
that has kept up so far, a canvas that no music moves, one that only edits move,
and every picture that is exported, saved or shared.

_(`utils/renderedFlame.ts:40` (`mayDrawSmaller`), `flame/musicPace.ts:16` (`SLOW_MS`),
`:18` (`LASTS_MS`), `:47` (`createMusicPace`), `flame/musicFrame.ts:24` (`createMusicWatch`), `:20` (`zooms`), `flame/musicPicture.ts:31` (`createMusicPicture`),
`flame/smallPicture.ts:20` (`createSmallPicture`), `flame/Flam3.tsx:892` (`takePace`). Guarded by
`musicPace.test.ts:189` "that keeps up, at %d ms a picture: full all the time",
`:198` "that can't keep up, at %d ms a picture: small to the music, full about a second after",
`:207` "that only stumbles at the start: full again while the music plays",
`:220` "that looks faster by its small pictures than it is: one try, then small to the end",
`renderedFlame.test.ts:178` "on tier %s, may be drawn smaller if the canvas is too slow: %s",
`CanvasViewport.wiring.test.tsx:396` "hears of the music in the flame, while it may draw it smaller",
`Flam3.musicPicture.test.tsx:279` "draws every part small while the music moves the shape, and full again after it",
`:328` "draws every part small while the music moves the zoom alone",
`:315` "hands a capture the full picture while it is %s",
`:341` "stays full for %s while the music only moves the light",
`:373` "shows a change of the colours after one batch of the full picture",
`:383` "draws each change behind a dialog once, and in full",
`:363` "keeps the light of the full picture",
`musicFrame.test.ts:40` "is one of the camera only where the music changes the zoom",
`musicPicture.test.ts:116` "draws every part at half the size when the GPU is too slow",
`:139` "draws the full picture unseen after the music, then fades it in" and
`adaptiveFilter.test.ts:74` "filters the same points again at another size, as far as it is told".)_

---

## Coverage gaps

Requirements below have **no test whose assertion goes red when the requirement is
violated**. Naming a nearby test file would be a false claim of coverage, so they
are listed instead.

| Requirement                        | Why it is unguarded                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-TA-003                         | No test registers a value writer and then calls `addKeyframe` at the current frame. `timelineUndo.test.ts:315-352` "value write-back on undo/redo" exercises the write-back on **undo/redo** only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| REQ-TA-006                         | `relocateKeyframe`'s "destination occupied" guard is never exercised. `recorder/timelineActions.test.ts:477` (`relocateKeyframe`) calls it, but asserts command coalescing, not the guard.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| REQ-TA-012 (strings)               | Array blending is tested; the string/boolean hold path (`utils/timeline.ts:663-666` (`prev`)) is not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| REQ-TA-013                         | Nothing asserts the two easing copies agree, and nothing imports the core copy, so drift is invisible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| REQ-TA-020                         | `keyframeOnChange.ts` has no test file. Neither the Auto-mode "already animated" filter nor the `animationEnabled` gate is covered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| REQ-TA-021                         | **Actively hidden.** `useWorkspaceTimelineBinding.test.ts:11-12` mocks `isDrivingView` and `hasKeyframeAtFrame` to return `false` unconditionally, so the defective branch never runs in any test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| REQ-TA-022                         | Same mock, same reason.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| REQ-TA-024                         | `isDrivingView` has no unit test; its three-term definition is only exercised through the app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| REQ-TA-025                         | Neither the `previewHeld` latch nor the scrub gesture lifecycle is tested. `tests/timeline.ci.spec.ts:51` "steps and seeks the playhead from the transport bar" seeks with the transport buttons but asserts only the frame readout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| REQ-TA-026                         | The advance **arithmetic** is tested (`utils/timeline.test.ts:435-463` "advanceFrame"); the interval rate, `timeScale` multiplication, the Auto-FPS handoff and the EMA are not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| REQ-TA-033                         | `useAudioReactive.test.ts` covers suspension, the mic restart and the file loop's frame stepping. Nothing covers transport-without-reactivity or seek.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| REQ-TA-034 (file loop)             | `useAudioReactive.test.ts` suspends the file loop on a paused track only. Nothing drives it through a suspension and back while it plays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| REQ-TA-035, REQ-TA-036, REQ-TA-038 | `AudioWiringModal.tsx` has **no e2e coverage**, and its two render tests import wiring (REQ-TA-037) and paste it (REQ-TA-040). Nothing drives connecting, the new-wire defaults or the shortcuts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| REQ-TA-050 (some loads)            | The Undo of a load is tested on the history, timeline, router and autosave, and in CI for the gallery (with its Redo), the ancestry tree, the simulator, New Flame, the 2D/3D switch and a shared link, opened on or resolved late. A drop, an opened file, the migration, the logo generator and the hand-off have no browser test of their Undo; the hand-off's is a model of MainWorkspace's code, and no test notices if its `outgoing`, what one Undo brings back, goes. Nor does one notice if the opened-on loads stop detaching the finished take. An Undo keeps on screen the audio wiring a load brought, and the flame that comes back is saved with it, into an entry of its own. The WebMCP share-link tool is not covered. |
