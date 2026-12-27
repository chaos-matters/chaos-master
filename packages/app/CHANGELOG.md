# Changelog

What's new in Lumen Apeiron. Concise highlights for each release; the full
developer history lives in `dev.changelog.md`.

## [0.9.17] - 2026-12-27

### Added

- **Flame atlas.** Open Flame atlas from the menu, or visit `/flame-atlas`, to
  explore five 3D flame worlds (Sol, Verdant, Ember, Tide and Irchiinnuss) on a
  fullscreen page of their own. The selected world renders live while the
  camera flies between them; drag to orbit, scroll or pinch to zoom, use the
  arrow keys and `+` / `-` when focused, start a guided passage through all
  five, go fullscreen, open world details to inspect its variations, isolate a
  world or keep discoveries on your device. Leaving the editor for it asks
  first at a full Recents or while a take is recording.
- **Play and pause on phones and tablets.** While an animated flame is open, a
  round button under the phone's top bar and in the tablet inspector's header
  pauses and resumes playback. During a video render it can stop playback but
  not start it.
- **Analytics choice on the web.** In the EU, the EEA, the UK, Switzerland and
  wherever we can't tell where you are, a strip at the foot of the window asks
  before Google Analytics starts, with No and Yes buttons and a link to the
  privacy notice. No Google Analytics script or cookie loads before a yes, and
  saying no clears existing Google Analytics cookies. Your choice is shared
  with about.lumenapeiron.com for up to six months, and every web visitor can
  change it at any time under **Google Analytics** in Settings. The phone apps
  contain no analytics.

### Changed

- **Short links last two years.** Shortened share links now stay open for two
  years instead of 60 days, and the share dialog notes the two-year lifetime.
  An ended short link shows its own message ("This short link has expired.").
- **Inter served from the app itself.** The interface font loads from the app's
  own files, with the Latin subset preloaded, instead of fetching stylesheets
  and fonts from Google Fonts.
- **Faster colour and audio-reactive redraws.** Changing exposure, vibrancy,
  the palette or music modulation on those controls no longer re-runs the
  density filter over unchanged points, and the audio brightness limiter only
  reads back once a frame has stood still instead of on every music update.

### Fixed

- **One Undo after loading a flame brings back its animation.** Loading a flame
  from the gallery, a file or drop, Home, the welcome screen, New Flame,
  Migration, the logo generator, a 2D/3D switch, the ancestry tree, the
  population simulator or a shared link that finishes loading after the editor
  opens now restores the previous flame together with its animation tracks and
  timeline settings on a single Undo, and Redo restores the loaded flame and
  its animation. Applying a flame from the ancestry tree or the population
  simulator also starts without the previous flame's animation playing over it,
  and recorded sessions capture that Undo with the timeline it restores.
- **Every sidebar tool opens on screen.** Opening Blend, Morph, Breed, Evolve,
  Diff, Audio Reactive or Sonification now opens or slides in a hidden sidebar
  and closes any open comparison view so the tool is visible right away, on
  phones from the tools drawer too. On narrow windows, tapping the bottom bar
  no longer slides the sidebar shut, the sidebar stops above the bottom bar so
  its bottom rows stay reachable, the floating actions sit behind an open
  sidebar instead of over its close button, and the 3D orientation gizmo hides
  while a portrait sidebar covers the canvas.
- **One Undo takes back a view reset.** Resetting the camera with the zoom
  readout or `Ctrl+0` used to split zoom and position into two steps; one Undo
  now restores both.
- **Animations pause whichever way Render Flame opens.** Opening the export
  dialog from a phone, a tablet or `Ctrl+E` now pauses a playing animation, and
  starting a render pauses it again if playback was resumed behind the dialog.
- **Ancestry tree lets you load the flame you picked.** Clicking another flame
  in the tree used to lock **Load selected** as if it were already open. It is
  now disabled only for the flame currently open in the editor.
- **Gallery tile names keep their room.** On narrow tiles, a long description
  no longer squeezes out the flame's name; the description takes what the name
  leaves.
- **Custom variation buttons work without a mouse.** The action buttons on a
  saved custom variation row now appear on touch screens and when keyboard
  focus enters the row, with app icons for Duplicate and Delete instead of text
  symbols.
- **Hovering a gallery partner leaves the open flame alone.** Previewing a
  partner in Blend, Morph or Breed draws over the canvas instead of writing
  into the flame: flying the 3D camera with keys while hovering a Breed tile
  ends the preview and keeps the move, and hovered Breed children show without
  the open flame's final transform.
- **The welcome card fits on desktop windows.** On wide windows with a mouse,
  the card now grows tall enough to keep its bottom row, Support and the
  version number in view.
- **Interrupted pinches no longer jump.** When a notification or app switch
  cancels a two-finger pinch, the next pinch starts cleanly instead of jumping
  from the previous finger distance.

## [0.9.16] - 2026-12-25

### Added

- **Recording on phones and tablets.** On a phone, More has Record, and Stop
  and save while a take runs; the More button shows a dot meanwhile. On a
  tablet with the side deck, More shows and hides the recorder, library and
  replay included. A take that runs behind Home or the Arcade keeps a Stop on
  screen.
- **A comfort setting for music.** Subtle, Standard and Intense in the audio
  panel set how fast music may move the brightness, the colours and the zoom;
  Subtle holds the zoom still. All three also limit how far music can flash
  the whole picture, in the editor and in videos. Subtle is the default when
  your system asks for reduced motion.
- **Demo tracks in the audio panel.** With no track loaded, Ember Drift and
  Cyber Pulse load with one click.
- **Videos of the music alone.** With a track loaded, Render Flame opens its
  Animation tab without any keyframes, and the video is as long as the track.
  A Sound row names the track and says when it is cut or looped, or that this
  browser can't add sound.
- **Show mode.** Press H, or the crossed-out eye in the audio panel, the
  floating actions, the phone's top bar or the tablet's rail, and only the
  flame stays on screen, music still playing. H, Esc or the button in the
  corner brings everything back as it was, and so does Back in the Android
  app.

### Changed

- **Music moves the flame you made.** Exposure and zoom rows multiply the
  flame's own value instead of replacing it, so one wiring suits a dark flame
  and a bright one. The band levels span their whole range, and beats and
  onsets follow the music more closely. Recordings with older wiring keep the
  brightness and zoom range they were saved with.
- **The wiring travels with the flame.** Share links and Recents keep the
  audio wiring you made. A link opens with the music off.
- **A readable light theme.** Captions, units and hints are readable in both
  themes, the panels and dialogs that were dark on dark follow the light one,
  and errors are red.
- **Bigger touch targets.** On touch screens more controls get at least
  44 px: on Home, in the Arcade hub, the Flame Gallery, the Benchmark Lab and
  the explorer, plus sliders and the close button of dialogs. A swipe that
  starts on a slider scrolls the page and leaves the slider alone.

### Fixed

- **Leaving never loses a take.** Opening the explorer or the Benchmark Lab
  while you record asks first, and leaving saves the take to Recordings. A
  reload or a closed tab asks too, where the browser can, and if the page
  goes anyway, or crashes, the take is in Recordings the next time you open
  the editor.
- **Replays end on the flame you saw.** Randomize and Mutate from the phone,
  the tablet or an agent, a change cut short by an edit, and flames loaded in
  Art Director or Arena play back as they were. The video of a 3D take has
  the editor's brightness and horizon.
- **A video render leaves your flame alone.** Its frames no longer reach the
  open flame, Recents or undo, and an edit you make during the render stays.
- **Videos keep their sound in Chrome for Linux.** It has no AAC encoder, so
  a video rendered with a track came out silent; there the sound goes in as
  Opus. The sound ends with the video, Stop & Save included.
- **The microphone stops when you do.** Switching to a file or closing the
  panel could leave it on.
- **Copy buttons say what happened.** They say Copied only when the text is
  on the clipboard, and hand you the text when the browser refuses. Escape
  closes only the dialog on top.
- **Things that failed without a word now say so.** A flame with a damaged
  animation opens without it, in a backup import too; a replay names the
  steps it skipped and the audio file it needs; a window that didn't load
  asks you to try again or reload; Save PNG in the explorer says when it
  can't save.
- **More files open when you drop them on the editor.** `.flame` files do, as
  in Load Flame, and so does a `.json` that holds a flame.
- **Back to the editor stays in view on phones.** On Home it sat past the
  right edge of the screen.
- **Tunnel, Flora and Apollony draw on every graphics card.** Flora drew
  almost nothing on some.
- **Share cards and links.** A dollar sign in a flame's name survives in the
  preview, sharing a flame again brings back a card text that had expired, and
  a finished background video plays in its export card.
- **Home, the Arcade and duels cover the editor for the keyboard too.** Tab
  stays on the page you see, and the hidden canvas stops drawing. Home no
  longer freezes when reduce motion is on.
- **A sound that fails no longer costs the video.** The video is saved
  without it, and the export says so.
- **The Arcade.** A take recorded in Beats is filed under Beats, a reroll in
  the Arena brings a different opponent each time, and both scores stay on
  screen when a duel ends.
- **The version menu works from the keyboard,** with the arrow keys, Home,
  End and Escape.
- **Many small ones.** The first flame shows sooner, the orientation gizmo
  turns the short way, the export progress keeps off the tablet's side deck,
  a cleared timeline box keeps its value, a replay follows an undo made right
  after Record, removing the palette after Mutate keeps the new flame's
  colours on phones and tablets, the audio panel names its track, and Android
  shows icons where it drew emoji.

## [0.9.15] - 2026-12-10

### Security

- **Updated libraries.** DOMPurify, which cleans the HTML of the tutorials
  and formulas before the app shows it, moves to 3.5.1 to fix two advisories
  GitHub reported against it. Solid moves to 1.9.20, its latest 1.x release.
  The tools that lint the code and build the mobile app move to releases
  that fix the advisories reported against the libraries they depend on.
  No feature changes.

## [0.9.14] - 2026-11-03

### Security

- **Updated libraries.** DOMPurify, Vite and happy-dom move to releases
  that fix security advisories GitHub reported against them. Solid, Vitest,
  Wrangler and Capacitor move to releases that bring in fixed versions of
  the libraries they depend on. No feature changes.

## [0.9.13] - 2026-10-31

### Added

- **A deep-zoom explorer.** Open Deep zoom from the menu, or visit
  `/explore`, to dive into the Mandelbrot set beside the Julia set of a point
  you drag. Scrub a number field by dragging it sideways, undo and redo, and
  step Back and Forward through the places you jumped to. Drop a picture
  saved from the explorer on the editor and the explorer reopens at that
  place.
- **Glide.** One flame turns into the next instead of cutting to it: live in
  the editor, between the steps of a replay, and in the video a replay
  exports. Teach, Cinema and Beats glide too; only a duel still cuts.
- **Replays for flames nobody recorded.** A finished flame can be rebuilt as
  a plausible run of steps and played back, and the replay says it is a
  reconstruction, not a recording.
- **Beats, Director and Arena are playable.** Beats drives a flame from a
  bundled track, Ember Drift or Cyber Pulse. Director proposes flames,
  explains each one and learns from your Like and Dislike. Arena sets two
  flames against each other with stats drawn from what they are made of,
  choreographs the fight in 2D or 3D and ends on a champion card. Its
  fighters come from the flame gallery and can take C1 to C8 symmetry.
- **Flame Clash, a first look.** `/clash` plays a scripted bout between two
  flames you pick, with strikes, a beam clash and a devour, on a stage of its
  own.
- **Touch layouts, rebuilt.** Phones get a top bar and an editor rail,
  tablets an inspector deck beside the canvas, and gradient stops and the
  colour plane follow a finger or a pen.
- **Glass panels.** In the dark themes, panels float over the artwork as
  frosted glass, and go solid while the canvas is busy presenting every
  frame. The Glass panels setting turns them off.
- **Motion blur in animation exports.** Fast motion blurs across sub-frames
  in exported video, whichever renderer draws it.
- **Documentation, redesigned.** The documentation and help panel has a new
  layout, and About is now Settings and More, with every setting back in it.
- **Leaving asks before it costs you a flame.** At a full Recents, opening
  the explorer or the Benchmark Lab, or dropping a deep-zoom picture, asks
  before the open flame takes the oldest one's place. While an agent's take
  records, leaving or reloading the page asks first too.

### Changed

- **Pan and zoom keep the held frame.** While the timeline holds a frame, a
  2D pan or zoom used to drop the canvas back to the flame without its
  animation. The frame now stays, its palette, transforms and turn
  included, unless the pan or zoom itself is keyframed.

### Fixed

- **Audio modulation no longer rewrites your flame.** After a track played,
  the flame stayed on whatever frame the music stopped on, out of reach of
  undo, and the autosave filed that frame as your work. Modulation now draws
  over the flame and leaves it as you made it.
- **Recents never drops a kept flame without asking.** Opening another flame
  at a full Recents, from a file, a drop or a link, asks before the open one
  takes the oldest one's place, and one restore makes one entry.
- **A flame keeps its timeline.** Backups, saved files and dropped flames
  bring back the timeline the animation was written at, and a new flame
  starts on a fresh one.
- **A PNG saved mid-animation opens again.** Between two keyframes a setting
  could land outside its allowed range, so a PNG exported while paused there
  would not reopen, and an undo there left a flame that no longer shared.
  Every animated frame is now a valid flame.
- **Exports that fail say so.** Animation exports are no longer black on some
  graphics drivers, and a Quick Export that fails gives its reason instead
  of looking like a dead button.
- **A flame that arrives blended no longer crashes the app.**
- **On iPhone, iPad and Safari, the canvas shows the flame you pick from a
  dialog**, instead of the one before it.
- **A 2D flame turns with its camera rotation** every time it appears.
- **In 3D, affine handles follow the pointer.** A small drag used to send a
  handle off the grid, and turning an axis spun it several times round, the
  wrong way.
- **Settings fit a phone.** The Glass panels checkbox fell out of its row
  and onto the next setting's label. It now sits at the row's end, on the
  edge the controls below it share, and the Vary sheet's buttons line up
  with the other sheets.
- **Dragging a slider on an iPhone selects nothing.** A slider or scrub drag
  used to select its label and could raise the iOS callout. Drags now select
  no text anywhere in the app, and fields you type into stay selectable.
- **The timeline stops at the glass sidebar.** With Glass panels on, the
  timeline ran 6 px under the sidebar and its lines showed through the
  glass. It now ends at the sidebar's edge.
- **Deep zoom on an iPhone.** Safari refused to build the explorer's shaders,
  because two values in one of its buffers sat off the 16-byte boundary
  Safari requires and Chrome no longer does, so the picture stayed black.
  They now sit on it. If the picture ever stops, a line under the readouts
  says why.
- **The screen lock holds while an agent drives.** Keys, dialogs, history and
  the view stay locked, keys pressed while the app boots included, and the
  hover preview stays out of saves.
- **Mutate and Breed respect symmetry.** Mutate's chance to remove a
  transform removes one, symmetry copies keep their weights through a
  Mutate, Breed keeps a parent's symmetry, and a 3D mirror survives a change
  of Folds.
- **A custom variation's edit shows on the open canvas**, in 2D and 3D.
- **Three variations render as written:** `yinYang`'s rotation step, `whorl`
  at r = w and `cot`'s denominator. `yinYang` used to apply its Outside
  setting the wrong way round, so a flame saved with it now turns the other
  way. For the old look, set Outside to 1 minus its value: 0 becomes 1.
- **Dialogs and toggles change at the press**, not a frame later, and the
  tour card's arrow points at the centre of its target.
- **Clear settings keeps your custom variations and palettes.** It swept
  them with your preferences, and a saved flame that used one stopped
  rendering it. Data Management now counts them on a line of their own.
- **Home's About, Discord and Source links open in a new tab**, so the
  editor stays where you left it.
- **Agents and the Arena.** Agents keyframe each affine's own terms, a to l in
  3D, and render settings they set stay in range. A duel seat that cannot
  render ends the duel, not the editor, the live score matches the verdict,
  a clash plays its three rounds once, and the auto-save question waits
  while the Arena is open.

## [0.9.11] - 2026-09-04

### Added

- **The agent can look up variations.** It could not before: nothing listed the
  446 registered names, so an agent teaching variations had to find them by
  adding a transform and deleting it again, which spent half a lesson's budget
  before the lesson began.

### Fixed

- **The agent can see the 3D camera.** On a 3D flame the list of animatable
  parameters reported no camera at all, while the camera it should have offered
  was working the whole time.
- **A flame that arrives animated says so.** Opening one of the animated
  gallery pieces and then asking for an animation could be refused for a track
  the agent never placed, with nothing explaining why.
- **The timeline fits what the agent just wrote.** A longer animation ran off
  the right edge of the panel, and Fit is a button nobody could press while the
  editor was locked.
- **A variation's weight reads under its slider again**, instead of against the
  left edge of the tile.
- **Changing a variation says whether it worked.** A partial change reported
  success and did nothing; unknown parameter names are no longer written into
  the flame.

## [0.9.10] - 2026-09-04

### Fixed

- **A development panel is no longer on the page.** A debug readout — frame
  counter, camera numbers, track list — had been drawn over the top-left of
  the canvas on every visit since April, with no way to close it.

## [0.9.9] - 2026-09-04

### Added

- **Lumen Arcade.** Open `/arcade` and hand the editor to an AI agent that
  speaks WebMCP (Chrome 149+ with the WebMCP flag, or an agent extension such
  as Claude in Chrome). The app exposes 33 tools, and the hub gives you a
  prompt card to paste for each mode. **Teach** runs a lesson on the flame you
  have open, seven topics from variations to sonification, narrated step by
  step. **Cinema** turns a sentence into motion: the agent authors keyframes
  for the flame and plays them back, with three presets to start from.
  **Duel** splits the screen: you and the agent edit the same flame against
  a clock, in 2D or 3D, and the winner's flame becomes a shareable card that
  loads straight back into the app. While the agent drives, the workspace is
  locked behind a Stop button, a ring follows every edit, and the steps list
  as they happen. Every session is recorded, so you can replay it, save it,
  or export it as a video. Beats, Arena and Director are on the hub as
  previews.
- **Step recorder.** Record what you do as named steps, then replay it with a
  camera that lands on each control as it changes. Give steps captions and
  hold times, keep a library of recordings, download any of them as
  `.steps.json`, or export the replay as a video of up to five minutes.
  Exported PNGs carry their steps, so dropping one back in brings the
  recording with it.
- **Fractal Classics.** Open eight exact affine constructions—including the
  Sierpiński triangle and carpet, Koch curve, Barnsley fern, Heighway dragon,
  Cantor dust, Sierpiński tetrahedron, and Menger sponge—as editable 2D or 3D
  flames from the Gallery.
- **Community showcase.** Sharing to Discord gains an opt-in, off by default,
  to let Lumen Apeiron feature your flame on Home. Submissions are reviewed
  before they appear.
- **Benchmark Studio.** Open the Lab from the bottom toolbar or visit
  `/benchmarks` to compare the real WebGPU flame pipeline with repeatable,
  paired A/B runs. Choose example, recent, uploaded, or freshly generated
  flames; control the renderer, reconstruction filter, random sequence,
  initialization and workload; then inspect confidence intervals and raw
  samples or export JSON, CSV, and a shareable result card. Variation authors
  can also compare the built-in implementation with validated custom WGSL.
- **Home.** A front page for the app: a curated wall of flames, a row of
  animated pieces, a walkthrough of one flame being built step by step, and
  cards that open the tool each piece shows off. Nothing here is a screenshot —
  every flame renders live on your GPU, and falls back to a captured image when
  it can't. Click a flame to take its camera (drag to pan, scroll or pinch to
  zoom), double-click to open it in the editor. Reach it any time from the
  welcome screen, and reload straight back into it — Home has its own address.
  The Explore cards demonstrate what they describe rather than sitting still:
  the randomizer rolls a flame and steers it, and breeding crosses two flames
  and plays through their children, one for each crossover mode. Escape
  returns you to the editor, and tiles stay lightweight while you scroll.
- **Audio presets that do something.** The wiring presets now drive the
  settings that visibly change the picture, and three of them are built from
  the flame you have loaded — re-weighting its own transforms, variation
  weights and affines, which is what actually makes a fractal move. A
  Randomize button sits with the mappings for a fresh wiring any time.
- **Ancestry as a family tree.** A Pedigree view puts a flame's parents above
  it and its children below, alongside the existing generations view.

### Changed

- **A new mark.** The infinity ribbon gives way to the "Deep C": a heavy arc
  gathering out of scattered ember marks, drawn to stay legible at favicon
  size.
- **Load Flame drop zone.** It now shows when a drag will be accepted, no
  longer flickers as the pointer moves, lists its formats as pills, and tells
  you when a drop arrived with nothing in it instead of failing silently.

### Fixed

- **Audio modulation can no longer corrupt a flame.** Values are held to what
  the flame accepts; a wide mapping used to leave a flame that would collapse
  mid-track and then refuse to breed or export.
- **Importing `.flame` files.** The `sinusoidal` variation was imported as the
  complex sine and rendered a different shape. Re-import affected files.
- **Load Flame with a full Recent list** no longer stalls each time it opens,
  and saving or deleting a recent flame no longer silently drops entries the
  app could not read.
- **The microphone works on the site.** Live mic input for audio-reactive
  flames and sonification was blocked outright on lumenapeiron.com — the
  browser never even asked for permission. It worked locally, which is why it
  went unnoticed.
- **Sonification's drums.** The percussive model was silent on every flame.
- **Sound stops when you close its panel**, unless you ask it to keep playing.
- **Loading a song tells you what it's doing.** The progress bar now reflects
  the real analysis pass instead of sitting at nothing, and a track can be
  played and scrubbed as soon as it decodes — you no longer wait for the whole
  analysis, or have to leave live preview switched on, just to hear it.
- **3D flames keep their tools.** Breeding, evolution, the population
  simulator, ancestry, diff, audio-reactive, sonification and the gallery were
  all hidden whenever a 3D flame was loaded. Breeding a 3D flame also found no
  partners to offer, so picking a second parent did nothing at all.

## [0.9.8] - 2026-07-24

### Added

- **Usage analytics.** Anonymous signals about which features get used. Your
  flames stay yours — share links and flame data are never sent.

### Changed

- **Notifications.** Messages now appear top-right and stack instead of
  replacing each other. Questions, like the auto-save prompt, wait for your
  answer instead of disappearing on their own.

### Fixed

- **iPhone/iPad rendering.** Loading a flame no longer stalls on a blank
  canvas until you touch the camera, and no longer flips between the old and
  new flame while it sharpens. Opening and closing dialogs no longer resets
  the image.

## [0.9.7] - 2026-07-16

### Added

- **Lumen Apeiron.** New name, new home — the app lives at
  [lumenapeiron.com](https://lumenapeiron.com) (about pages at
  about.lumenapeiron.com). Chaos Master lives on as the sub-brand on the
  welcome screen and social cards. Shared links now render proper Open Graph
  cards, and the site ships a real SEO baseline (canonical, meta description,
  sitemap, robots).
- **Audio flames.** Make the flame dance to music: wire frequency bands,
  energy, beats and onsets to any parameter — render settings, affines,
  transform properties, variation weights — with attack/release smoothing.
  Comes with a full-screen node-graph wiring editor (presets, randomize,
  undo/redo, JSON copy/import), waveform scrubbing, mic or file input, and
  audio-synced video export.
- **Sonification.** The reverse direction: the flame's own structure
  generates real-time audio, turning the fractal into an instrument.
- **Flame genetics.** Breed two flames into offspring with five crossover
  modes (including Smart, which pairs transforms by dominant variation);
  evolve lineages generation by generation in the Evolution Chamber; or let
  the autonomous Population Simulator score and evolve whole populations with
  selectable strategies. Every breeding is recorded in a persistent Ancestry
  Tree, and a structural Diff view compares any two flames. The randomizer
  gains a Mutation Lab with fine-grained rate controls.
- **Flame Gallery.** One place to browse everything: search by name, filter
  by variation tags, and pick from curated examples, animations, recents, and
  your own Bred & Evolved flames.
- **Render dialog, animation-aware.** For animated flames the preview shows
  which timeline frame it captured (with a one-click Sync), and the settings
  sliders are labeled with the frame they reflect.

### Changed

- **Cleaner toolbar.** The feature launchers are grouped into Audio and
  Genetics pull-up menus next to Blend/Morph/Gallery, and the bar pans
  horizontally on narrow screens so nothing is out of reach on phones.
- **Population Simulator wears the new brand** — glassy gradient cards,
  brand sliders and chips; the pilot for a broader visual refresh.
- **Export preview matches reality.** The Render Flame preview now renders
  with the same density-estimation filter as the canvas and the export jobs,
  so what you see is what you get.
- **TypeGPU 0.11** under the hood, with camera/IFS NaN hardening.

### Fixed

- Audio mapping sliders track pointer drags instead of only responding to
  clicks.
- Breeding gallery tiles are keyboard-accessible.
- Population Simulator: pause/resume no longer discards a bred generation,
  timers clean up on close, and simulator runs no longer flood the ancestry
  store.
- Ancestry tree re-rooting works when clicking nodes, and recorded flames are
  immutable snapshots (they no longer change when you keep editing).

## [0.9.6] - 2026-07-03

### Added

- **Curve editor: Ctrl+wheel zooms the value axis** around the cursor, for
  precise vertical keyframe moves. The zoomed range sticks, like after a drag.
- **Click a track to select it.** Clicking a lane or its name highlights the
  track, points the curve editor (when open) at it, and aims keyboard inserts
  (I) at it — no need to hunt for a keyframe diamond.

### Changed

- **One-row timeline header.** Zoom −/%/+, Fit, Seek and Curve moved up into
  the header, grouped into labeled clusters (playback, settings, View, Keys)
  with clearer tooltips. The keyframe inspector appears only while a keyframe
  is selected, and the dope sheet sits flush with the header — more height for
  your tracks.

### Fixed

- **The ruler arrowhead and the playhead line can no longer drift apart**
  after resizing or zooming the timeline — both panes stay locked to the same
  scroll offset (clicking Fit was the old workaround). Also fixed diamonds
  sitting off the ruler's frame axis on narrow screens.
- **Transform and color handle drags animate live.** With track-changes (or
  Auto mode) on while viewing a timeline frame, drags used to freeze the
  fractal until ~0.3 s after release; keyframes now record continuously during
  the drag (still one undo step), so the IFS follows your pointer.

## [0.9.5] - 2026-07-02

### Fixed

- **Undo/redo overhaul.** Ctrl+Z now reverts your last action — whatever it
  was. Flame edits and timeline keyframes used to live in two separate
  histories that undid out of order; they now share one chronological order,
  and the toolbar buttons match the shortcuts.
- **Undo covers what it used to miss**: "New transform", "Add variation",
  "Add symmetry" and dice rolls revert correctly; timeline settings (FPS,
  frames, speed, loop style) are undoable; and keyframe undos update the
  rendered flame immediately.
- **One action = one undo step.** Generators, presets, value scrubs, camera
  drags and animation exports no longer flood the history with dozens of
  entries per click or drag.
- **Undo stays inside your flame.** Loading or starting a new flame can no
  longer resurrect the previous flame's keyframes, and Ctrl+Z while typing in
  number/search fields edits the text instead of undoing the app.
- **Palettes and blends are part of your flame now**: applying or removing
  them is undoable, and both survive saving, sharing, and loading.
- **Deleting a custom variation is safe(r)**: the app warns when the current
  flame still uses it, and an Undo toast brings it back.

## [0.9.4] - 2026-07-02

### Added

- **Track changes diamond** on the affine editor and color wheel: while it's
  on, every edit — handle drags, scrubs, typed values, dice rolls — records a
  keyframe at the current frame, including the _first_ one (unlike Auto mode).
  Animating becomes: turn on the diamond, move things, step frames, repeat.
- **New Flame button**: one click resets to a clean 2D/3D starter. Undo brings
  the old flame back, and unsaved work is stashed into Recent flames first.
- **Animate button** in the timeline header jumps straight to the sidebar's
  animation generator — replacing the old one-shot "Gen" randomizer.
- **Your work is never silently lost.** Closing or reloading the tab
  auto-saves unsaved changes (with their animation) to Recent flames, with
  optional periodic auto-save (configurable under Data Management) and a
  one-time save/export reminder.
- **3D variation browser** now shows the same Affine Editor panel as 2D.

### Changed

- **The selected transform always renders on top** — and receives the click —
  even in a stack of overlapping handles.

### Fixed

- Recording keyframes while scrubbing no longer floods the timeline's undo
  history, and Auto/track-changes recording stops once animation mode is off
  (no more invisible "ghost" keyframes).

## [0.9.3] - 2026-06-27

### Added

- **Graceful WebGPU fallback.** If WebGPU is unavailable or the GPU crashes
  mid-session, the app stays usable instead of going blank: previews show a
  clear placeholder with a support link, and the rest of the studio keeps
  working.

### Fixed

- **The variation gallery no longer runs out of GPU memory while scrolling.**
  Live previews are bounded and freed off-screen, cutting a large gallery from
  ~1.6 GB of GPU memory to a few hundred MB and removing the "Out of memory"
  crash (notably on Firefox / Linux / AMD).
- **Firefox gallery layout**: tiles no longer squeeze, collapse, or hide
  behind the scrollbar.
- On a GPU device loss, render loops stop cleanly and the app falls back to
  the usable shell within a few seconds instead of hanging.

## [0.9.2] - 2026-06-26

### Added

- **Share custom variations**: when you share a flame that uses your own math/WGSL variations, the variations now travel inside the link. The recipient's app re-checks the code and shows a live preview before anything is saved, and they can pick which ones to keep.
- **Share a single variation** as its own link — from the Custom Variations list or the new Share button in the variation editor. Opening it shows a preview and a one-click save.
- **Custom marker** on a transform's variations: a small dot flags custom ones, turning red if a flame still references one you've deleted.

### Changed

- Custom variations now show their **name** everywhere — the variation browser, the transform list, and search — instead of an internal id.
- **Brighter custom-variation previews** that match the variation gallery.
- Loops in custom variations must now be **bounded** (a fixed counted `for`); unbounded loops are rejected so a variation can't hang the GPU.
- Custom variations are **left out of flam3 (.flame) XML export** — they have no Apophysis/flam3 equivalent — and you're told when any were omitted.

### Fixed

- **Math Mode tutorial**: equations no longer flash and collapse to a line, and inline math inside tables now renders correctly.

## [0.9.1] - 2026-06-25

### Added

- **Variation documentation**: an in-app reference for every variation — its formula, its parameters (with type and range), and the actual 2D / 3D WGSL — plus IFS and API guides. Open it from the docs pill in the variation browser.
- **Home-page link** to the Chaos Master site from the Help / About panel.

### Changed

- The **Load Flame** dialog now scrolls as one piece — the upload / drop zone is no longer pinned, so the gallery gets more room on phones and tablets.
- Slimmer keyboard-focus outline, tinted to match the app instead of the old chunky purple ring.
- Reordered the transform buttons to **New transform → Add symmetry → Migration**.
- The floating bottom-right controls (Benchmark, Docs, version / About) now sit together on one tidy row.

### Fixed

- The Migration import-warnings list now scrolls instead of overflowing when a file has many warnings.
- The timeline now shows the held frame after you release a scrub, not just the frame number.

## [0.9.0] - 2026-06-20

### Added

- **3D fractal flames** — render, orbit and explore IFS flames in three dimensions.
- **Fly mode**: first-person flight _through_ a 3D flame with WASD / Q / E.
- **Morph** one flame into another along the timeline.
- **Seamless** and **Cycle** loop styles for GIF-style animation without extra keyframes.
- **Smooth keyframes**: Linear, Spline and Constant interpolation, with a **Curve editor**.
- **Smart Animate**: one-click, designed-feeling animation loops.
- **Randomizer gallery**: browse random flames and click to apply, with mutation "breeding".
- **Background exports** that keep running while you edit, at 1K–4K and any aspect ratio.
- New 3D examples, animated presets, and the **Clifford Reverie** flame.

### Changed

- **Much faster rendering**, tunable with the new **Point Batch** setting.
- **Share to Discord** is now bot-protected.

### Fixed

- Sharper, brighter, more reliable variation thumbnails.
- Smoother timeline scrubbing on phones and tablets.
- Many 3D camera, animation and export fixes.

## [0.8.0] - 2026-05-22

### Added

- **Timeline & dope sheet**: keyframe-animate flames over time.
- **Auto-animation generator** for instant smooth loops.
- **Animation export** as image sequences and sprite sheets.
- **Symmetry system** (rotational & dihedral) with keyframable angles.
- **Custom variation editor**: write your own variations in code, with a **LaTeX math mode**.
- **Hardware benchmark** with a shareable result card.
- **Guided in-app tours** for new users.
- One-click **Discord sharing** and **shortened share links**.
- **Adaptive density estimation** for cleaner, smoother flames.

### Changed

- True **HDR highlights** with graceful roll-off.
- Decoupled **exposure** and **contrast** for finer control.

### Fixed

- iOS WebGPU stability and touch support.

## [0.7.0] - 2026-04-10

### Added

- **WebGPU IFS flame generator** core.
- **Affine transform editor** and a **variation selector** with live preview.
- Multiple variations per transform.
- Color modes plus **dark / light themes**.
- **Export to PNG** with the flame embedded in the image.
- **Shareable links** that encode the whole flame in the URL.
- Point-initialization modes (square, disc, Perlin noise).
- In-app changelog viewer.

## [0.6.0] - 2026-02-15

### Changed

- Faster rendering powered by **TypeGPU**.
- Rebuilt the IFS pipeline for scalability.

## [0.5.0] - 2025-12-20

### Added

- Histogram rendering pipeline.
- Quality presets (Low, Medium, High, Ultra).

## [0.4.0] - 2025-11-10

### Added

- Parametric variations.
- Undo / redo history.

## [0.3.0] - 2025-09-25

### Added

- Load a flame by dragging in its PNG.
- Core variation set: linear, sinusoidal, spherical, swirl.

## [0.2.0] - 2025-08-15

### Added

- View controls: zoom, pan, pixel ratio.
- Background color selection.

## [0.1.0] - 2025-07-01

### Added

- First flame generator prototype.
- Basic Solid.js interface.
