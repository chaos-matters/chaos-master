// Where an exposure edit moves Auto exposure's base. With "Auto exposure on
// zoom" on in 3D, the exposure follows the camera's distance from a base
// (autoExposure3D.ts); an exposure someone sets moves that base, so the next
// zoom goes on from it. Every command that sets an exposure uses this module,
// and a take records the base beside the exposure.
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

type RenderSettings = FlameDescriptor['renderSettings']

/** The two fields an exposure edit moves under Auto exposure. */
export type AutoExposureBase = {
  autoExposure3DBase: number
  autoExposure3DRefRadius: number
}

/** The base at which the rule holds `exposure` where the camera is now. */
export function autoExposureBaseAt(
  rs: RenderSettings,
  exposure: number,
): AutoExposureBase {
  return {
    autoExposure3DBase: exposure,
    autoExposure3DRefRadius: rs.camera3D?.radius ?? 5,
  }
}

/** The base an exposure edit moves to, or undefined when Auto exposure is
 *  off, the flame is 2D, or `exposure` is not a number. */
export function autoExposureRebase(
  rs: RenderSettings,
  exposure: unknown,
): AutoExposureBase | undefined {
  return rs.autoExposure3D &&
    (rs.dimensions ?? 2) === 3 &&
    typeof exposure === 'number' &&
    Number.isFinite(exposure)
    ? autoExposureBaseAt(rs, exposure)
    : undefined
}

/** `value` as a recorded base, or undefined when it is not one. */
export function tryAutoExposureBase(
  value: unknown,
): AutoExposureBase | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const keys = Object.keys(value)
  const { autoExposure3DBase: base, autoExposure3DRefRadius: ref } =
    value as Record<string, unknown>
  return keys.length === 2 &&
    typeof base === 'number' &&
    Number.isFinite(base) &&
    typeof ref === 'number' &&
    Number.isFinite(ref) &&
    ref > 0
    ? { autoExposure3DBase: base, autoExposure3DRefRadius: ref }
    : undefined
}
