/** The worlds someone kept, by id, on this device. */
import { createSignal } from 'solid-js'
import { ORB_PRESETS } from './orbPresets'
import type { OrbPreset } from './orbPresets'

const LOG_KEY = 'chaos-master-fractal-atlas-discoveries-v1'

function readLog(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]')
    return Array.isArray(value)
      ? ORB_PRESETS.filter((orb) => value.includes(orb.id)).map((orb) => orb.id)
      : []
  } catch {
    return []
  }
}

/** The kept worlds, and a switch that keeps or drops one and returns the
 *  notice to show for it. */
export function createDiscoveries() {
  const [discoveries, setDiscoveries] = createSignal(readLog())

  function toggleDiscovery(orb: OrbPreset): string {
    const wasKept = discoveries().includes(orb.id)
    const nextLog = wasKept
      ? discoveries().filter((id) => id !== orb.id)
      : [...discoveries(), orb.id]
    setDiscoveries(nextLog)
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(nextLog))
    } catch {
      return 'Storage is unavailable. Your discoveries will last for this visit.'
    }
    return wasKept
      ? `${orb.name} removed from your discoveries.`
      : `${orb.name} saved on this device.`
  }

  return [discoveries, toggleDiscovery] as const
}
