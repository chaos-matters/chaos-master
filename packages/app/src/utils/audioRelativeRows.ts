// Exposure and zoom rows scale what the flame has: their range is factors,
// 1 being the flame as authored, so one wiring plays the same on a dark flame
// and a bright one. A row saved before that holds plain setting values and no
// `relative`; the workspace restates it on the flame it takes it for.
import type { AudioMappingEntry, FlameTarget } from './audioMapping'

type RelativeTarget = {
  kind: 'renderSetting'
  param: 'exposure' | 'zoom'
}

/** The least factor the editor takes: a hundredth of a flame is as good as none. */
export const LEAST_FACTOR = 0.01

/**
 * What a brightness factor of 0 or less counts as: a thousandth of a flame's
 * brightness is black. Exposure is the ln of a gain, and ln 0 is no exposure.
 * A smaller factor above 0 is taken as it is: a restated row can hold one.
 */
const BLACK_FACTOR = 1e-3

/**
 * The most a restated exposure lies from the flame's own. Far past what
 * exposure can take, and its factor is still a number the wiring can hold.
 */
const FARTHEST_EXPOSURE = 700

/** Is `target` a setting a row scales rather than sets? */
function isRelativeTarget(target: FlameTarget): target is RelativeTarget {
  return (
    target.kind === 'renderSetting' &&
    (target.param === 'exposure' || target.param === 'zoom')
  )
}

/** Does `mapping` hold plain values where the app now writes factors? */
export function isPlainScalingRow(mapping: AudioMappingEntry): boolean {
  return mapping.relative !== true && isRelativeTarget(mapping.target)
}

/** Is `mapping`'s range factors on the flame's own value? */
export function isRelativeRow(mapping: AudioMappingEntry): boolean {
  return mapping.relative === true && isRelativeTarget(mapping.target)
}

/** `mapping` as the app writes rows: an exposure or zoom range is factors. */
export function relativeRow(mapping: AudioMappingEntry): AudioMappingEntry {
  return isRelativeTarget(mapping.target)
    ? { ...mapping, relative: true }
    : mapping
}

/** The value a setting has when the flame does not say: a factor of 1. */
function unit(target: RelativeTarget): number {
  return target.param === 'zoom' ? 1 : 0
}

/**
 * `mapping`'s range in its target's own units, on a flame whose own value is
 * `authored`. Between its ends a row moves evenly in those units, and
 * exposure is the ln of a gain.
 */
export function rangeOn(
  mapping: AudioMappingEntry,
  authored: number | undefined,
): [number, number] {
  const { target, range } = mapping
  if (mapping.relative !== true || !isRelativeTarget(target)) return range
  const own = authored ?? unit(target)
  const scaled = (factor: number) =>
    target.param === 'zoom'
      ? own * factor
      : own + Math.log(factor > 0 ? factor : BLACK_FACTOR)
  return [scaled(range[0]), scaled(range[1])]
}

/**
 * A saved row restated as factors on `authored`, the value its flame has: it
 * plays over the values it was saved with, and follows the flame from then
 * on. Any other row comes back as it is.
 */
export function restatedRow(
  mapping: AudioMappingEntry,
  authored: number | undefined,
): AudioMappingEntry {
  const { target, range } = mapping
  if (mapping.relative === true || !isRelativeTarget(target)) return mapping
  const own = authored ?? unit(target)
  const apart = (value: number) =>
    Math.max(-FARTHEST_EXPOSURE, Math.min(FARTHEST_EXPOSURE, value - own))
  // Four digits are far under what anyone can see, and readable in the editor.
  const factor = (value: number) =>
    Number(
      (target.param === 'zoom'
        ? value / own
        : Math.exp(apart(value))
      ).toPrecision(4),
    )
  return {
    ...mapping,
    range: [factor(range[0]), factor(range[1])],
    relative: true,
  }
}

/**
 * The range a new row on `target` starts with: `plain` where it sets values.
 * Where it scales, silence shows the flame as authored and the music adds.
 */
export function newRange(
  target: FlameTarget,
  plain: readonly [number, number],
): [number, number] {
  return isRelativeTarget(target) ? [1, 2] : [plain[0], plain[1]]
}

/**
 * `mapping` moved onto `target`. Factors and plain values do not translate,
 * so a row that changes from one to the other starts from a new range.
 */
export function withTarget(
  mapping: AudioMappingEntry,
  target: FlameTarget,
): AudioMappingEntry {
  const { relative: _, ...plain } = mapping
  const moved = { ...plain, target }
  return isRelativeRow(mapping) === isRelativeTarget(target)
    ? relativeRow(moved)
    : relativeRow({ ...moved, range: newRange(target, [0.5, 1.5]) })
}

/**
 * `value`, worked out on a flame whose own value was `from`, on one whose own
 * value is `to`: as far above or below it as before.
 */
export function carriedTo(
  target: FlameTarget,
  value: number,
  from: number,
  to: number,
): number {
  return target.kind === 'renderSetting' && target.param === 'zoom'
    ? (value * to) / from
    : value + (to - from)
}
