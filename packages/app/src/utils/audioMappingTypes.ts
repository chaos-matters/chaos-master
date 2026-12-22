// The wiring as the workspace holds it: rows that map what the music does to
// what the flame shows. The saved shape is validated by
// `@/flame/schema/audioWiring`.
import type { AudioFeature, FlameTarget } from './audioAnalysis'
import type { WiringPresetId } from './audioWiringPresets'

export type ParamMapping = {
  audioFeature: AudioFeature
  target: FlameTarget
  sensitivity: number
  range: [number, number]
  /** Set when `range` is factors on the value the flame has. */
  relative?: boolean
  /** Attack time in ms — how fast the value rises (0 = instant). */
  attackMs?: number
  /** Release time in ms — how fast the value falls (0 = instant). */
  releaseMs?: number
}

/**
 * Which quick-start wiring is selected. `custom` means the mappings were
 * hand-edited or randomised and no longer match any preset.
 *
 * The set itself lives in utils/audioWiringPresets.ts, because half of it is
 * COMPUTED from the loaded flame rather than declared.
 */
export type AudioPreset = WiringPresetId | 'custom'

export type AudioMapping = {
  preset: AudioPreset
  mappings: ParamMapping[]
}
