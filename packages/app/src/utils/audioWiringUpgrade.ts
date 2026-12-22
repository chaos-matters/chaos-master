// Takes wiring an older version saved into the open flame: a target that names
// its transform by position gets that transform's key, and an exposure or zoom
// row that holds plain values gets factors on the ones the flame has.
import { isPlainScalingRow, restatedRow } from './audioRelativeRows'
import { reconcileTransformTargets } from './audioTargetIds'
import { readTargetValue } from './audioTargets'
import type { AudioMappingEntry, TransformInfo } from './audioMapping'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

function lacksKeys({ target }: AudioMappingEntry): boolean {
  return (
    'transformIdx' in target &&
    (target.transformId === undefined ||
      (target.kind === 'variationWeight' && target.variationId === undefined))
  )
}

/** `flame`'s transforms as reconciliation reads them: key, position, variations. */
function transformsOf(flame: FlameDescriptor): TransformInfo[] {
  return Object.entries(flame.transforms).map(([id, transform], index) => ({
    id,
    index,
    label: id,
    variations: Object.entries(transform.variations).map(
      ([variationId, variation]) => ({ id: variationId, type: variation.type }),
    ),
  }))
}

/**
 * `wiring` as the workspace stores it for the open flame. A target with keys
 * keeps them, dangling ones included: the panel writes a deleted transform's
 * row back on every edit, and it must not land on the transform that took its
 * place. A row already in factors keeps them too. Wiring from another flame is
 * the caller's to adopt (`adoptImportedWiring`) before it gets here. Returns
 * `wiring` itself, and never reads the flame, when there is nothing to do.
 */
export function upgradeLegacyWiring<
  T extends { mappings: AudioMappingEntry[] },
>(wiring: T, flame: () => FlameDescriptor): T {
  const { mappings } = wiring
  if (!mappings.some((row) => lacksKeys(row) || isPlainScalingRow(row))) {
    return wiring
  }
  const open = flame()
  const upgraded = reconcileTransformTargets(mappings, transformsOf(open)).map(
    (row) => restatedRow(row, readTargetValue(open, row.target)),
  )
  return upgraded.every((row, index) => row === mappings[index])
    ? wiring
    : { ...wiring, mappings: upgraded }
}
