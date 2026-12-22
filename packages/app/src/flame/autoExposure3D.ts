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
