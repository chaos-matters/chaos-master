import type { FlameDescriptor } from './schema/flameSchema'

/**
 * The final transform a flame that has none renders with: the identity, in
 * the key layout of its dimensions (a-f in 2D, a-l in 3D). A keyframe, an
 * audio row and the sidebar each start from it.
 */
export function identityFinalTransform(
  dimensions: unknown,
): NonNullable<FlameDescriptor['finalTransform']> {
  return dimensions === 3
    ? { a: 1, b: 0, c: 0, d: 0, e: 0, f: 1, g: 0, h: 0, i: 0, j: 0, k: 1, l: 0 }
    : { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }
}
