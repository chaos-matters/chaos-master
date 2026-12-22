// The rows the wiring editor makes: a wire drawn by hand, and the ones
// Randomize draws.
import { newRange, relativeRow } from '@/utils/audioRelativeRows'
import type { AudioFeature, AudioMappingEntry, FlameTarget, } from '@/utils/audioAnalysis'

export const NEW_ENTRY_DEFAULTS = {
  sensitivity: 0.3,
  attackMs: 40,
  releaseMs: 150,
}

export function newWire(
  audioFeature: AudioFeature,
  target: FlameTarget,
): AudioMappingEntry {
  return relativeRow({
    audioFeature,
    target,
    ...NEW_ENTRY_DEFAULTS,
    range: newRange(target, [0, 1]),
  })
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** `random` is the caller's source of numbers in [0, 1). */
export function randomWire(
  audioFeature: AudioFeature,
  target: FlameTarget,
  random: () => number,
): AudioMappingEntry {
  const between = (lo: number, hi: number) => round2(lo + random() * (hi - lo))
  const param = target.kind === 'renderSetting' ? target.param : undefined
  // Factors stay close to the flame in silence, and a little zoom goes far.
  const range: [number, number] =
    param === 'zoom'
      ? [between(0.95, 1.05), between(1.15, 1.35)]
      : param === 'exposure'
        ? [between(0.8, 1), between(1.6, 2.4)]
        : [between(0.3, 0.7), between(1.3, 2.2)]
  return relativeRow({
    audioFeature,
    target,
    sensitivity: between(0.2, 0.7),
    range,
    attackMs: 5 + Math.floor(random() * 60),
    releaseMs: 100 + Math.floor(random() * 250),
  })
}
