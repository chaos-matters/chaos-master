/**
 * What App.tsx hands MainWorkspace: the flame, animation and audio a share
 * link, Home or the welcome screen opens it on, and the hardware tier and
 * benchmark switches. In development, `logStoreInitDev` says which of them the
 * workspace opened on.
 */
import { IS_DEV } from '@/defaults'
import { recordKeys } from '@/utils/record'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { CustomVariationDef } from '@/flame/variations/custom/types'
import type { AudioMapping } from '@/utils/audioMappingTypes'
import type { HardwareTier } from '@/utils/hardwareTier'
import type { DecodedSharePayload } from '@/utils/jsonQueryParam'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

export type AppProps = {
  /**
   * Decoded shared payload. `importedCustomVariations` /
   * `alreadyOwnedCustomVariations` are runtime-only (set by the share-load path
   * in App.tsx, never serialized): respectively the custom variations
   * re-validated and registered transiently (offered to save via the consent
   * prompt), and the ones whose code already matches the user's saved library.
   */
  flameFromQuery?: DecodedSharePayload & {
    importedCustomVariations?: CustomVariationDef[]
    alreadyOwnedCustomVariations?: CustomVariationDef[]
  }
  /**
   * A single custom variation shared via a `?cv=` link, already re-validated and
   * transiently registered by App.tsx. `alreadyOwned` is true when the code
   * matches one already in the user's library. Runtime-only (never serialized).
   */
  sharedVariationFromQuery?: {
    def: CustomVariationDef
    alreadyOwned: boolean
  }
  flameFromWelcome?: () => FlameDescriptor | undefined
  welcomeTracks?: () => TimelineTrack[] | undefined
  /**
   * The timeline the seeded flame's animation was authored at, where the
   * seeding has one. A pick that carries none keeps the hand-off reset's
   * defaults.
   */
  welcomeConfig?: () => TimelineConfig | undefined
  /** The audio wiring a seeded Recents flame was kept with. */
  welcomeAudio?: () => AudioMapping | undefined
  /**
   * One-shot request from a Home "Explore" card: open the tool this flame was
   * curated to demonstrate, not just the flame. The value is the row's
   * `gallery_items.capability` — see `openCapability` in MainWorkspace for the mapping and
   * for which capabilities have no sensible programmatic open. Consumed and
   * cleared in the same effect that consumes `flameFromWelcome`.
   */
  capabilityFromHome?: () => string | undefined
  resetFlameFromWelcome?: () => void
  hardwareTier?: HardwareTier | null
  onHardwareTierChange?: (tier: HardwareTier) => void
  /** When true (driven by the `?benchmark` query param), open the benchmark
   *  dialog on mount so the user lands one click from running it. */
  autoOpenBenchmark?: boolean
  /** When true (`?benchmark=auto`), also start the run automatically. */
  autoStartBenchmark?: boolean
}

export function logStoreInitDev(
  props: AppProps,
  flameDescriptor: FlameDescriptor,
) {
  if (!IS_DEV) return
  console.info('[share:app] store initialized', {
    source: props.flameFromWelcome?.()
      ? 'welcome'
      : props.flameFromQuery?.flame
        ? 'query'
        : 'default',
    transformCount: recordKeys(flameDescriptor.transforms).length,
    firstColor: Object.values(flameDescriptor.transforms)[0]?.color,
    queryFlamePresent: !!props.flameFromQuery?.flame,
    queryAnimPresent: !!props.flameFromQuery?.animation,
  })
}
