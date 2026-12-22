import type { FlameDescriptor } from './schema/flameSchema'

/**
 * The exposure "Auto exposure on zoom" gives a 3D flame for how far away its
 * camera is, or undefined where the flame doesn't use it. The editor keeps
 * the document's exposure at it, and a video whose camera is steered draws its
 * frames with it.
 */
export function autoExposure3D(
  settings: FlameDescriptor['renderSettings'],
): number | undefined {
  if (!settings.autoExposure3D || (settings.dimensions ?? 2) !== 3) {
    return undefined
  }
  const radius = settings.camera3D?.radius ?? 0
  const ref = settings.autoExposure3DRefRadius
  if (radius <= 0 || ref <= 0) return undefined
  return (
    settings.autoExposure3DBase +
    settings.autoExposure3DStrength * Math.log(radius / ref)
  )
}

/** How far the exposure may sit from its target and still count as there. */
const FOLLOW_TOLERANCE = 1e-4

/**
 * The exposure Auto exposure writes into the document once its target has
 * moved to `target`, or undefined where it writes nothing: the flame doesn't
 * use it, or the exposure is already there.
 *
 * The rule runs when the target moves, never when the exposure does: an
 * exposure set by hand stays until the camera's distance or one of the rule's
 * own settings moves the target again. The editor's camera hook and the
 * artwork replay video both follow it this way.
 */
export function followAutoExposure3D(
  target: number | undefined,
  exposure: number,
): number | undefined {
  if (target === undefined) return undefined
  return Math.abs(target - exposure) > FOLLOW_TOLERANCE ? target : undefined
}
