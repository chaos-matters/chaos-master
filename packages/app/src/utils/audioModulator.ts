// One modulation stream's per-frame step: settles the audio mappings, then
// holds every target to the comfort caps. The live overlay and both export
// paths each own one, so a preview and an export of the same frames agree.
import { createComfortGovernor, MAX_STEP_SECONDS, } from '@/comfort/comfortGovernor'
import { dirtyThreshold, flameTargetKey, resolveAudioMappingValues, } from './audioMapping'
import { isRelativeRow, rangeOn } from './audioRelativeRows'
import { readTargetValue } from './audioTargets'
import type { AudioMappingEntry, AudioTargetValue, FlameTarget, FrameData, MappingSmoothingState, } from './audioMapping'
import type { ComfortPreset } from '@/comfort/comfortPresets'

export type AudioModulator = {
  /**
   * Settles `mappings` for one frame, `dt` seconds after the previous one.
   * `baseline` is the flame as authored: a target's first step eases in from
   * its value there instead of cutting to the mapped value. A row that scales
   * the flame is worked out on its value there, and a baseline that moves
   * carries it along: only what the audio adds is governed.
   *
   * A target whose mapping leaves `mappings` stays in the values, governed
   * back to its value in `baseline`, until it is within its mapping's dirty
   * threshold of it; one that returns before then turns round from where it
   * is on screen. Home, it leaves the values, and for one comfort window
   * more its authored value is recorded as shown, so one that returns inside
   * that window turns round from the screen and is held to everything the
   * window showed, its release included. A departing target `baseline` no longer
   * carries leaves at once: there is nothing to bring it home to. No value
   * comes out that is not finite.
   */
  step(
    frame: FrameData & { isBeat: boolean },
    mappings: readonly AudioMappingEntry[],
    dt: number,
    baseline?: object,
  ): { values: AudioTargetValue[]; changed: boolean }
  /** Takes effect on the next step, from where every target is now. */
  setPreset(preset: ComfortPreset): void
  /**
   * True when the last step left nothing governed: no mapping's target, and
   * none still on its way home or resting there. Until then a caller that
   * resets throws away windows a returning mapping would be held to.
   */
  idle(): boolean
  /** Forgets envelopes, the dirty check, the governor and departing targets. */
  reset(): void
}

/**
 * The frame rate a file analyzer built for `requestedFps` runs at. A frame is
 * a whole number of samples, so 44.1 kHz asked for 24 fps runs at 24.0065
 * frames a second, and 48 kHz asked for 54 at 54.054. A stream over a file
 * steps every one of its frames: live one analyzer frame long each, and in
 * an export sharing the time of the output frame they fall in.
 */
export function analyzerFrameRate(
  sampleRate: number,
  requestedFps: number,
): number {
  return sampleRate / Math.floor(sampleRate / requestedFps)
}

/**
 * A target the previous step governed, the dirty threshold of the mapping
 * that won it, and whether that mapping scales the flame. `rested` is set once
 * a departing target is home and off the overlay: the seconds since.
 */
type Governed = {
  target: FlameTarget
  threshold: number
  relative: boolean
  rested?: number
}

/** How far apart two values of `target` are on screen: palettePhase wraps at 1. */
function apart(target: FlameTarget, a: number, b: number): number {
  const d = Math.abs(a - b)
  if (target.kind !== 'renderSetting' || target.param !== 'palettePhase') {
    return d
  }
  const turn = d % 1
  return Math.min(turn, 1 - turn)
}

/**
 * One frame of a target whose mapping has left: `shown` while it is still on
 * the overlay, `kept` while it is still governed, and `changed` when the
 * overlay changes for it.
 */
type Release = { shown?: number; kept?: Governed; changed: boolean }

export function createAudioModulator(preset: ComfortPreset): AudioModulator {
  const smoothing: MappingSmoothingState = new Map()
  const governor = createComfortGovernor(preset)
  let governed = new Map<string, Governed>()

  function forget(key: string): void {
    smoothing.delete(key)
    governor.forget(key)
  }

  /** Steps `departing` toward `home`, its value in the authored flame. */
  function release(
    key: string,
    departing: Governed,
    home: number | undefined,
    h: number,
  ): Release {
    const { target, threshold, relative, rested } = departing
    if (home === undefined) {
      // Nowhere left to go: gone at once, from the overlay too.
      forget(key)
      return { changed: rested === undefined }
    }
    const own = relative ? home : undefined
    if (rested !== undefined) {
      // Home and off the overlay, the target shows the flame's own value,
      // which a timeline or an edit can still move. The governor records
      // that as shown, without caps: chased at the caps instead, a return
      // turned round from a value the screen had long left. It is kept
      // until nothing it showed on the way is left in its window.
      // Forgotten on arrival, one that came back inside the window started
      // a fresh one, and could swing a full range on top of the release.
      governor.track(target, key, home, h, own)
      const now = rested + h
      if (now < (governor.window(target)?.seconds ?? 0)) {
        return { kept: { ...departing, rested: now }, changed: false }
      }
      governor.forget(key)
      return { changed: false }
    }
    const value = governor.step(target, key, home, h, undefined, own)
    // A home the target cannot show, a probability authored under the
    // writer's floor or a value past the schema, is reached at the bound.
    if (apart(target, value, governor.reachable(target, home)) < threshold) {
      // Home: the overlay shows the flame's own value from the next publish
      // on, and a return starts a fresh envelope.
      smoothing.delete(key)
      if (governor.window(target)) {
        return { kept: { ...departing, rested: 0 }, changed: true }
      }
      governor.forget(key)
      return { changed: true }
    }
    if (governor.window(target)?.range === 0) {
      // The preset holds this target still (Subtle, zoom) and so can never
      // govern it home: it cuts to the flame's own value, and a return
      // starts over from there.
      forget(key)
      return { changed: true }
    }
    const lastOutput = smoothing.get(key)?.lastOutput
    return {
      shown: value,
      kept: departing,
      changed:
        lastOutput === undefined ||
        apart(target, value, lastOutput) >= threshold,
    }
  }

  return {
    step(frame, mappings, dt, baseline) {
      // One step length for the envelopes and the governor alike.
      const h = Math.min(
        MAX_STEP_SECONDS,
        Math.max(0, Number.isFinite(dt) ? dt : 0),
      )
      const authored = (target: FlameTarget) =>
        baseline === undefined ? undefined : readTargetValue(baseline, target)
      const rows = mappings.map((mapping) =>
        isRelativeRow(mapping)
          ? { ...mapping, range: rangeOn(mapping, authored(mapping.target)) }
          : mapping,
      )

      // The last mapping naming a target wins it, as in the values.
      const next = new Map<string, Governed>()
      for (const row of rows) {
        next.set(flameTargetKey(row.target), {
          target: row.target,
          threshold: dirtyThreshold(row),
          relative: isRelativeRow(row),
        })
      }
      /** The flame's value, for a target whose row scales it. */
      const ownOf = (target: FlameTarget, key: string) =>
        next.get(key)?.relative === true ? authored(target) : undefined

      const resolved = resolveAudioMappingValues(
        frame,
        rows,
        smoothing,
        h,
        (target, key, value) =>
          governor.step(
            target,
            key,
            value,
            h,
            () => authored(target),
            ownOf(target, key),
          ),
      )
      let changed = resolved.changed
      const values = resolved.values
        .filter(({ value }) => Number.isFinite(value))
        .map((entry) => {
          const own = ownOf(entry.target, flameTargetKey(entry.target))
          return own === undefined ? entry : { ...entry, own }
        })

      for (const [key, departing] of governed) {
        if (next.has(key)) continue
        const { target } = departing
        const home = authored(target)
        const step = release(key, departing, home, h)
        if (step.changed) changed = true
        if (step.shown !== undefined) {
          values.push(
            departing.relative
              ? { target, value: step.shown, own: home }
              : { target, value: step.shown },
          )
        }
        if (step.kept) next.set(key, step.kept)
      }
      governed = next

      if (changed) {
        for (const { target, value } of values) {
          const entry = smoothing.get(flameTargetKey(target))
          if (entry) entry.lastOutput = value
        }
      }
      return { values, changed }
    },
    setPreset(preset) {
      governor.setPreset(preset)
    },
    idle() {
      return governed.size === 0
    },
    reset() {
      smoothing.clear()
      governor.reset()
      governed = new Map()
    },
  }
}
