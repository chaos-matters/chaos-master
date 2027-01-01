import { createEffect, createSignal, onCleanup, untrack } from 'solid-js'
import { MAX_STEP_SECONDS } from '@/comfort/comfortGovernor'
import { comfortPreset } from '@/comfort/comfortPreference'
import { analyzerFrameRate, createAudioModulator } from './audioModulator'
import type { Accessor } from 'solid-js'
import type { AudioAnalyzer, AudioTargetValue, LiveAudioAnalyzer, } from './audioAnalysis'
import type { AudioMapping } from './audioMappingTypes'

/**
 * Hand this frame's settled mapping values to the render-time overlay, or
 * `undefined` to take the overlay down.
 *
 * Deliberately not a flame writer. Driving the document at 30fps left the
 * authored flame as whatever frame the music stopped on — permanently, and
 * out of undo's reach, because those writes were kept out of history on
 * purpose. Modulation is something the renderer layers on now; the document
 * stays the user's.
 */
type PublishAudioModulation = (values: AudioTargetValue[] | undefined) => void

/** The rate the workspace builds its file analyzer for. */
const FILE_ANALYZER_FPS = 30

/**
 * Audio-reactive effect hook: plays audio through AudioContext and publishes
 * modulation values at 30fps synced to playback time. The values go to a
 * render-time overlay, never to the flame document.
 *
 * Supports two modes:
 * - File mode: when `audioBuffer` is set, decodes and plays the file.
 * - Mic mode: when `liveAnalyzer` is set, reads frames from the mic.
 *
 * Playback control:
 * - `playbackPaused`: suspend/resume AudioContext (keeps it alive)
 * - `seekTarget`: time in seconds to jump to (null = no pending seek)
 * - `onPlaybackTime`: callback for current playback position display
 *
 * Shared analyzer:
 * - `fileAnalyzer`: pre-built analyzer shared with waveform panel
 *
 * Returns whether modulation is running: the overlay is up and moving, so
 * the canvas presents every frame. A paused track leaves its last values up,
 * still, and that is not running.
 *
 * Comfort:
 * - `baselineFlame`: the flame as authored, before the overlay. Every value
 *   passes the comfort governor, and a target's first frame eases in from
 *   its value here rather than cutting to the mapped value.
 */
export function useAudioReactive(
  audioEnabled: Accessor<boolean>,
  audioBuffer: Accessor<AudioBuffer | undefined>,
  audioMapping: Accessor<AudioMapping>,
  onModulation: PublishAudioModulation,
  liveAnalyzer: Accessor<LiveAudioAnalyzer | undefined>,
  audioSource: Accessor<'file' | 'mic'>,
  playbackPaused: Accessor<boolean>,
  seekTarget: Accessor<number | null>,
  onPlaybackTime: (seconds: number) => void,
  fileAnalyzer: Accessor<AudioAnalyzer | undefined>,
  modulationSuspended: Accessor<boolean> = () => false,
  baselineFlame: Accessor<object | undefined> = () => undefined,
): Accessor<boolean> {
  // --- Closure-scope mutable state (persists across effect re-runs) ---
  let audioCtx: AudioContext | undefined
  /** The context's last suspend() or resume(): see closeContext. */
  let transition: Promise<void> | undefined
  let sourceNode: AudioBufferSourceNode | undefined
  let analyzer: AudioAnalyzer | undefined
  let interval: ReturnType<typeof setInterval> | undefined
  let sourceStartTime = 0
  let seekBaseOffset = 0
  let lastSeekTarget: number | null = null
  let paused = false
  const modulator = createAudioModulator(comfortPreset())
  let lastTickTime: number | undefined
  /** The analyzer frame file mode stepped last, counted along the playback clock. */
  let lastAudioFrame: number | undefined
  /** Is an overlay up right now? See publishModulation / dropModulation. */
  let modulationPublished = false
  /** The mic has no transport, so a paused file track cannot hold it still. */
  let micRunning = false
  const [modulating, setModulating] = createSignal(false)

  // ---- helpers ----

  /** Up and moving: published, and not held on a paused file track. */
  function syncModulating() {
    setModulating(modulationPublished && (micRunning || !paused))
  }

  /**
   * Publish this frame's values, unless nothing moved and an overlay is
   * already up to hold the previous ones.
   *
   * With no overlay up, publish regardless: a first frame that happens to
   * settle within the dirty threshold must still raise the overlay while
   * modulation is plainly on.
   */
  function publishModulation(values: AudioTargetValue[], changed: boolean) {
    if (!changed && modulationPublished) return
    modulationPublished = true
    onModulation(values)
    syncModulating()
  }

  /**
   * Take the overlay down, once. Edge-triggered because the reasons to be
   * down — modulation off, nothing left governed, replay owning the
   * document — are all conditions that hold for thousands of ticks, and
   * republishing `undefined` on each of them would rebuild the derived flame
   * every frame for nothing.
   *
   * The modulator starts over with it: the screen now shows the authored
   * flame, so the next overlay has to ease in from that, not resume from
   * values nobody can see any more.
   */
  function dropModulation() {
    if (!modulationPublished) return
    modulationPublished = false
    onModulation(undefined)
    syncModulating()
    modulator.reset()
  }

  /**
   * Publish a stepped frame, or take the overlay down once the modulator
   * governs nothing. With every mapping unwired while audio runs, the
   * targets they drove are still on screen: the modulator governs them home,
   * then keeps each one's comfort window for one window more, off the
   * overlay. The overlay stays up, empty, until that is done. Taken down and
   * reset on arrival, a row brought straight back started a fresh window and
   * could swing a full range on top of the release.
   */
  function settleModulation(values: AudioTargetValue[], changed: boolean) {
    if (modulator.idle()) {
      dropModulation()
      return
    }
    publishModulation(values, changed)
  }

  function stopSource() {
    if (!sourceNode) return
    try {
      sourceNode.stop()
    } catch {
      /* already stopped */
    }
    sourceNode.disconnect()
    sourceNode = undefined
  }

  function createSource(buffer: AudioBuffer, offset: number) {
    if (!audioCtx) return false
    stopSource()
    sourceNode = audioCtx.createBufferSource()
    sourceNode.buffer = buffer
    sourceNode.loop = true
    sourceNode.connect(audioCtx.destination)
    sourceNode.start(0, offset)
    sourceStartTime = audioCtx.currentTime
    seekBaseOffset = offset
    return true
  }

  function fullCleanup() {
    if (interval !== undefined) {
      clearInterval(interval)
      interval = undefined
    }
    stopSource()
    closeContext()
    analyzer = undefined
    modulator.reset()
    lastTickTime = undefined
    lastAudioFrame = undefined
    dropModulation()
  }

  // A preset chosen mid-track applies from the next frame, from where every
  // target is now.
  createEffect(() => {
    modulator.setPreset(comfortPreset())
  })

  // ---- main setup/teardown effect ----

  createEffect(() => {
    const source = audioSource()

    if (source === 'file') {
      // Only the track and the source rebuild the transport. The modulation
      // switch and the analysis are read on every tick instead: rebuilt on
      // them, the context closed while the resume() it had just started was
      // pending (Beats turns audio on 30 ms after loading its track), and the
      // track restarted from the top when the analysis finished.
      const buffer = audioBuffer()
      if (!buffer) {
        fullCleanup()
        return
      }

      /*
       * TRANSPORT is not gated on `enabled`; MODULATION is.
       *
       * These used to be the same switch: turning live preview off ran
       * `fullCleanup()`, which closes the AudioContext — so the track could not
       * be played, paused or scrubbed at all, and the transport controls sat
       * there doing nothing. "Stop driving the flame" is not "throw the audio
       * away", and auditioning a track before wiring it up is the normal way to
       * work.
       *
       * The analyzer is likewise only needed to MODULATE. Playback needs the
       * buffer and a context, so it no longer waits on the analysis pass that
       * an 18-minute file spends a minute on.
       */

      // Create AudioContext
      try {
        audioCtx = new AudioContext()
      } catch {
        audioCtx = undefined
      }

      if (audioCtx) {
        const offset = seekBaseOffset
        createSource(buffer, offset)
        if (paused) {
          setRunning(audioCtx, false)
        }
      }

      // Interval: apply mappings at 30fps
      const tickMs = 1000 / 30
      interval = setInterval(() => {
        // Check for seek
        const st = seekTarget()
        // Scrubbing is transport: it needs a context and a buffer, NOT the
        // analyzer. Requiring the analyzer here is what made the scrubber dead
        // until the analysis pass finished (and forever, with modulation off).
        if (st !== null && st !== lastSeekTarget && audioCtx && buffer) {
          lastSeekTarget = st
          createSource(buffer, st)
          if (paused) {
            setRunning(audioCtx, false)
          }
        }

        const mappings = audioMapping().mappings
        if (!audioCtx) {
          // No audio context (autoplay blocked) — just tick a blind counter
          onPlaybackTime(seekBaseOffset)
          return
        }

        const currentTime =
          audioCtx.currentTime - sourceStartTime + seekBaseOffset
        const duration = buffer?.duration ?? 0
        const displayTime = duration > 0 ? currentTime % duration : currentTime
        onPlaybackTime(displayTime)

        // Everything above is transport and runs regardless. Below is
        // modulation: it needs the toggle AND the finished analysis, and its
        // absence must not stop the clock above from advancing.
        if (modulationSuspended()) {
          lastAudioFrame = undefined
          dropModulation()
          return
        }
        analyzer = fileAnalyzer()
        if (!audioEnabled() || !analyzer) {
          lastAudioFrame = undefined
          dropModulation()
          return
        }
        // Paused, the overlay holds the last step. Not checked any earlier:
        // audio switched off or a replay takes it down on a paused track too.
        if (paused) return

        // Every analyzer frame the clock passed since the last tick, each one
        // analyzer frame long, as the export steps them: a late tick must not
        // skip the beat on a frame in between. After a stall only the last
        // MAX_STEP_SECONDS of frames are stepped, the one capped step a stall
        // is allowed, and a jump back (a seek) steps the new frame alone.
        const analyzerFps = analyzerFrameRate(
          analyzer.sampleRate,
          FILE_ANALYZER_FPS,
        )
        const frame = Math.floor(currentTime * analyzerFps)
        if (frame === lastAudioFrame) return
        const catchUp = Math.max(1, Math.round(MAX_STEP_SECONDS * analyzerFps))
        const first =
          lastAudioFrame === undefined || frame < lastAudioFrame
            ? frame
            : Math.max(lastAudioFrame + 1, frame - catchUp + 1)
        lastAudioFrame = frame
        const total = analyzer.totalFrames
        let values: AudioTargetValue[] = []
        let changed = false
        for (let step = first; step <= frame; step++) {
          const index = total > 0 ? ((step % total) + total) % total : step
          const stepped = modulator.step(
            analyzer.getFrameData(index),
            mappings,
            1 / analyzerFps,
            baselineFlame(),
          )
          values = stepped.values
          changed ||= stepped.changed
        }
        settleModulation(values, changed)
      }, tickMs)

      onCleanup(() => {
        fullCleanup()
        // Reset for next setup
        seekBaseOffset = 0
        sourceStartTime = 0
        lastSeekTarget = null
        paused = false
        onPlaybackTime(0)
      })
      return
    }

    // --- Mic mode ---
    // Gated on `enabled`, unlike file mode above, and deliberately so: a file
    // has a transport worth keeping alive with modulation off, a live mic has
    // nothing to audition — holding the capture open would be all cost and a
    // privacy surprise.
    const mic = liveAnalyzer()
    if (source === 'mic' && mic && audioEnabled()) {
      const tickMs = 1000 / 30
      micRunning = true
      interval = setInterval(() => {
        if (modulationSuspended()) {
          lastTickTime = undefined
          dropModulation()
          return
        }
        const mappings = audioMapping().mappings
        const now = globalThis.performance.now()
        const dt =
          lastTickTime !== undefined ? (now - lastTickTime) / 1000 : 1 / 30
        lastTickTime = now
        const frameData = mic.getFrameData()
        const { values, changed } = modulator.step(
          frameData,
          mappings,
          dt,
          baselineFlame(),
        )
        settleModulation(values, changed)
      }, tickMs)

      onCleanup(() => {
        clearInterval(interval)
        interval = undefined
        lastTickTime = undefined
        micRunning = false
        dropModulation()
      })
    }
  })

  // ---- pause/resume effect ----

  createEffect(() => {
    const shouldPause = playbackPaused()
    paused = shouldPause
    syncModulating()
    if (!audioCtx) return

    if (shouldPause) {
      setRunning(audioCtx, false)
    } else {
      /*
       * Resume and touch NOTHING else.
       *
       * There used to be a `sourceStartTime = audioCtx.currentTime -
       * seekBaseOffset` here, "so time calculation doesn't jump". Substituting
       * it into the position formula
       *
       *     position = audioCtx.currentTime - sourceStartTime + seekBaseOffset
       *
       * gives `ctx - (ctx - seekBaseOffset) + seekBaseOffset`, i.e. exactly
       * `2 * seekBaseOffset` — so every resume jumped to DOUBLE the last seek
       * position. Seek to 2:30, pause anywhere, press play: 5:00.
       *
       * No correction is needed in the first place: `AudioContext.currentTime`
       * does not advance while the context is suspended, and the buffer source
       * is suspended with it, so the mapping from context time to playback
       * position survives a pause untouched.
       */
      setRunning(audioCtx, true)
    }
  })

  /** Suspends or resumes the context, after the transition before it. */
  function setRunning(ctx: AudioContext, run: boolean) {
    const step = () => (run ? ctx.resume() : ctx.suspend())
    transition = transition ? transition.then(step) : step()
  }

  /**
   * Closes the context once its last suspend() or resume() has settled. A
   * context closed under a pending resume() rejects that promise with
   * "AudioContext is closed.", and nothing is left to hear it.
   */
  function closeContext() {
    const closing = audioCtx
    const settling = transition
    audioCtx = undefined
    transition = undefined
    if (!closing) return
    void (settling ? settling.finally(() => closing.close()) : closing.close())
  }

  return modulating
}

/**
 * Hidden-panel rule for file audio playback and its render overlay.
 *
 * When the Audio Reactive panel goes away with "keep playing when closed" off,
 * playback pauses (buffer, analysis and position survive) and the overlay comes
 * down so the flame returns to its authored look instead of staying frozen in
 * its last modulated frame with no visible cause. Pausing while the panel stays
 * open keeps the last look on purpose, and modes that play with the panel
 * closed on purpose ("keep playing when closed", Show mode, Arcade Beats) keep
 * modulating.
 */
export function createHiddenAudioPolicy(input: {
  audible: Accessor<boolean>
  playbackPaused: Accessor<boolean>
  setPlaybackPaused: (paused: boolean) => void
  replaySuspended: Accessor<boolean>
}): Accessor<boolean> {
  createEffect(() => {
    if (input.audible()) return
    if (!untrack(input.playbackPaused)) {
      input.setPlaybackPaused(true)
    }
  })
  return () =>
    input.replaySuspended() || (!input.audible() && input.playbackPaused())
}
