import { DEFAULT_BLEND_WEIGHT } from '@/flame/blend'
import { examples } from '@/flame/examples'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { tryValidateTransformColorSnapshot } from '@/recorder/schema'
import { snapshotOriginForCommand, snapshotOriginLabel, tryValidateSnapshotOrigin, } from '@/recorder/snapshotOrigin'
import { deepClone } from '@/utils/clone'
import { registerCommand } from '../../registry'
import { heldFirstArg, heldSetting, projectRenderSetting, } from '../settingDomain'
import { isAbsentRef, isPlainRecord } from './helpers'

registerCommand({
  id: 'flame.loadPreset',
  label: 'Load Preset',
  description: 'Load an example flame by its key name',
  execute(ctx, presetName?: unknown) {
    const name = typeof presetName === 'string' ? presetName : 'initExample'
    const flame = examples[name as keyof typeof examples]
    if (flame) {
      ctx.setFlameDescriptor(() => deepClone(flame))
    }
  },
})

registerCommand({
  id: 'flame.setBlendWeight',
  label: 'Set Blend Weight',
  description: 'Set the blend weight for crossfading (0-1)',
  coalesceKey: () => 'blendWeight',
  normalizeArgs: heldFirstArg('blendWeight'),
  execute(ctx, weight?: unknown) {
    const w = heldSetting(ctx, 'blendWeight', weight, 0)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.blendWeight = w
    }, 'Blend Weight')
  },
})

/**
 * The partner and, when the caller names one, the weight, as one history
 * entry. A weight the caller names always wins. Without one, a document that
 * already has a weight keeps it, whether or not it had a partner, so a weight
 * set first survives the partner that follows. Only a document with no weight
 * at all gets the default: the weight the gallery previews a partner at, so a
 * take recorded before picks carried their weight replays to what its viewer
 * saw.
 */
registerCommand({
  id: 'flame.setBlendFlame',
  label: 'Set Blend Flame',
  description: `Set or clear the flame being blended with (null clears). An optional second argument sets the weight (0-1); without it, the document keeps the weight it has, and one with no weight yet gets ${DEFAULT_BLEND_WEIGHT}`,
  normalizeArgs: (ctx, args) =>
    args.length === 2
      ? [args[0], projectRenderSetting(ctx, 'blendWeight', args[1])]
      : args,
  rejectArgs: (_ctx, [flame]) =>
    isAbsentRef(flame) || tryValidateFlame(deepClone(flame))
      ? undefined
      : 'the blend partner is not a valid flame',
  execute(ctx, flame?: unknown, weight?: unknown) {
    const next = isAbsentRef(flame) ? undefined : tryValidateFlame(flame)
    if (!isAbsentRef(flame) && !next) return
    const named =
      typeof weight === 'number' && Number.isFinite(weight)
        ? heldSetting(ctx, 'blendWeight', weight, 0)
        : undefined
    ctx.setFlameDescriptor(
      (draft) => {
        if (next === undefined) delete draft.renderSettings.blendFlame
        else draft.renderSettings.blendFlame = next
        if (named !== undefined) {
          draft.renderSettings.blendWeight = named
        } else if (
          next !== undefined &&
          draft.renderSettings.blendWeight === undefined
        ) {
          draft.renderSettings.blendWeight = DEFAULT_BLEND_WEIGHT
        }
      },
      next ? 'Set Blend Flame' : 'Remove Blend Flame',
    )
  },
})

registerCommand({
  id: 'flame.setupMorph',
  label: 'Morph Setup',
  description:
    'Make this flame the blend partner at full weight, ready for a morph animation',
  rejectArgs: (_ctx, [endFlame]) =>
    tryValidateFlame(deepClone(endFlame))
      ? undefined
      : 'the morph target is not a valid flame',
  execute(ctx, endFlame?: unknown) {
    const next = tryValidateFlame(endFlame)
    if (!next) return
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.blendFlame = next
      draft.renderSettings.blendWeight = 1
    }, 'Morph Setup')
  },
})

registerCommand({
  id: 'flame.reset',
  label: 'Reset Flame',
  description: 'Reset flame to default starting state (initExample)',
  execute(ctx) {
    ctx.setFlameDescriptor(() => deepClone(examples.initExample))
  },
})

registerCommand({
  id: 'flame.load',
  label: 'Load Flame',
  description:
    'Replace the whole document — opening a saved flame, an import, a bred child',
  describe: (args) =>
    snapshotOriginLabel(snapshotOriginForCommand('flame.load', args)) ??
    (typeof args[1] === 'string' && args[1] !== '' ? args[1] : undefined),
  validateReplayArgs(args) {
    if (args.length < 1 || args.length > 4) {
      return 'load expects a flame, optional label, palette snapshot, and semantic origin'
    }
    if (!tryValidateFlame(deepClone(args[0]))) {
      return 'flame descriptor is invalid'
    }
    if (
      args[1] !== undefined &&
      (typeof args[1] !== 'string' || args[1].length > 512)
    ) {
      return 'load label must be a short string'
    }
    if (args.length >= 3 && !tryValidateTransformColorSnapshot(args[2])) {
      return 'load palette provenance is invalid'
    }
    if (args.length === 4 && !tryValidateSnapshotOrigin(args[3])) {
      return 'load semantic origin is invalid'
    }
    return undefined
  },
  rejectArgs: (_ctx, [descriptor]) =>
    tryValidateFlame(deepClone(descriptor)) ? undefined : 'not a valid flame',
  execute(ctx, descriptor?: unknown, label?: unknown) {
    const flame = tryValidateFlame(deepClone(descriptor))
    if (!flame) return
    ctx.setFlameDescriptor(
      () => flame,
      typeof label === 'string' && label !== '' ? label : 'Load Flame',
    )
  },
})

const METADATA_FIELDS = ['name', 'author', 'description'] as const

function isMetadataField(
  field: unknown,
): field is (typeof METADATA_FIELDS)[number] {
  return METADATA_FIELDS.includes(field as (typeof METADATA_FIELDS)[number])
}

/** Why `flame.setMetadata` refuses: a patch of known text fields, or one
 *  field and its text. */
function metadataRefusal(field: unknown, value: unknown): string | undefined {
  if (isPlainRecord(field) && value === undefined) {
    const keys = Object.keys(field)
    return keys.length > 0 &&
      keys.every(
        (key) =>
          isMetadataField(key) &&
          typeof field[key] === 'string' &&
          field[key].length <= 16_384,
      )
      ? undefined
      : 'only the name, author and description can change, each as text'
  }
  if (!isMetadataField(field)) {
    return 'only the name, author and description can change'
  }
  return typeof value === 'string' ? undefined : `${field} takes text`
}

registerCommand({
  id: 'flame.setMetadata',
  label: 'Set Flame Metadata',
  description: 'Set the flame name, author or description',
  coalesceKey: ([field]) =>
    typeof field === 'string' ? `metadata:${field}` : undefined,
  describe: ([field]) =>
    typeof field === 'string' ? `Set flame ${field}` : 'Set flame metadata',
  rejectArgs: (_ctx, [field, value]) => metadataRefusal(field, value),
  execute(ctx, field?: unknown, value?: unknown) {
    if (metadataRefusal(field, value) !== undefined) return
    if (isPlainRecord(field) && value === undefined) {
      const keys = Object.keys(field)
      ctx.setFlameDescriptor((draft) => {
        draft.metadata ??= { name: '', description: '', author: '' }
        for (const key of keys) {
          draft.metadata[key as 'name' | 'author' | 'description'] = field[
            key
          ] as string
        }
      }, 'Flame Metadata')
      return
    }
    if (!isMetadataField(field) || typeof value !== 'string') return
    ctx.setFlameDescriptor((draft) => {
      draft.metadata ??= { name: '', description: '', author: '' }
      draft.metadata[field] = value
    }, 'Flame Metadata')
  },
})
