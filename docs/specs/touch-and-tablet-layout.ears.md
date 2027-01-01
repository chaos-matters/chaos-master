# Mobile and tablet responsive layout — EARS requirements

**Version:** 0.9.13 (`packages/app/package.json`) — the version whose shipped behaviour this describes
**Date:** 2026-10-04
**Status (2026-09-23):** partly superseded. The native rail (#95, `fac9214a`)
and the shell (#96, `68a4ef51`) replaced the media-query classification with
`classifyLayout`, the phone bottom rail `MobileBottomSurface` with `EditorRail`,
and the two-column tablet grid with a rail, canvas and deck; they deleted the
unmounted `TabletSplitLayout`. Requirements marked **Superseded** say what
replaced them and keep their old text pinned to `a5c2f26f`, the tree they
describe. The others were re-pointed at the current tree on 2026-09-23. A
rewrite of the superseded requirements against the native rail is still owed.
**Scope:** Device classification (phone / tablet / desktop), the manual
`touchLayoutPreference` override, which chrome mounts in each band, the exact
breakpoint boundaries and which stylesheet owns each one, canvas mounting across
a layout switch, the touch gesture helper and its cleanup, and the guarantee
that the desktop path is unchanged. It does **not** cover the contents of the
desktop sidebar, the timeline, the Arena/Arcade overlays, or the export pipeline
— those surfaces only appear here where a breakpoint decides whether they mount.

**Source:**

- `packages/app/src/stores/workspaceLayoutStore.ts` — breakpoint constants,
  `classifyLayout`, the `isPhone` / `isTablet` / `isTouchLayout` / `deckFits`
  memos, the persisted `touchLayoutPreference`, and `createWorkspaceLayoutStore`
- `packages/app/src/MainWorkspace.tsx` — the `railLayout` memo (`:219`
  (`railLayout`)), the touch-device offer toast (`:1318-1342` (`isTouchDevice`)),
  the layout class string (`:3467` (`railLayout`)) and every `isPhone()` /
  `isTablet()` / `isTouchLayout()` mount gate
- `packages/app/src/App.module.css` — `.layout`, `.phoneLayout`, `.tabletLayout`,
  the legacy `@media (max-width: 768px)` block, and the touch toast column
- `packages/app/src/components/TouchSurface/TouchHUD.tsx` — the phone top HUD
- `packages/app/src/components/TouchSurface/EditorRail.tsx` — the bottom rail
  of the rail layout, one surface at three detents (replaced
  `MobileBottomSurface` in #95)
- `packages/app/src/components/TouchSurface/TabletInspectorDeck.tsx` — the
  tablet inspector deck
- `packages/app/src/components/TouchSurface/TouchControlSurface.tsx` — the shared
  Variations / Shape / Colour editor used by both touch layouts
- `packages/app/src/components/TouchSurface/AdvancedToolsDrawer.tsx` — the
  slide-over tools sheet and its Escape handling
- `packages/app/src/components/TouchSurface/TouchSurface.module.css` — fixed
  positioning, safe-area insets, `touch-action`, the inspector pane box
- `packages/app/src/utils/createHorizontalScrollDrag.ts` — wheel-to-horizontal
  and mouse drag-to-pan on the HUD rail and variation carousel
- `packages/app/src/components/CanvasViewport/CanvasViewport.tsx` — the single
  `AutoCanvas` mount and the mobile sidebar-toggle gate
- `packages/app/src/components/ExportJobs/ExportJobTracker.tsx`,
  `packages/app/src/components/Toast/Toast.tsx` — overlays that reposition under
  a touch layout
- `packages/app/src/components/SoftwareVersion/SoftwareVersion.tsx` — the menu
  entry that writes `touchLayoutPreference`
- `packages/app/src/utils/persistentSignal.ts` — the `chaos-master-` key prefix

**Tests:**

- `packages/app/src/stores/workspaceLayoutStore.test.ts` — the `desktop` and
  `touch` preference overrides and the `isTouchLayout` union (REQ-TL-005,
  REQ-TL-006, REQ-TL-008); it asserts `WIDE_LAYOUT_MIN_WIDTH === 769` but never
  680 or 1024, so REQ-TL-001 is only a third covered
- `packages/app/src/components/TouchSurface/TouchSurface.test.tsx` — HUD render
  and actions, bottom-rail expansion, tab switching, the variation weight
  slider, drawer open/close/Escape (REQ-TL-020, REQ-TL-022, REQ-TL-025,
  REQ-TL-029, REQ-TL-037)
- `packages/app/src/utils/createHorizontalScrollDrag.test.ts` — wheel mapping,
  touch-pointer passthrough, drag-suppresses-click, interactive-input exemption
  (REQ-TL-032 … REQ-TL-035); there is no disposal test, so REQ-TL-036 is unguarded
- `packages/app/src/components/SoftwareVersion/SoftwareVersion.test.tsx` — the
  desktop menu and its switch to the touch layout (REQ-TL-039)
- _Gap:_ `Toast.tsx` and `ExportJobTracker.tsx` have **no test file at all**,
  `MainWorkspace.tsx` and `CanvasViewport.tsx` have tests for other concerns
  only (`MainWorkspace.capture.test.ts`, `CanvasViewport.badge.test.tsx`), and no
  Playwright spec drives the workspace at a phone or tablet viewport
  (`tests/smoke.ci.spec.ts:168` (`setViewportSize`) resizes only for the benchmarks page; `tests/load-flame-dropzone.spec.ts:110` (`setViewportSize`)
  only for the dropzone modal). Every mount-gate, breakpoint and CSS requirement
  is therefore unguarded — see **Coverage gaps** at the end for the list.

---

## Requirements

### REQ-TL-001 — Three width bands, two constants

**Where** the web app runs under a fine pointer, the layout store shall classify
viewport width into exactly three bands from two constants: **phone** below
`PHONE_MAX_WIDTH` (680), **tablet** from 680 through `TABLET_MAX_WIDTH` (1024)
inclusive, and **desktop** above 1024. A viewport of exactly 680 px shall be a
tablet, and one of exactly 1024 px shall still be a tablet. **Where** the app is
native or the pointer is coarse, it shall classify by the screen's short edge
instead: a phone below `COMPACT_MAX_SHORT_EDGE` (680), otherwise a tablet, and
never desktop unless the preference says so (REQ-TL-005).

_(`workspaceLayoutStore.ts:8-10` (`WIDE_LAYOUT_MIN_WIDTH`), `:58-74` (`classifyLayout`). `WIDE_LAYOUT_MIN_WIDTH`
(769) is a separate, older threshold that drives only the initial
`sidebarHidden` / `showTimeline` values at `workspaceLayoutStore.ts:273-305`
(`showTimeline`) — it does not participate in phone/tablet classification.
Guarded by `workspaceLayoutStore.test.ts:102-108` "keeps the width rules for a fine pointer"
and, for devices, `:35-89` (`classifyLayout`).)_

### REQ-TL-002 — Classification tracks resize without a resize listener

> **Superseded** by #95 (`fac9214a`). The store now follows one `resize`
> listener and a `(pointer: coarse)` `change` listener
> (`workspaceLayoutStore.ts:200-209` (`setViewport`)), and `MainWorkspace`
> registers no media-query pair of its own. The requirement below describes the
> code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**When** the viewport crosses a band boundary, the store shall update its raw
classification from `matchMedia` `change` events rather than a `resize`
listener: `(max-width: 679.98px)` drives the phone signal and
`(min-width: 680px) and (max-width: 1024px)` drives the tablet signal.

_(`workspaceLayoutStore.ts:107-113` registers the module-level pair;
`MainWorkspace.tsx:390-427` registers a second, owned pair that writes the same
two raw signals, seeds them on mount, and removes its listeners in `onCleanup`.)_

<!-- cite-check: live -->

### REQ-TL-003 — No `window`, no touch layout

> **Superseded** by #95 (`fac9214a`). With no `window` the store now assumes a
> 1024 x 768 window (`workspaceLayoutStore.ts:188-192` (`readWindow`)), which
> `classifyLayout` puts in the tablet band. The requirement below describes the
> code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**If** `window` is undefined — server-side rendering or a non-DOM test
environment — **then** both raw classification signals shall initialise to
`false`, so the app renders the desktop layout rather than throwing or guessing.

_(`workspaceLayoutStore.ts:9-25`, `:95-105`; `isTouchDevice()` at `:28-40`
returns `false` on the same guard.)_

<!-- cite-check: live -->

### REQ-TL-004 — The layout preference survives a reload

The touch layout preference shall be one of `'auto' | 'touch' | 'desktop'`,
default `'auto'`, and shall persist to `localStorage` under
`chaos-master-chaos-touch-layout-pref`, written on every set.

_(`workspaceLayoutStore.ts:168-169` (`touchLayoutPreference`), with the `chaos-master-` prefix applied at
`persistentSignal.ts:5` (`PREFIX`), `:66-71` (`persistedSet`). A storage failure — private mode, quota — is
swallowed at `persistentSignal.ts:18-24` (`writeStored`), so the preference degrades to
session-only rather than breaking the layout.)_

### REQ-TL-005 — `desktop` wins over any width

**While** the preference is `'desktop'`, both `isPhone()` and `isTablet()` shall
report `false` regardless of viewport width, so a 390 px window renders the full
desktop chrome.

_(`workspaceLayoutStore.ts:59` (`classifyLayout`) returns `'desktop'` before
anything else is read; guarded by `workspaceLayoutStore.test.ts:224-228`
(`setTouchLayoutPreference`) and `:123` "honours the preference", which also
covers the native app.)_

### REQ-TL-006 — `touch` forces the tablet deck on any non-phone width

> **Superseded** by #95 (`fac9214a`). Under `'touch'`, `classifyLayout`
> (`workspaceLayoutStore.ts:58-74` (`classifyLayout`)) makes a desktop browser a
> phone when its window's short edge is under 680 px and a tablet otherwise; a
> device measures its screen instead. Guarded by `workspaceLayoutStore.test.ts:123`
> "honours the preference". The requirement below describes the code at
> `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**While** the preference is `'touch'`, `isTablet()` shall report the negation of
the raw phone signal — so a 1920 px desktop window renders the tablet split
layout, and a narrow window still renders the phone layout.

_(`workspaceLayoutStore.ts:122`; guarded by `workspaceLayoutStore.test.ts:75-79`.
Note `isPhone`'s `'touch'` branch at `workspaceLayoutStore.ts:116` and its fallthrough at `:117` return
the same expression, so the preference never changes the phone verdict.)_

<!-- cite-check: live -->

### REQ-TL-007 — `auto` defers entirely to the media queries

> **Superseded** by #95 (`fac9214a`). Under `'auto'` a device (the native app,
> or a coarse pointer) is classified by its screen's short edge and a fine
> pointer by the width bands of REQ-TL-001 (`workspaceLayoutStore.ts:58-74`
> (`classifyLayout`)). The requirement below describes the code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**While** the preference is `'auto'`, `isPhone()` and `isTablet()` shall be the
raw media-query signals unmodified.

_(`workspaceLayoutStore.ts:117`, `:123`.)_

<!-- cite-check: live -->

### REQ-TL-008 — One name for "either touch layout"

`isTouchLayout()` shall be exactly `isPhone() || isTablet()`, and every consumer
that only needs "is this a touch layout" shall read it rather than re-deriving
the union.

_(`workspaceLayoutStore.ts:238` (`isTouchLayout`); read by `Toast.tsx:20` (`toastRegionTouch`), `:30` (`toastTouch`),
`ExportJobTracker.tsx:55` (`trackerTouch`), and
`MainWorkspace.tsx:3709` (`isTouchLayout`), `:3719` (`isTouchLayout`), `:3727` (`isTouchLayout`). Guarded by
`workspaceLayoutStore.test.ts:216-217` (`isTouchLayout`), `:233-234` (`isTouchLayout`).)_

### REQ-TL-009 — The shared classification memos are owned

The `isPhone`, `isTablet` and `isTouchLayout` memos shall be created under a
reactive owner, so that they are disposed with the app and the console stays
free of ownership warnings on boot.

<!-- cite-check: pinned 9dfe19c7 -->

> **Fixed deviation** (#90, `b17c7b6e`; this note describes the code at `a5c2f26f`): `packages/app/src/stores/workspaceLayoutStore.ts:114`,
> `:120` and `:126` are bare module-scope `createMemo` calls with no
> `createRoot`. Solid logs "computations created outside a `createRoot` or
> `render` will never be disposed" three times on every page load, and the memos
> live for the lifetime of the module rather than the app.

<!-- cite-check: live -->

### REQ-TL-010 — A touch device on a wide screen is offered the touch layout, once

**When** the workspace mounts on a device that reports touch capability
(`ontouchstart`, `maxTouchPoints`/`msMaxTouchPoints` above zero, or
`(pointer: coarse)`) while the preference is `'auto'` and neither `isPhone()`
nor `isTablet()` holds, the app shall raise a **sticky** toast offering "Switch
to Touch" and "Keep Desktop", each of which writes the corresponding preference
— so the offer cannot recur once either button is pressed.

_(`MainWorkspace.tsx:1318-1342` (`isTouchDevice`), `workspaceLayoutStore.ts:80-91` (`isTouchDevice`). The toast is
sticky rather than timed, so ignoring it leaves the preference `'auto'` and the
offer returns on the next mount.)_

### REQ-TL-011 — Phone chrome is the HUD plus the bottom rail

**While** the rail layout holds — a phone, or a tablet narrower than
`DECK_MIN_WIDTH` (900 px) — the workspace shall mount `TouchHUD` and
`EditorRail`, and shall mount neither the desktop sidebar, the bottom bar, nor
the floating action cluster.

_(`MainWorkspace.tsx:218` (`railLayout`) defines the layout; `:3610-3644` (`railLayout`) mounts the pair; `:3516` (`isPhone`), `:3749` (`isPhone`) and `:4025` (`showArena`)
gate the three desktop surfaces on `!isPhone() && !isTablet()`.)_

### REQ-TL-012 — Tablet chrome is the inspector deck alone

**While** `isTablet()` holds and the deck fits (the viewport is at least
`DECK_MIN_WIDTH`, 900 px, wide), the workspace shall mount `TabletInspectorDeck`
as a sibling of the canvas viewport, and shall mount neither `TouchHUD` nor
`EditorRail` — the deck carries its own header row with the gallery picker,
Undo, Redo and Save image (a tap saves, a hold opens the export options). A
tablet narrower than that gets the rail layout of REQ-TL-011 instead.

_(`MainWorkspace.tsx:3647-3680` (`deckFits`); `TabletInspectorDeck.tsx:138-197` (`header`). #95
deleted the unmounted `TabletSplitLayout` wrapper this requirement used to
mention.)_

### REQ-TL-013 — The desktop path is untouched

**While** neither `isPhone()` nor `isTablet()` holds, the workspace shall render
exactly the pre-existing desktop composition — sidebar, bottom bar, floating
actions, and the desktop version pill — and shall mount no TouchSurface
component except the `AdvancedToolsDrawer`, which is always mounted but renders
nothing while closed.

_(`MainWorkspace.tsx:3521` (`isPhone`), `:3748` (`isPhone`), `:4025` (`showArena`); `SoftwareVersion.tsx:266` (`hideTrigger`)
renders only the desktop trigger, and `MainWorkspace.tsx:4145` (`hideVersionTrigger`) hides it
under `isTouchLayout()`; `AdvancedToolsDrawer.tsx:143` (`open`)
wraps the whole panel in `<Show when={props.open}>`.)_

### REQ-TL-014 — No orphaned hamburger under a touch layout

**While** either touch layout is active, the canvas viewport shall suppress the
mobile sidebar-toggle button, because the sidebar it opens is not mounted.

_(`MainWorkspace.tsx:3468` passes `hideMobileSidebarToggle={isPhone() ||
isTablet()}`; `CanvasViewport.tsx:289` (`hideMobileSidebarToggle`) gates the button on
`props.isMobile() && !props.hideMobileSidebarToggle`.)_

### REQ-TL-015 — The phone grid is one full-bleed viewport cell

**While** the rail layout holds (REQ-TL-011), the workspace root shall carry
`.phoneLayout`, collapsing the grid to a single `viewport` area with one column
and one row, so the canvas fills the screen under the fixed HUD and bottom rail.

_(`MainWorkspace.tsx:3467` (`railLayout`); `App.module.css:15-19` (`.phoneLayout`). The HUD and rail are
`position: fixed` with `z-index` 42 and 40 — `TouchSurface.module.css:8-20` (`.hudFrame`, around the HUD pill),
`EditorRail.module.css:5-10` (`.dock`) — so neither consumes grid space.)_

### REQ-TL-016 — The tablet grid is a canvas/inspector split across the whole band

> **Superseded** by #95 (`fac9214a`) and #96 (`68a4ef51`). `.tabletLayout` is
> now a three-column `'navrail viewport inspector'` grid (`App.module.css:24-28`
> (`.tabletLayout`)), applied only while the deck fits: a tablet at least
> `DECK_MIN_WIDTH` (900 px) wide (`MainWorkspace.tsx:3467` (`deckFits`)). A
> narrower tablet gets the rail layout. The requirement and the fixed deviation
> below describe the code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**While** `isTablet()` holds, the workspace root shall carry `.tabletLayout` and
present a two-column `'viewport inspector'` grid for the entire 680–1024 px
band, so the inspector deck sits beside the canvas rather than over or under it.

> **Fixed deviation** (#90, `7062e1f2`; this note describes the code at `a5c2f26f`): `packages/app/src/App.module.css:21` — `.tabletLayout` is
> a single-class rule at line 21, and the legacy
> `@media (max-width: 768px) { .layout { … } }` block at `:1429-1435` has equal
> specificity and later source order. From 680 px to 768 px the media block wins
> and rewrites the root to `grid-template-columns: 1fr` with areas
> `'viewport' 'viewport-controls'`. The `inspector` area no longer exists, so
> the deck's `grid-area: inspector`
> (`packages/app/src/components/TouchSurface/TouchSurface.module.css:346`) falls
> into an implicit row and the split does not render. iPad Mini portrait
> (768 px), older iPads and many Android tablets sit inside that band.

<!-- cite-check: live -->

### REQ-TL-017 — The inspector deck is a self-contained scroll region

> **Superseded** by #95 (`fac9214a`). The deck is now `.deck` in
> `TabletDeck.module.css:5-18` (`.deck`): `var(--la-deck-w)` wide, padded to
> `var(--la-safe-bottom)`. The requirement below describes the code at
> `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**Where** the tablet inspector deck is mounted, it shall occupy the `inspector`
grid area at `clamp(340px, 35vw, 420px)` wide and full height, scroll its own
overflow with `overscroll-behavior: contain` so a flick inside it never scrolls
the page, and pad its bottom to at least `env(safe-area-inset-bottom)`.

_(`TouchSurface.module.css:345-360`.)_

<!-- cite-check: live -->

### REQ-TL-018 — A layout switch never remounts the canvas

The WebGPU canvas shall be mounted exactly once, by the single `CanvasViewport`
that every layout shares, so switching between phone, tablet and desktop changes
only grid classes and sibling chrome — never the `AutoCanvas` element, its
device, or its accumulated render.

_(`MainWorkspace.tsx:3460-3594` (`CanvasViewport`) mounts one `CanvasViewport` outside every
layout gate; `CanvasViewport.tsx:313-416` (`AutoCanvas`) mounts one `AutoCanvas`. The layout
reads beside it, `MainWorkspace.tsx:3467` (`railLayout`) and `:3474`
(`hideMobileSidebarToggle`), only feed a class string and a boolean prop.)_

### REQ-TL-019 — Corner overlays move away from the inspector

**While** `isTouchLayout()` holds, the toast column and the export job tracker
shall move from the top-right to the top-left, offset below the HUD row, so they
cannot cover the tablet inspector deck or the HUD's More menu; the tracker shall
continue to publish its measured height as `--toast-stack-offset` so toasts
stack beneath it in both positions.

_(`Toast.tsx:20` (`toastRegionTouch`), `:30` (`toastTouch`) with `App.module.css:1320-1328` (`.toast-region-touch`);
`ExportJobTracker.tsx:55` (`trackerTouch`) with `ExportJobTracker.module.css:50-56` (`.trackerTouch`); the offset is
written and cleared at `ExportJobTracker.tsx:28-49` (`createEffect`).)_

### REQ-TL-020 — The bottom rail opens on the tab that was tapped

> **Superseded** by #95 (`fac9214a`). `MobileBottomSurface` is deleted; the
> bottom surface is `EditorRail`, one surface at three detents
> (`EditorRail.tsx`, `detents.ts`). The requirement below describes the code at
> `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**When** a chip in the collapsed pill bar is tapped, the mobile bottom surface
shall expand the sheet **and** select that chip's tab (`variations`, `shape` or
`colour`) in one action.

_(`MobileBottomSurface.tsx:11-14`, `:19-55`, passed on as `initialTab` at `:72`;
guarded by `TouchSurface.test.tsx:177-200`.)_

<!-- cite-check: live -->

### REQ-TL-021 — The sheet collapses from its handle

> **Superseded** by #95 (`fac9214a`), with REQ-TL-020. The requirement below
> describes the code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**When** the drag-handle row of the expanded sheet is tapped, the bottom surface
shall collapse back to the pill bar, keeping the last selected tab for the next
expansion.

_(`MobileBottomSurface.tsx:60-66`; the tab signal at `:9` is not reset on
collapse.)_

<!-- cite-check: live -->

### REQ-TL-022 — The phone HUD carries five controls and reflects history state

> **Superseded** by #95 (`fac9214a`) and #96 (`68a4ef51`). The top bar holds
> Library, the title, Undo, Redo and More (`TouchHUD.tsx:84-199` (`topHud`)); there
> is no Snapshot, and More is the shared list from `buildMoreMenu`
> (`TouchHUD.tsx:49` (`buildMoreMenu`)). Undo and Redo are still disabled from
> `canUndo` / `canRedo` (`:132` (`canUndo`), `:149` (`canRedo`)). The requirement
> below describes the code at `a5c2f26f`.

<!-- cite-check: pinned 9dfe19c7 -->

**While** the phone HUD is mounted, it shall present a gallery button, the
truncated flame title, a horizontally scrollable rail of Undo / Redo / Snapshot,
and a More menu holding Mutate, Randomize, full Export and — only where an
`onOpenDrawer` handler was supplied — Advanced Tools. Undo and Redo shall be
`disabled` whenever the corresponding `canUndo` / `canRedo` accessor reports
false.

_(`TouchHUD.tsx:64-236`; disabled state at `:121` and `:135`; the conditional
drawer item at `:219-232`. Guarded in part by `TouchSurface.test.tsx:12-65`,
which does not exercise the disabled state.)_

<!-- cite-check: live -->

### REQ-TL-023 — Touch chrome falls back to the command registry

**If** a touch component is mounted without an explicit handler prop, **then**
the corresponding button shall dispatch the equivalent registry command
(`history.undo`, `history.redo`, `flame.mutate`, `flame.randomize`) through
`executeCommand`, so the surface is usable standalone and every action stays a
single auditable command. The More items are the shared list from
`buildMoreMenu` (#96), and the save button needs its `onSnapshot` handler: the
`flame.quickExport` fallback it once had named a command nobody registered.

_(`TouchHUD.tsx:136-139` (`onUndo`), `:153-156` (`onRedo`);
`TabletInspectorDeck.tsx:195-197` (`onUndo`), `:211-213` (`onRedo`);
`TouchControlSurface.tsx:607-608` (`onMutate`), `:620-621` (`onRandomize`).)_

### REQ-TL-024 — Popovers dismiss on an outside tap

**When** the HUD title tooltip or the More menu is open, a full-viewport
backdrop shall be rendered beneath it, and tapping that backdrop shall close the
popover — a touch layout has no hover-out to rely on.

_(`TouchHUD.tsx:73-79` (`popoverBackdrop`); `TouchSurface.module.css:213-219` (`.popoverBackdrop`) fixes the
backdrop at `z-index: 41`, below the popovers' 60 and above the rail's 40.)_

### REQ-TL-025 — The control surface owns its tab, and honours a new `initialTab`

The shared touch control surface shall keep its own active tab, initialised from
`initialTab` (defaulting to `variations`), and **when** `initialTab` changes to a
defined value it shall adopt that tab. **Where** a `tab` accessor is passed (the
editor rail passes one), that accessor owns the tab instead.

_(`TouchControlSurface.tsx:71-78` (`TouchTab`), `:80-83` (`controlled`); guarded by `TouchSurface.test.tsx:276-306` "renders transform pills, tabs, and switches views"
for the tab switch, though not for the `initialTab` effect.)_

### REQ-TL-026 — Variation previews render only near the viewport

**While** the Variations tab is showing, each gallery tile shall mount its
`VariationPreview` only once a shared `IntersectionObserver` with a 200 px
`rootMargin` reports it near the viewport, and all previews shall render inside a
`ComputeGate` capped at `COMPUTE_GATE_CAPACITY` — so a 36-tile carousel on a
phone never asks the GPU for 36 simultaneous renders.

_(`TouchControlSurface.tsx:93-99` (`HTMLDivElement`), `:155-161` (`galleryVariationTypes`), `:352-401` (`ComputeGate`).)_

### REQ-TL-027 — Tapping a tile adds; tapping an active tile does nothing

**When** a gallery tile whose variation is not present on the current transform
is tapped, the surface shall dispatch `flame.addVariation` for that transform;
**if** the variation is already active, **then** the tap shall be a no-op rather
than adding a duplicate.

_(`TouchControlSurface.tsx:148-153` (`isVariationActive`), `:371-379` (`active`).)_

### REQ-TL-028 — The transform strip cannot delete the last transform

The transform strip shall list every transform as a `T<n>` pill with the active
one marked `aria-pressed`, shall always offer Add Transform, and shall offer
Delete Transform **only where** more than one transform exists.

_(`TouchControlSurface.tsx:171-216` (`transformNav`); the delete button is wrapped in
`<Show when={transformIds().length > 1}>` at `:202`.)_

### REQ-TL-029 — The weight slider writes through a command

**When** a variation's weight slider is dragged, the surface shall dispatch
`flame.setVariationWeight` with the transform id, variation id and the numeric
value, over the range −1 … 2 in steps of 0.02.

_(`TouchControlSurface.tsx:290-303` (`input`); guarded by `TouchSurface.test.tsx:333-351` "dispatches flame.setVariationWeight when variation slider changes",
which asserts the resulting descriptor value.)_

### REQ-TL-030 — Shape edits all route through one affine command

**When** the affine grid is dragged, a scrub field is changed, or Reset Shape is
tapped, the surface shall dispatch `flame.setTransformAffine` for the current
transform with slot `'pre'` and origin `'grid'` — the scrub path recomposing the
full affine from the decomposed controls so an edit to one control cannot drop
the others.

_(`TouchControlSurface.tsx:437-503` (`shape`); recomposition at `:497-507` (`nextControls`).)_

### REQ-TL-031 — The colour tab offers a fixed hue-spread palette strip

The Colour tab shall present exactly 14 palette swatches, chosen at module load
by bucketing the chromatic default palettes into 14 hue buckets and taking the
first palette in each — falling back to the remaining chromatic palettes if
fewer than 14 buckets are occupied — plus sliders for the transform's colour
coordinate and colour speed.

_(`TouchControlSurface.tsx:44-62` (`TOUCH_PALETTES`), `:534-591` (`colour`).)_

### REQ-TL-032 — Wheel scrolls the rails horizontally

**When** a wheel event reaches a horizontal rail (the view-controls strip or the
variation carousel), the helper shall add the dominant axis delta to
`scrollLeft` and call `preventDefault()`, so a vertical trackpad or mouse wheel
pans the strip instead of scrolling the page.

_(`createHorizontalScrollDrag.ts:38-46` (`handleWheel`), wired at `ViewControls.tsx:79` (`createHorizontalScrollDrag`) and
`TouchControlSurface.tsx:98-100` (`createHorizontalScrollDrag`); guarded by
`createHorizontalScrollDrag.test.ts:6-32` "translates vertical wheel scrolling to horizontal scrollLeft".)_

### REQ-TL-033 — Touch pointers are left to the browser

**If** a `pointerdown` reports `pointerType === 'touch'`, **then** the drag
helper shall return immediately, leaving native touch scrolling and its momentum
intact — the helper exists for mice, not fingers.

_(`createHorizontalScrollDrag.ts:57` (`pointerType`); guarded by
`createHorizontalScrollDrag.test.ts:111-137` "ignores touch pointers to preserve native mobile gesture handling".)_

### REQ-TL-034 — A drag never fires the tile underneath it

**When** a primary-button pointer moves more than 4 px from its press point, the
helper shall enter drag mode, capture the pointer, pan the rail, and swallow the
subsequent `click` in the capture phase for a further 60 ms — so dragging past a
variation tile does not add that variation. A press that never exceeds the
threshold shall let its click through untouched.

_(`createHorizontalScrollDrag.ts:70-118` (`handlePointerMove`); guarded by
`createHorizontalScrollDrag.test.ts:34-110` "translates mouse drag to horizontal scrollLeft and suppresses click".)_

### REQ-TL-035 — Inputs inside a rail keep their own gestures

**If** a wheel or pointer press lands on an `input`, `select`, `textarea`,
`contenteditable` element, or anything inside `[data-step]` /
`[data-prevent-horizontal-scroll]`, **then** the helper shall not intercept it —
so a range slider inside the rail still drags as a slider.

_(`createHorizontalScrollDrag.ts:24-35` (`isOverInteractiveInput`), checked at `:39` (`isOverInteractiveInput`) and `:61` (`isOverInteractiveInput`); guarded by
`createHorizontalScrollDrag.test.ts:138-192` "bypasses wheel scrolling and drag when event occurs over interactive input".)_

### REQ-TL-036 — The drag helper leaves nothing behind

**When** the owning component is disposed, the helper shall remove all six
listeners it added (`wheel`, `pointerdown`, `pointermove`, `pointerup`,
`pointercancel`, and the capture-phase `click`) and strip the dragging class
from the element.

_(`createHorizontalScrollDrag.ts:120-137` (`passive`).)_

### REQ-TL-037 — Escape closes the tools drawer, and only while it is open

**While** the Advanced Tools drawer is open, a window-level `keydown` listener
shall close it on `Escape`; that listener shall be registered only while the
drawer is open and removed as soon as it closes or the component is disposed.

_(`AdvancedToolsDrawer.tsx:20-31` (`createEffect`) — the effect returns early on `!props.open`,
so `onCleanup` runs the removal on the transition to closed. Guarded by
`TouchSurface.test.tsx:279-285` "closes on Escape key press when open".)_

### REQ-TL-038 — Desktop-only tools switch the layout before they open

**When** the drawer's Breeding, Audio Reactive, Sonification or Timeline card is
tapped **while** `isTouchLayout()` holds, the workspace shall first set the
preference to `'desktop'` and raise a timed toast naming the reason, then open
the requested tool — because none of those panels have a touch layout.

> **Known deviation:** `packages/app/src/components/TouchSurface/AdvancedToolsDrawer.tsx:35-140` (`tools`)
> — the drawer's `tools()` list contains gallery, switch-desktop, custom-variations, art-director,
> arena-clash, genetics-breeding, audio-reactive, timeline-animation and
> high-res-export. There is **no Sonification card**, and the drawer takes no
> handler for one. The Sonification half of this requirement therefore
> describes a path a user cannot take today. Tracked in `docs/agent/BUGS.md`.

_(`MainWorkspace.tsx:3708-3733` (`onBreed`); the "Switch to Desktop Layout" card itself at
`:3699-3707` (`onSwitchToDesktop`). `TouchSurface.test.tsx:216-252` "renders cards and dispatches actions when open" asserts only that the callbacks
fire — the preference write and toast live in `MainWorkspace`. The switch to the
desktop layout and the panel it opens are covered for Audio Reactive and Breeding by
`tests/workspace-panels.ci.spec.ts`; the Timeline card and the toast by nothing.)_

### REQ-TL-051 — The tools drawer opens the custom variations

**When** the drawer's Custom Variations card is tapped, the workspace shall open
the Custom Variation Editor over the touch layout, without a switch to the
desktop one: the editor lists the saved variations and writes new ones, and a
variation chosen there joins the flame as it does from the sidebar. **Where**
the flame is 3D, which takes no custom variation, the card shall not be there.

_(`MainWorkspace.tsx:3694` (`onCustomVariations`); guarded by
`TouchSurface.test.tsx:258` "opens the custom variations, where the flame can take one".)_

### REQ-TL-050 — A sidebar tool is on screen once it opens

**When** a person opens the flame gallery (Blend, Morph, Breed, Evolve, Diff),
Audio Reactive, Sonification or the Flame Randomizer, from the toolbar or the
tools drawer, the desktop sidebar shall show that panel, whatever covered it: the
other panels and an open diff shall close, a hidden sidebar shall open, and one
slid away on a narrow window shall slide back in. A tap on the canvas slides it
away there; a click on the bottom bar, which lies over the canvas, shall not.
There, too, nothing shall lie over the panel: the sidebar ends where the bottom
bar begins (in a browser with CSS anchor positioning), the floating buttons lie
under it while it is in, and held upright the orientation gizmo of a 3D flame is
off as long.

_(`stores/workspaceLayoutStore.ts:294` (`revealPanel`). Guarded by
`workspaceLayoutStore.test.ts:347` "puts %s on screen whatever covered it, and closes the other panels",
`CanvasViewport.wiring.test.tsx:185` "is not a click on the bottom bar, which lies over it",
`:200` "is not a click on a bar button that takes itself away",
and in CI by `workspace-panels.ci.spec.ts:95` "the Audio menu and Blend bring a hidden sidebar back",
`:125` "the Audio menu and Blend close a diff",
`:184` "slides the sidebar back in",
`:191` "the toolbar leaves an open sidebar alone, the canvas slides it away",
`:212` "lie over the bottom bar, and under the sidebar while it is in" and
`:289` "nothing lies over the panel, from its close button to its last control".)_

### REQ-TL-039 — The app menu switches layouts in both directions

**Where** the app menu is shown, its first entry shall write the opposite
preference to the current layout — "Switch to Touch Studio" writing `'touch'`
from the desktop pill, "Switch to Desktop Layout" writing `'desktop'` from the
touch layout's tools drawer — and shall close the menu in the same click.

_(`SoftwareVersion.tsx:95-110` (`renderMenuItems`); the writer prefers the injected
`setTouchLayoutPreference` prop and falls back to the module setter at `:46-80` (`setTouchPref`).
The touch direction is `AdvancedToolsDrawer.tsx:49-61` (`onSwitchToDesktop`), wired to
`setTouchLayoutPreference('desktop')` at `MainWorkspace.tsx:3699-3700` (`onSwitchToDesktop`).
Guarded by `SoftwareVersion.test.tsx:61-65` (`fireEvent`) and `TouchSurface.test.tsx:247-248`
(`onSwitchToDesktop`). SoftwareVersion's touch hamburger, which this requirement named until
2026-09-25, was removed then: every touch layout hid it through `hideTrigger`, so it never
rendered.)_

### REQ-TL-048 — The version menu has the keys of a menu

**When** the menu behind the desktop version pill opens, its first item shall take the
focus. **While** the focus is in it, Down and Up shall move to the next and the previous
item, round both ends, Home and End to the first and the last, and Space shall choose the
item in focus, as Enter does, each once however long it is held; the editor, its 3D camera
included, shall act on none of these keys. **When** Escape or Tab closes the menu, or an
item is chosen, the pill shall have the focus back, before the item acts, so a dialog the
item opens can take it.

_(`SoftwareVersion.tsx:63-75` (`onMenuKeyDown`), `utils/menuKeys.ts:24` (`handleMenuKey`),
`lib/WheelZoomCamera3D.tsx:55` (`keyBelongsToTarget`). Guarded by
`SoftwareVersion.test.tsx:147` "the version menu from the keyboard" and
`lib/keyBelongsToTarget.test.ts:29` "yields to an item of an open menu".)_

### REQ-TL-049 — An animated flame can be paused on a touch layout

**While** the flame has an animation that is switched on, the phone's top bar
and the tablet inspector's header shall offer one button that pauses it and
plays it again; without one, or with it switched off, neither shall show the
button. **While** a video renders it shall pause playback but not start it.
On the phone it sits under the pill, where a 320 px screen still has
room for it, and gives way while the More list or the title tooltip is open.

_(`PlaybackButton.tsx:9-40` (`PlaybackButton`, `animationExportRunning`), mounted by `TouchHUD.tsx` and
`TabletInspectorDeck.tsx`. Guarded by `PlaybackButton.test.tsx`.)_

### REQ-TL-040 — The phone's More menu records, and says when it is recording

**Where** the editor uses the rail layout (a phone, or a tablet narrower than
the deck), More shall offer Record while no take runs, and Stop and save,
which saves the take to Recordings, while a take a person started runs; the
More button shall show a recording dot and read "More, recording" for as long.
Record and Stop shall be the same start and stop the dock uses
(`recorder/personTake.ts`). **While** an agent's take runs, More shall offer
neither.

_(`useWorkspaceTake.tsx:109` (`recorderItem`), `moreMenuItems.ts:116`
(`recorderItem`), `TouchHUD.tsx:170` (`personTakeRunning`). Guarded by
`useWorkspaceTake.test.tsx:121` "offers Record, then Stop and save while the take
runs", `:140` "offers nothing while an agent takes the recorder",
`moreMenuItems.test.ts:126` "puts the recorder row right after Save for later,
and nothing when it has none" and `TouchHUD.test.tsx:59` "marks More while a
take a person started records, since its Stop is there".)_

### REQ-TL-041 — The tablet deck shows the recorder only when asked, and always during a take

**Where** the editor uses the deck layout, the recorder dock shall be hidden
until More's Show recorder, on its own preference (`recorder/deck-visible`,
off by default, apart from the desktop's `recorder/visible`), and Hide recorder
and the dock's own hide button shall write that preference only. **While** a
take runs, the dock shall stay up whatever the preference says, so its Stop is
on screen, show mode aside, which hides every control until it ends; **while** an agent's take runs, it shall stay down, as the desktop
bottom bar's does. The dock sits in the canvas's bottom leading corner, beside
the navigation rail.

_(`WorkspaceRecorderDock.tsx:80` (`DeckRecorder`), `recorderUi.ts:60`
(`deck-visible`). Guarded by `useWorkspaceTake.test.tsx:171` "shows and hides
the recorder on its own preference", `:293` "is hidden until shown, and up
while a take runs whatever the choice", `:307` "hides to its own preference,
not the desktop one" and `:316` "stays down while an agent records".)_

### REQ-TL-042 — A take behind Home or the Arcade keeps a Stop on screen

**While** a take a person started records and Home or the Arcade hub covers
the editor, in any layout, a Recording chip with Stop and save shall show over
it, saving the take as the editor does; on the editor itself it shall not show.

_(`TakeRunningChip.tsx:18` (`personTakeRunning`), mounted at `App.tsx:441`
(`TakeRunningChip`). Guarded by `useWorkspaceTake.test.tsx:333` "shows only
while a person records behind them, and stops the take" and `:348` "stays off
the editor itself".)_

### REQ-TL-043 — The editor behind Home, the Arcade or a duel takes no focus

**While** Home, the Arcade hub or a duel's stage covers the editor, in any
layout, no control of the editor underneath shall be reachable with Tab or
announced by a screen reader; when the editor is shown again, every control
shall be where it was, with its state. On the desktop that is the sidebar, the
floating actions, the version pill, the stats panel and the canvas with the
timeline and the recorder dock beside it. The navigation rail stays beside Home
and the hub (REQ-TL-044) and counts as covered under a duel only. **When** a
duel's stage steps aside for the sidebar, the editor behind it shall be in use
again: the raised sidebar on the desktop, the touch controls where there is no
sidebar. The recorder's Stop over a page (REQ-TL-042), toasts and dialogs are
not part of the editor's layout and stay reachable.

_(`editorCover.ts:21` (`pageOverEditor`) on `WorkspaceSidebar.tsx:200`
(`pageOverEditor`), `FloatingActions.tsx:208` (`pageOverEditor`),
`SoftwareVersion.tsx:270` (`pageOverEditor`), `DebugPanel.tsx:32`
(`pageOverEditor`), `CanvasViewport.tsx:279` (`pageOverEditor`), whose subtree
holds the bottom bar with the timeline, `EditorRail.tsx:297` (`pageOverEditor`),
`TouchHUD.tsx:87` (`pageOverEditor`) and `TabletInspectorDeck.tsx:150`
(`pageOverEditor`), and `editorCover.ts:12` (`duelFillsScreen`) on
`NavRail.tsx:53` (`duelFillsScreen`). Guarded by `editorCover.test.ts:49` "is a
duel too, until its stage steps aside for the sidebar",
`WorkspaceSidebar.covered.test.tsx:91` "is inert while a page covers the
editor", `FloatingActions.test.tsx:207` "leaves the tab order while a page
covers the editor", `SoftwareVersion.test.tsx:385` "takes the pill out of the
tab order while a page covers it" and `:375` "takes the stats panel out of the
tab order with it", `NavRail.test.tsx:108` "stays live beside Home and the hub,
and leaves the tab order under a duel" and, for the touch layouts,
`EditorRail.test.tsx:471` "leaves the tab order while a destination covers
it".)_

### REQ-TL-044 — On the deck layout, the Arcade hub leaves the navigation rail on screen

**Where** the editor uses the deck layout, the Arcade hub shall start where the
navigation rail ends, as Home does, so Create, Library, More and Settings stay
on screen and take a tap while the hub is up, and the hub's pinned back button
shall sit beside the rail, not over it. The rail's More list shall open over the
hub, and what the list opens in the editor, the advanced tools and the recorder,
shall take the viewer there, from Home as well. The rail shall mark neither
destination as the current one, since the hub is neither. On every other layout
the hub shall cover the whole screen, as before.

_(`ArcadeHub.tsx:98` (`deckFits`), `ArcadeHub.module.css:37,41` (`.deck`) beside
`HomeTab.module.css:169` (`.deck`), `ArcadeHub.module.css:7` (`z-index`) under
`NavRail.module.css:76` (`z-index`), `destinations.ts:36` (`shellDestination`),
`moreMenuItems.ts:79` (`onOpenDrawer`) and `useWorkspaceTake.tsx:136`
(`setActiveTab`). Guarded by `ArcadeHub.deck.test.tsx:25` "leaves the rail
uncovered on the deck layout only", `ArcadeHub.module.test.ts:15` "starts after
the navigation rail, as Home does", `:23` "stays under the rail's More list, as
Home does", `:37` "moves its pinned back button off the rail too",
`NavRail.test.tsx:85` "marks no destination in the Arcade, and Create leads out
of it", `moreMenuItems.test.ts:61` "opens the advanced tools in the editor,
whichever page is in front" and `useWorkspaceTake.test.tsx:183` "shows the
recorder in the editor, whichever page is in front".)_

### REQ-TL-045 — Home's way back to the editor sits above the floating shell bar

**Where** the shell bar floats over the bottom of Home (a touch layout without
the deck's navigation rail) and Home's section rail is a column, the rail's
last button, Back to the editor, shall sit above the bar, clear of it by what
the page's own scroll clears it by, so a tap on it reaches it. On a phone the
section rail is a row along the top and keeps its padding.

_(`HomeTab.module.css:185` (`.rail`), for `HomeTab.tsx:733` "Back to the
editor". Guarded by `HomeTab.module.test.ts:25` "clears the bar by what the
page clears it by, where the rail is a column".)_

### REQ-TL-046 — On a phone, Home's way back to the editor stays in view

**Where** Home's section rail is a row along the top of a phone, only the
sections shall scroll sideways; Back to the editor shall stay at the row's
end, in view without scrolling the row, at 320, 360, 390 and 412 px. A
vertical swipe that starts on the sections shall still scroll the page.
Where the rail is a column, its layout shall be as before.

_(`HomeTab.tsx:712` (`railLinks`), `HomeTab.module.css:419` (`.rail-links`)
and `:442` (`.rail-back`). Guarded by `HomeTab.module.test.ts:47` "scrolls
the sections, not the row that holds Back to the editor", `:53` "leaves Back
to the editor out of the box that scrolls" and `:62` "keeps the column
layout as it was where the rail is a column".)_

### REQ-TL-047 — A vertical swipe that starts on a slider scrolls, and sets nothing

**While** a touch or a pen is down on a slider, the slider shall hold the
value the finger landed on from its owner until the finger taps or drags: a
second input event shall apply that value and every one after it, a lift (or
a change event where no lift comes) shall apply the held value once, and a
cancel, sent when the browser takes the swipe as a scroll of the page or
panel, shall drop the held value and put the thumb back, so the flame, the
undo history, a running take and the timeline hear nothing. The shared
slider shall apply a tap before it commits its undo preview. A mouse and the
keyboard shall apply at once. Under a coarse pointer the shared slider shall
take `touch-action: pan-y`, so the swipe scrolls.

_(`rangeTouchHold.ts:27` (`createRangeTouchHold`), used by `Slider.tsx:43`
(`touchHold`) and `TouchControlSurface.tsx:128` (`colourHold`), `:136`
(`speedHold`) and `:275` (`weightHold`); `touch-action: pan-y` at
`Slider.module.css:207` (`.slider`). Guarded by `rangeTouchHold.test.ts:35`
"reaches the owner with nothing when it lands and scrolls away", `:45`
"applies a tap once, when the finger lifts", `:55` "applies a tap on change
when no lift arrives", `:64` "applies a drag from its second event on", `:74`
"keeps what a released drag set when the pointer is cancelled later", `:85`
"applies a mouse at once", `:94` "applies the keyboard without a pointer",
and `Slider.touch.test.tsx:56` "leaves the flame and the undo history alone
after a cancelled landing" and `:66` "sets the value of a tap as one undo
step".)_

---

## Coverage gaps

No assertion anywhere goes red if these are violated. They are listed so the
gap is a work item rather than a silent claim of coverage.

**No test at all** (the file under test has no test file, and the e2e specs that
open the editor at a phone's size, `tests/workspace-touch.ci.spec.ts` and
`tests/workspace-panels.ci.spec.ts` among them, do not reach it):

REQ-TL-004, REQ-TL-010, REQ-TL-011, REQ-TL-012, REQ-TL-013, REQ-TL-014,
REQ-TL-015, REQ-TL-018, REQ-TL-019, REQ-TL-023, REQ-TL-024, REQ-TL-026,
REQ-TL-027, REQ-TL-030, REQ-TL-031, REQ-TL-036.

The superseded requirements (REQ-TL-002, 003, 006, 007, 016, 017, 020, 021 and 022) are left out. REQ-TL-009 is covered since #90:
`workspaceLayoutStore.test.ts:278` "creates its module-level memos inside a root, so Solid does not warn".

**Partially covered** — a test names the surface but no assertion covers the
requirement's substance:

- **REQ-TL-001** — `workspaceLayoutStore.test.ts:102-108` "keeps the width rules for a fine pointer"
  asserts the 1024 / 1025 edge but not the 679 / 680 one.
- **REQ-TL-038** — the layout switch and the panel are covered for Audio
  Reactive and Breeding; the Timeline card and the toast are not.
- **REQ-TL-025** — the tab switch is covered; the `initialTab` `createEffect`
  (`TouchControlSurface.tsx:74-78`) is not.
- **REQ-TL-028** — the `T1` pill is asserted; Add Transform and the
  single-transform delete guard are not.

**Highest-value additions**, in order: a Playwright spec that loads the
workspace at 390 / 720 / 1200 px and asserts which chrome mounts (would guard
REQ-TL-011 … REQ-TL-015, and catch a grid regression like the fixed
REQ-TL-016 deviation, which no unit test can see); a `classifyLayout` case at
679 and 680 px (REQ-TL-001); and a disposal test for
`createHorizontalScrollDrag` (REQ-TL-036).
