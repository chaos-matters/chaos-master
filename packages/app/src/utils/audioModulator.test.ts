// Pins the modulation step the live overlay and the exports share: it eases a
// target in from the authored value, starts over on reset, and takes a preset
// change on the next step.
import { describe, expect, it } from 'vitest'
import { COMFORT_CAPS, COMFORT_PRESETS } from '@/comfort/comfortPresets'
import { createAudioModulator } from './audioModulator'
import { applyAudioTargetValues } from './audioTargets'
import { buildFlamePreset, RENDER_PRESETS } from './audioWiringPresets'
import type { AudioMappingEntry, AudioTargetValue, FlameTarget, FrameData, } from './audioMapping'

const loud: FrameData & { isBeat: boolean } = {
  bands: [0, 0, 0, 0, 0, 0, 0, 0],
  rms: 1,
  centroid: 0,
  flatness: 0,
  onsetStrength: 0,
  isBeat: false,
}

const rmsToExposure: AudioMappingEntry = {
  audioFeature: 'rms',
  target: { kind: 'renderSetting', param: 'exposure' },
  sensitivity: 1,
  range: [0, 4],
}

const authored = { renderSettings: { exposure: 0.2 } }

/**
 * What the overlay shows for `param` this frame: the value the modulator
 * wrote, or the authored one where it wrote none.
 */
function shown(
  values: readonly AudioTargetValue[],
  param: string,
  fallback: number,
): number {
  const written = values.filter(
    ({ target }) => target.kind === 'renderSetting' && target.param === param,
  )
  return written.at(-1)?.value ?? fallback
}

/** The widest swing between two outputs at most `span` frames apart. */
function worstSwing(series: readonly number[], span: number): number {
  let worst = 0
  for (let i = 0; i < series.length; i++) {
    for (let j = i + 1; j <= Math.min(series.length - 1, i + span); j++) {
      worst = Math.max(worst, Math.abs(series[i]! - series[j]!))
    }
  }
  return worst
}

/**
 * How far any frame from `from` on widens the swing of the `span` frames
 * before it past `range`. A frame within `range` of everything its window
 * showed widens nothing, and neither does one that holds still.
 */
function widening(
  series: readonly number[],
  from: number,
  span: number,
  range: number,
): number {
  const spread = (values: readonly number[]) =>
    Math.max(...values) - Math.min(...values)
  let worst = 0
  for (let k = from; k < series.length; k++) {
    const before = series.slice(Math.max(0, k - span), k)
    const widened = spread([...before, series[k]!])
    worst = Math.max(worst, widened - Math.max(range, spread(before)))
  }
  return worst
}

describe('createAudioModulator', () => {
  it('eases a target in from its authored value', () => {
    const modulator = createAudioModulator('standard')
    const { values } = modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    expect(values[0]!.value).toBeCloseTo(0.22, 12)
  })

  it('starts over from the authored value after a reset', () => {
    const modulator = createAudioModulator('standard')
    for (let tick = 0; tick < 30; tick++) {
      modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    }
    modulator.reset()
    const { values } = modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    expect(values[0]!.value).toBeCloseTo(0.22, 12)
  })

  it('passes the mapped value through with no authored flame', () => {
    const modulator = createAudioModulator('standard')
    expect(modulator.step(loud, [rmsToExposure], 1 / 30).values[0]!.value).toBe(
      4,
    )
  })

  it('brings a [0, 1] vibrancy row back from silence at the window rate', () => {
    // Standard lets vibrancy climb 0.6 a second and span 0.18 inside any
    // 500 ms: 0 to 0.5 takes 37 frames at 30 fps, 1.23 s. Governed by
    // ratio, the row sat at a floor near 0 and took 16.7 s.
    const modulator = createAudioModulator('standard')
    const row: AudioMappingEntry = {
      audioFeature: 'bass',
      target: { kind: 'renderSetting', param: 'vibrancy' },
      sensitivity: 1,
      range: [0, 1],
    }
    const flame = { renderSettings: { vibrancy: 0.5 } }
    const bass = (level: number) => ({
      ...loud,
      rms: 0,
      bands: [0, level, 0, 0, 0, 0, 0, 0],
    })
    let vibrancy = Number.NaN
    for (let frame = 0; frame < 25 * 30; frame++) {
      vibrancy = modulator.step(bass(0), [row], 1 / 30, flame).values[0]!.value
    }
    const silent = vibrancy
    let frames = 0
    while (vibrancy < 0.5 && frames < 30 * 30) {
      vibrancy = modulator.step(bass(1), [row], 1 / 30, flame).values[0]!.value
      frames++
    }
    expect({ silent, frames }).toEqual({ silent: 0, frames: 37 })
  })

  it.each(COMFORT_PRESETS)(
    "turns Pulse's bass row at sensitivity 2 back as soon as the bass drops, on %s",
    (preset) => {
      // The row asks vibrancy for up to 4.55 and the schema stops at 3.
      // Governed out there, the value shown held at 3 until the governor was
      // back under it: 4.2 s after the bass dropped on Standard. Now the
      // row's own 160 ms release is all that delays it: the mapped value
      // falls under 3 on the third quiet frame.
      const row: AudioMappingEntry = {
        ...RENDER_PRESETS.pulse[0]!,
        sensitivity: 2,
      }
      const flame = { renderSettings: { vibrancy: 1 } }
      const bass = (level: number) => ({
        ...loud,
        rms: 0,
        bands: [0, level, 0, 0, 0, 0, 0, 0],
      })
      const modulator = createAudioModulator(preset)
      const shownAt = (level: number) => {
        const { values } = modulator.step(bass(level), [row], 1 / 30, flame)
        const copy = structuredClone(flame)
        applyAudioTargetValues(copy, values)
        return {
          governed: values[0]!.value,
          shown: copy.renderSettings.vibrancy,
        }
      }
      let top = 0
      for (let frame = 0; frame < 30 * 25; frame++) {
        top = Math.max(top, shownAt(1).governed)
      }
      let frames = 1
      while (shownAt(0).shown >= 3 && frames < 30 * 30) frames++
      expect({ top, frames }).toEqual({ top: 3, frames: 3 })
    },
  )

  it('applies a preset change on the next step', () => {
    const modulator = createAudioModulator('intense')
    modulator.setPreset('subtle')
    const { values } = modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    expect(values[0]!.value).toBeCloseTo(0.21, 12)
  })

  it('takes a negative step as no time, for the envelope as for the governor', () => {
    // A rise stepped by minus the attack time divided the envelope by zero
    // and left NaN in it, and the governor then held the target still for
    // good.
    const row: AudioMappingEntry = {
      ...rmsToExposure,
      attackMs: 40,
      releaseMs: 220,
    }
    const quiet = { ...loud, rms: 0 }
    const modulator = createAudioModulator('standard')
    const at = (frame: typeof loud, dt: number) =>
      modulator.step(frame, [row], dt, authored).values[0]!.value
    const first = at(quiet, 1 / 30)
    const held = at(loud, -0.04)
    const next = at(loud, 1 / 30)
    expect(first).toBeCloseTo(0.18, 12)
    expect(held).toBe(first)
    expect(next).toBeCloseTo(0.2, 12)
  })

  it('governs a departing target back to its authored value', () => {
    // Two seconds of rms 1 on a [0, 4] row climb exposure from 0.2 at
    // Standard's window rate, 0.18 per 500 ms, to 0.92. With the row gone,
    // exposure comes home the same way: four drops of 0.18, each nine frames
    // of 0.02 starting 15 frames apart, so it is home on frame 54. It stays
    // in the values until then and leaves them on arrival.
    const modulator = createAudioModulator('standard')
    const series = [0.2]
    for (let frame = 0; frame < 60; frame++) {
      const { values } = modulator.step(loud, [rmsToExposure], 1 / 30, authored)
      series.push(shown(values, 'exposure', 0.2))
    }
    const top = series.at(-1)!
    let frames = 0
    let values: AudioTargetValue[] = []
    do {
      values = modulator.step(loud, [], 1 / 30, authored).values
      series.push(shown(values, 'exposure', 0.2))
      frames++
    } while (values.length > 0 && frames < 30 * 30)
    expect(top).toBeCloseTo(0.92, 12)
    expect(frames).toBe(54)
    expect(worstSwing(series, 15)).toBeCloseTo(0.18, 9)
  })

  it('eases a target back in when its mapping returns', () => {
    // The row leaves for 300 ms and comes back: exposure turns round from
    // where it is on screen instead of cutting to the authored value and back.
    const modulator = createAudioModulator('standard')
    const series = [0.2]
    const wiring = (frame: number) =>
      frame < 60 || frame >= 69 ? [rmsToExposure] : []
    for (let frame = 0; frame < 120; frame++) {
      const { values } = modulator.step(loud, wiring(frame), 1 / 30, authored)
      series.push(shown(values, 'exposure', 0.2))
    }
    expect(worstSwing(series, 15)).toBeCloseTo(0.18, 9)
  })

  it.each(
    COMFORT_PRESETS.flatMap((preset) =>
      [0, 3, 6].map((after) => [preset, after] as const),
    ),
  )(
    'keeps the window of a target home from its release when it returns, on %s %i frames after',
    (preset, after) => {
      // Loud climbs exposure above the authored 2, the row leaves and
      // exposure is governed home, then the row returns on a quiet frame and
      // pulls the other way. Forgotten on arrival, the window started over
      // at 2 and allowed a full range down on top of the range the release
      // had just come down: 0.30 inside 500 ms on Standard, 0.70 on Intense.
      const flame = { renderSettings: { exposure: 2 } }
      const quiet = { ...loud, rms: 0 }
      const modulator = createAudioModulator(preset)
      const series = [2]
      const run = (
        frame: typeof loud,
        wiring: AudioMappingEntry[],
      ): AudioTargetValue[] => {
        const { values } = modulator.step(frame, wiring, 1 / 30, flame)
        series.push(shown(values, 'exposure', 2))
        return values
      }
      for (let frame = 0; frame < 30 * 3; frame++) run(loud, [rmsToExposure])
      let frames = 0
      while (run(loud, []).length > 0 && frames < 30 * 30) frames++
      for (let frame = 0; frame < after; frame++) run(loud, [])
      for (let frame = 0; frame < 30 * 2; frame++) run(quiet, [rmsToExposure])
      const { brightnessWindowRange } = COMFORT_CAPS[preset]
      expect(frames).toBeLessThan(30 * 30)
      expect(worstSwing(series, 15)).toBeCloseTo(brightnessWindowRange, 9)
    },
  )

  it.each(
    COMFORT_PRESETS.flatMap((preset) =>
      [0, 60].map((after) => [preset, after] as const),
    ),
  )(
    'keeps the 5 s zoom window of a target home from its release, on %s %i frames after',
    (preset, after) => {
      // As for brightness, over zoom's own window: a hand-made row climbs
      // zoom, leaves, and returns pulling the other way. Two seconds after
      // arrival is past any brightness window, and still inside zoom's.
      const row: AudioMappingEntry = {
        audioFeature: 'rms',
        target: { kind: 'renderSetting', param: 'zoom' },
        sensitivity: 1,
        range: [0.5, 2],
      }
      const flame = { renderSettings: { camera: { zoom: 1 } } }
      const quiet = { ...loud, rms: 0 }
      const modulator = createAudioModulator(preset)
      const lnZoom = [0]
      const run = (
        frame: typeof loud,
        wiring: AudioMappingEntry[],
      ): AudioTargetValue[] => {
        const { values } = modulator.step(frame, wiring, 1 / 30, flame)
        lnZoom.push(Math.log(shown(values, 'zoom', 1)))
        return values
      }
      for (let frame = 0; frame < 30 * 12; frame++) run(loud, [row])
      let frames = 0
      while (run(loud, []).length > 0 && frames < 30 * 60) frames++
      for (let frame = 0; frame < after; frame++) run(loud, [])
      for (let frame = 0; frame < 30 * 12; frame++) run(quiet, [row])
      const { zoomWindowRange } = COMFORT_CAPS[preset]
      expect(frames).toBeLessThan(30 * 60)
      expect(worstSwing(lnZoom, 150)).toBeCloseTo(zoomWindowRange, 9)
    },
  )

  it('ends a zoom release on Subtle, which holds zoom still, by cutting to the authored zoom', () => {
    // A hand-made row moves zoom on Standard, the preset switches to Subtle
    // and the row is removed. Subtle allows zoom no swing at all, so it could
    // never be governed home: the release never ended, and the moved zoom
    // stayed on screen for good. It now cuts home on its first step, and a
    // return starts over from there.
    const row: AudioMappingEntry = {
      audioFeature: 'rms',
      target: { kind: 'renderSetting', param: 'zoom' },
      sensitivity: 1,
      range: [0.5, 2],
    }
    const flame = { renderSettings: { camera: { zoom: 1 } } }
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 30 * 12; frame++) {
      modulator.step(loud, [row], 1 / 30, flame)
    }
    modulator.setPreset('subtle')
    const { values: moved } = modulator.step(loud, [row], 1 / 30, flame)
    let frames = 0
    let values: AudioTargetValue[] = []
    do {
      values = modulator.step(loud, [], 1 / 30, flame).values
      frames++
    } while (values.length > 0 && frames < 30 * 60)
    const { values: back } = modulator.step(loud, [row], 1 / 30, flame)
    expect(shown(moved, 'zoom', 1)).toBeCloseTo(Math.exp(0.06), 12)
    expect(frames).toBe(1)
    expect(shown(back, 'zoom', Number.NaN)).toBeCloseTo(1, 12)
  })

  it("ends a probability release when the authored weight is under the writer's floor", () => {
    // Structure moves a transform's probability inside [0.06, 0.55], and
    // this one is authored at 0. The governor goes no lower than the floor
    // the writer holds a probability to, 0.001, which is not within the
    // row's dirty threshold of 0, 0.00098: the release never ended, and
    // the transform kept that weight while audio played. It ends within
    // that threshold of the floor instead: 0.55 down to 0.00198 is 5.63
    // e-folds at 0.6 a second, 282 frames.
    const [row] = buildFlamePreset('structure', [
      { id: 't0', index: 0, label: 'T1', variations: [] },
    ])
    const flame = { transforms: { t0: { probability: 0 } } }
    const bass = { ...loud, bands: [0, 1, 0, 0, 0, 0, 0, 0] }
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 30 * 12; frame++) {
      modulator.step(bass, [row!], 1 / 30, flame)
    }
    let frames = 0
    let values: AudioTargetValue[] = []
    do {
      values = modulator.step(bass, [], 1 / 30, flame).values
      frames++
    } while (values.length > 0 && frames < 30 * 60)
    expect(frames).toBe(282)
  })

  it('ends the release of a value authored past the schema at the bound', () => {
    // Exposure authored at 9, past the schema's 8, is governed no higher
    // than 8, so a release measured against 9 could never end.
    const flame = { renderSettings: { exposure: 9 } }
    const quiet = { ...loud, rms: 0 }
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 60; frame++) {
      modulator.step(quiet, [rmsToExposure], 1 / 30, flame)
    }
    let frames = 0
    let values: AudioTargetValue[] = []
    do {
      values = modulator.step(quiet, [], 1 / 30, flame).values
      frames++
    } while (values.length > 0 && frames < 30 * 60)
    expect(frames).toBe(54)
  })

  it('starts over from the authored value once a departed target has rested home for a window', () => {
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 60; frame++) {
      modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    }
    for (let frame = 0; frame < 90; frame++) {
      modulator.step(loud, [], 1 / 30, authored)
    }
    const { values } = modulator.step(loud, [rmsToExposure], 1 / 30, authored)
    expect(shown(values, 'exposure', Number.NaN)).toBeCloseTo(0.22, 12)
  })

  it.each(
    COMFORT_PRESETS.flatMap((preset) =>
      [1, 3].flatMap((speed) =>
        [3, 6, 9, 12].map((after) => [preset, speed, after] as const),
      ),
    ),
  )(
    'returns on %s from the screen when the authored value moves %i a second through the rest, %i frames after arrival',
    (preset, speed, after) => {
      // Loud climbs exposure above the authored 2 and the row leaves. Home
      // and resting off the overlay, exposure shows what the flame says, and
      // a timeline on the same setting takes it down faster than the caps
      // allow. The row returns on a quiet frame. The rest used to chase the
      // moving value at the caps, so a return turned round from a value the
      // screen had long left, and one frame jumped by up to 1.04.
      const quiet = { ...loud, rms: 0 }
      const modulator = createAudioModulator(preset)
      const { brightnessRate, brightnessWindowRange } = COMFORT_CAPS[preset]
      const series = [2]
      const run = (
        frame: typeof loud,
        wiring: AudioMappingEntry[],
        exposure: number,
      ): AudioTargetValue[] => {
        const flame = { renderSettings: { exposure } }
        const { values } = modulator.step(frame, wiring, 1 / 30, flame)
        series.push(shown(values, 'exposure', exposure))
        return values
      }
      for (let frame = 0; frame < 30 * 3; frame++) {
        run(loud, [rmsToExposure], 2)
      }
      let frames = 0
      while (run(loud, [], 2).length > 0 && frames < 30 * 30) frames++
      // The authored value moves from the frame after arrival on.
      const authoredAt = (frame: number) => 2 - (speed * frame) / 30
      for (let frame = 1; frame < after; frame++) {
        run(loud, [], authoredAt(frame))
      }
      const back = series.length
      for (let frame = after; frame < after + 60; frame++) {
        run(quiet, [rmsToExposure], authoredAt(frame))
      }
      expect(frames).toBeLessThan(30 * 30)
      // The return moves the screen at most one capped step from the
      // authored value it showed the frame before.
      expect(Math.abs(series[back]! - series[back - 1]!)).toBeLessThanOrEqual(
        brightnessRate / 30 + 1e-12,
      )
      // And no frame from then on takes the screen further than the
      // preset's range from anything the 500 ms before it showed, the
      // authored values the rest showed included.
      expect(
        widening(series, back, 15, brightnessWindowRange),
      ).toBeLessThanOrEqual(1e-9)
    },
  )

  it('drops a departing target whose transform is gone at once', () => {
    const a: FlameTarget = {
      kind: 'transformAffine',
      transformIdx: 0,
      transformId: 't0',
      matrix: 'preAffine',
      param: 'a',
    }
    const row: AudioMappingEntry = {
      audioFeature: 'rms',
      target: a,
      sensitivity: 1,
      range: [1, 2],
    }
    const flame = { transforms: { t0: { preAffine: { a: 1 } } } }
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 30; frame++) {
      modulator.step(loud, [row], 1 / 30, flame)
    }
    const gone = modulator.step(loud, [], 1 / 30, { transforms: {} })
    const back = modulator.step(loud, [], 1 / 30, flame)
    expect(gone.values).toEqual([])
    expect(back.values).toEqual([])
  })

  it('switches Bloom to Drift and back inside 300 ms without a flash', () => {
    // Standard, the schema's default exposure 0.25, every feature steady at
    // 0.8: Bloom, 0.6 to 1.9 times the flame's brightness, holds it at 1.51
    // times. Drift wires no exposure, so for 300 ms exposure heads home, and
    // Bloom turns it round from there.
    const bloomed = 0.25 + Math.log(0.6) + 0.8 * Math.log(1.9 / 0.6)
    const steady: FrameData & { isBeat: boolean } = {
      bands: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8],
      rms: 0.8,
      centroid: 0.8 * 20000,
      flatness: 0.8,
      onsetStrength: 0.8,
      isBeat: false,
    }
    const flame = {
      renderSettings: {
        exposure: 0.25,
        vibrancy: 1,
        contrast: 1,
        palettePhase: 0,
        paletteSpeed: 1,
        camera: { zoom: 1 },
      },
    }
    const modulator = createAudioModulator('standard')
    const series = [0.25]
    for (let frame = 1; frame <= 30 * 11; frame++) {
      const wiring =
        frame > 300 && frame <= 309
          ? RENDER_PRESETS.drift
          : RENDER_PRESETS.bloom
      const { values } = modulator.step(steady, wiring, 1 / 30, flame)
      series.push(shown(values, 'exposure', 0.25))
    }
    expect(series[300]).toBeCloseTo(bloomed, 12)
    expect(worstSwing(series, 15)).toBeCloseTo(0.18, 9)
  })
})

describe('exposure and zoom rows on the flame they play on', () => {
  const brighten: AudioMappingEntry = {
    ...rmsToExposure,
    range: [1, 2],
    relative: true,
  }
  const breathe: AudioMappingEntry = {
    audioFeature: 'rms',
    target: { kind: 'renderSetting', param: 'zoom' },
    sensitivity: 1,
    range: [1, 1.5],
    relative: true,
  }
  const quiet = { ...loud, rms: 0 }
  const lit = (exposure: number) => ({ renderSettings: { exposure } })
  const at = (zoom: number) => ({ renderSettings: { camera: { zoom } } })

  it.each([-4.6, 0.25, 3])(
    'light a flame authored at %d by the same factor',
    (own) => {
      const modulator = createAudioModulator('intense')
      let value = Number.NaN
      for (let frame = 0; frame < 300; frame++) {
        value = shown(
          modulator.step(loud, [brighten], 1 / 30, lit(own)).values,
          'exposure',
          own,
        )
      }
      expect(value - own).toBeCloseTo(Math.LN2, 2)
    },
  )

  it('follow an edit of the exposure they scale in the same frame', () => {
    const modulator = createAudioModulator('standard')
    let before = Number.NaN
    for (let frame = 0; frame < 300; frame++) {
      before = shown(
        modulator.step(loud, [brighten], 1 / 30, lit(0)).values,
        'exposure',
        0,
      )
    }
    const { values, changed } = modulator.step(
      loud,
      [brighten],
      1 / 30,
      lit(-3),
    )
    expect(changed).toBe(true)
    expect(shown(values, 'exposure', 0) - before).toBeCloseTo(-3, 3)
  })

  it.each(COMFORT_PRESETS)(
    'breathe on a timeline zoom on %s without holding it back',
    (preset) => {
      // Sixteen times closer in four seconds, five times past the fastest
      // zoom audio is allowed.
      const modulator = createAudioModulator(preset)
      const breath: number[] = []
      for (let frame = 0; frame < 120; frame++) {
        const own = 16 ** (frame / 119)
        const music = Math.floor(frame / 15) % 2 === 0 ? loud : quiet
        const zoom = shown(
          modulator.step(music, [breathe], 1 / 30, at(own)).values,
          'zoom',
          own,
        )
        breath.push(Math.log(zoom / own))
      }
      expect(worstSwing(breath, breath.length)).toBeLessThanOrEqual(
        COMFORT_CAPS[preset].zoomWindowRange + 1e-9,
      )
    },
  )

  it('leave for a flame that is moving without chasing it', () => {
    const modulator = createAudioModulator('standard')
    for (let frame = 0; frame < 60; frame++) {
      modulator.step(loud, [brighten], 1 / 30, lit(0))
    }
    // The row goes while a timeline darkens the flame faster than audio may.
    let frames = 0
    for (let own = 0; !modulator.idle() && frames < 300; frames++) {
      own -= 0.05
      modulator.step(loud, [], 1 / 30, lit(own))
    }
    expect(frames).toBeLessThan(90)
  })

  it('turn back the frame the music does when a flame is as bright as it can be', () => {
    const modulator = createAudioModulator('intense')
    for (let frame = 0; frame < 300; frame++) {
      modulator.step(loud, [brighten], 1 / 30, lit(7.9))
    }
    // Asked for 8.59, shown the schema's 8: a swing the caps allow starts
    // from there.
    const { values } = modulator.step(quiet, [brighten], 1 / 30, lit(7.9))
    expect(shown(values, 'exposure', 7.9)).toBeLessThan(8)
  })

  it('say which value of the flame they were worked out on', () => {
    const modulator = createAudioModulator('standard')
    const step = modulator.step(loud, [brighten], 1 / 30, lit(-2))
    expect(step.values.map(({ own }) => own)).toEqual([-2])
  })
})
