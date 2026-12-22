import { newDefaultTransform } from '@/flame/newTransform'
import { isSafeFlameEntityId, tryValidateFlame, } from '@/flame/schema/flameSchema'
import { generateVariationId } from '@/flame/transformFunction'
import { getVariationDefault } from '@/flame/variations/utils'
import { deepClone } from '@/utils/clone'
import { registerCommand } from '../../registry'
import { num, str } from '../describeArgs'
import { AFFINE_3D_KEYS, canAddTransform, isAbsentRef, isAffineLike, isKnownVariationType, normalizeTransformRef, resolveNewTransformId, resolveNewVariationId, resolveTransformKey, resolveVariationType, TOO_LARGE_REFUSAL, variationTypeMatchesCurrentFlame, } from './helpers'
import type { CommandContext } from '../../types'
import type { FlameDescriptor, TransformFunction, TransformId, } from '@/flame/schema/flameSchema'
import type { Dims } from '@/flame/variationRegistry'

const NOT_AN_AFFINE = 'an affine takes 6 numbers in 2D and 12 in 3D'

/** Why `flame.addTransform` refuses its arguments in this flame. */
function addTransformRefusal(
  ctx: CommandContext,
  variationType: unknown,
  transformId: unknown,
  variationId: unknown,
): string | undefined {
  const type = resolveVariationType(ctx, variationType)
  const tid = resolveNewTransformId(transformId)
  const vid = resolveNewVariationId(variationId)
  const flame = ctx.flameDescriptor()
  if (!variationTypeMatchesCurrentFlame(ctx, type)) {
    return `${type} does not work in this flame`
  }
  if (
    !isSafeFlameEntityId(tid) ||
    tid.startsWith('_sym__') ||
    !isSafeFlameEntityId(vid)
  ) {
    return 'the transform or variation id is not valid'
  }
  if (Object.hasOwn(flame.transforms, tid)) {
    return `the flame already has a transform ${tid}`
  }
  return canAddTransform(flame) ? undefined : TOO_LARGE_REFUSAL
}

registerCommand({
  id: 'flame.addTransform',
  describe: ([type]) =>
    `Add a transform${str(type) ? `: ${String(type)}` : ''}`,
  label: 'Add Transform',
  description: 'Add a new transform with an optional variation type',
  shortcut: 'Shift+T',
  validateReplayArgs(args) {
    if (args.length !== 3) {
      return 'addTransform expects a type, transform id and variation id'
    }
    const [variationType, transformId, variationId] = args
    if (!isKnownVariationType(variationType)) {
      return 'variation type is not registered'
    }
    if (!isSafeFlameEntityId(transformId) || transformId.startsWith('_sym__')) {
      return 'transform id is unsafe or reserved'
    }
    if (!isSafeFlameEntityId(variationId)) return 'variation id is unsafe'
    return undefined
  },
  normalizeArgs(ctx, [variationType, transformId, variationId]) {
    return [
      resolveVariationType(ctx, variationType),
      resolveNewTransformId(transformId),
      resolveNewVariationId(variationId),
    ]
  },
  rejectArgs: (ctx, [variationType, transformId, variationId]) =>
    addTransformRefusal(ctx, variationType, transformId, variationId),
  execute(
    ctx,
    variationType?: unknown,
    transformId?: unknown,
    variationId?: unknown,
  ) {
    const type = resolveVariationType(ctx, variationType)
    const tid = resolveNewTransformId(transformId)
    const vid = resolveNewVariationId(variationId)
    if (
      addTransformRefusal(ctx, variationType, transformId, variationId) !==
      undefined
    ) {
      return
    }
    ctx.setFlameDescriptor((draft) => {
      draft.transforms[tid] = {
        probability: 1,
        colorSpeed: 0.4,
        color: { x: 0, y: 0 },
        visible: true,
        preAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        postAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        variations: {
          [vid]: getVariationDefault(type, 1),
        },
      }
    })
  },
})

registerCommand({
  id: 'flame.removeTransform',
  label: 'Remove Transform',
  description: 'Remove a transform by id or index (0-based)',
  normalizeArgs(ctx, [ref]) {
    return [isAbsentRef(ref) ? ref : normalizeTransformRef(ctx, ref)]
  },
  execute(ctx, ref?: unknown) {
    if (isAbsentRef(ref)) return
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, ref)
      if (key) delete draft.transforms[key]
    })
  },
})

registerCommand({
  id: 'flame.setColorSpeed',
  describe: ([, speed]) => {
    const s = num(speed)
    return s === undefined ? 'Set a colour speed' : `Colour speed: ${s}`
  },
  label: 'Set Color Speed',
  description: 'Set the color speed of a specific transform',
  normalizeArgs(ctx, [transformRef, speed]) {
    return [normalizeTransformRef(ctx, transformRef), speed]
  },
  coalesceKey: ([transformRef]) => `colorSpeed:${String(transformRef)}`,
  execute(ctx, transformRef?: unknown, speed?: unknown) {
    const s = typeof speed === 'number' ? speed : 0.5
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      const transform = key ? draft.transforms[key] : undefined
      if (transform) {
        transform.colorSpeed = s
      }
    })
  },
})

registerCommand({
  id: 'flame.setProbability',
  describe: ([, probability]) => {
    const p = num(probability)
    return p === undefined
      ? 'Set a transform probability'
      : `Transform probability: ${p}`
  },
  label: 'Set Transform Probability',
  description: 'Set the probability weight of a transform by id or index',
  normalizeArgs(ctx, [transformRef, probability]) {
    return [normalizeTransformRef(ctx, transformRef), probability]
  },
  coalesceKey: ([transformRef]) => `probability:${String(transformRef)}`,
  execute(ctx, transformRef?: unknown, probability?: unknown) {
    const p = typeof probability === 'number' ? probability : 1
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      const t = key ? draft.transforms[key] : undefined
      if (t) t.probability = p
    })
  },
})

registerCommand({
  id: 'flame.setAffine',
  describe: ([, which, param, value]) => {
    const p = str(param)
    const v = num(value, 3)
    if (p === undefined || v === undefined) return 'Set an affine coefficient'
    return `${which === 'post' ? 'Post' : 'Pre'}-affine ${p}: ${v}`
  },
  label: 'Set Affine Coefficient',
  description: 'Set a pre/post affine coefficient on a transform',
  normalizeArgs(ctx, [transformRef, affineType, param, value]) {
    return [normalizeTransformRef(ctx, transformRef), affineType, param, value]
  },
  coalesceKey: ([transformRef, affineType, param]) =>
    `affine:${String(transformRef)}:${String(affineType)}:${String(param)}`,
  execute(
    ctx,
    transformRef?: unknown,
    affineType?: unknown,
    param?: unknown,
    value?: unknown,
  ) {
    const type =
      typeof affineType === 'string' && affineType === 'post'
        ? 'postAffine'
        : 'preAffine'
    const p = typeof param === 'string' ? param : 'a'
    const v = typeof value === 'number' ? value : 1
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      const t = key ? draft.transforms[key] : undefined
      if (t && p in t[type]) {
        ;(t[type] as Record<string, number>)[p] = v
      }
    })
  },
})

registerCommand({
  id: 'flame.setTransformColor',
  describe: ([, x, y]) => {
    const cx = num(x)
    const cy = num(y)
    return cx === undefined || cy === undefined
      ? 'Set a transform colour'
      : `Transform colour: ${cx}, ${cy}`
  },
  label: 'Set Transform Color',
  description: 'Set the color x/y coordinates of a transform',
  normalizeArgs(ctx, [transformRef, x, y, origin]) {
    const normalized = [normalizeTransformRef(ctx, transformRef), x, y]
    return origin === 'grid' ||
      origin === 'x' ||
      origin === 'y' ||
      origin === 'randomize' ||
      origin === 'card-randomize' ||
      origin === 'reset'
      ? [...normalized, origin]
      : normalized
  },
  coalesceKey: ([transformRef, , , origin]) =>
    `color:${String(transformRef)}:${typeof origin === 'string' ? origin : 'grid'}`,
  execute(ctx, transformRef?: unknown, x?: unknown, y?: unknown) {
    const cx = typeof x === 'number' ? x : 0
    const cy = typeof y === 'number' ? y : 0
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      const t = key ? draft.transforms[key] : undefined
      if (t) t.color = { x: cx, y: cy }
    })
  },
})

registerCommand({
  id: 'flame.clearTransforms',
  label: 'Clear Transforms',
  description: 'Remove all transforms to start from a blank canvas',
  execute(ctx) {
    ctx.setFlameDescriptor((draft) => {
      draft.transforms = {}
    })
  },
})

registerCommand({
  id: 'flame.setTransformVisible',
  label: 'Set Transform Visibility',
  description: 'Show or hide a transform',
  normalizeArgs(ctx, [transformRef, visible]) {
    return [normalizeTransformRef(ctx, transformRef), visible === true]
  },
  execute(ctx, transformRef?: unknown, visible?: unknown) {
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      const transform = key ? draft.transforms[key] : undefined
      if (transform) transform.visible = visible === true
    }, 'Toggle Transform')
  },
})

registerCommand({
  id: 'flame.deleteTransform',
  describe: () => 'Delete a transform',
  label: 'Delete Transform',
  description:
    'Delete a transform, or reset it to a blank one when it is the last',
  validateReplayArgs(args) {
    if (args.length !== 2) {
      return 'deleteTransform expects a transform id and reset variation id'
    }
    if (!isSafeFlameEntityId(args[0])) return 'transform id is unsafe'
    if (!isSafeFlameEntityId(args[1])) return 'reset variation id is unsafe'
    return undefined
  },
  normalizeArgs(ctx, [transformRef, resetVariationId]) {
    return [
      normalizeTransformRef(ctx, transformRef),
      typeof resetVariationId === 'string' && resetVariationId !== ''
        ? resetVariationId
        : generateVariationId(),
    ]
  },
  rejectArgs: (_ctx, [, resetVariationId]) =>
    isSafeFlameEntityId(resolveNewVariationId(resetVariationId))
      ? undefined
      : 'the new variation id is not valid',
  execute(ctx, transformRef?: unknown, resetVariationId?: unknown) {
    const dims = (ctx.flameDescriptor().renderSettings.dimensions ?? 2) as Dims
    const vid = resolveNewVariationId(resetVariationId)
    if (!isSafeFlameEntityId(vid)) return
    ctx.setFlameDescriptor((draft) => {
      const key = resolveTransformKey(draft.transforms, transformRef)
      if (!key) return
      if (Object.keys(draft.transforms).length === 1) {
        draft.transforms[key] = newDefaultTransform(dims, vid)
      } else {
        delete draft.transforms[key]
      }
    }, 'Delete Transform')
  },
})

/** The flame with `affine` as its final transform (absent clears it), or
 *  undefined when that flame does not validate. */
function withFinalTransform(
  ctx: CommandContext,
  affine: unknown,
): FlameDescriptor | undefined {
  const candidate = deepClone(ctx.flameDescriptor())
  candidate.finalTransform = isAbsentRef(affine)
    ? undefined
    : (deepClone(affine) as FlameDescriptor['finalTransform'])
  return tryValidateFlame(candidate)
}

registerCommand({
  id: 'flame.setFinalTransform',
  describe: ([affine]) =>
    affine === null || affine === undefined
      ? 'Clear the final transform'
      : 'Set the final transform',
  label: 'Set Final Transform',
  description: 'Set or clear the flame-wide final affine transform',
  normalizeArgs(_ctx, [affine, origin]) {
    return origin === 'grid' || origin === 'randomize'
      ? [affine, origin]
      : [affine]
  },
  coalesceKey: ([, origin]) =>
    `final-affine-matrix:${typeof origin === 'string' ? origin : 'grid'}`,
  rejectArgs: (ctx, [affine]) => {
    if (affine !== null && affine !== undefined && !isAffineLike(affine)) {
      return NOT_AN_AFFINE
    }
    return withFinalTransform(ctx, affine)
      ? undefined
      : 'the affine is not valid for this flame'
  },
  execute(ctx, affine?: unknown) {
    if (affine !== null && affine !== undefined && !isAffineLike(affine)) {
      return
    }
    const validated = withFinalTransform(ctx, affine)
    if (!validated) return
    const { finalTransform } = validated
    ctx.setFlameDescriptor((draft) => {
      if (finalTransform) draft.finalTransform = deepClone(finalTransform)
      else delete draft.finalTransform
    }, 'Final Transform')
  },
})

registerCommand({
  id: 'flame.setFinalAffine',
  describe: ([param, value]) => {
    const p = str(param)
    const v = num(value, 3)
    return p === undefined || v === undefined
      ? 'Set a final affine coefficient'
      : `Final affine ${p}: ${v}`
  },
  label: 'Set Final Affine Coefficient',
  description: 'Set one coefficient on the flame-wide final transform',
  coalesceKey: ([param]) => `final-affine:${String(param)}`,
  rejectArgs: (_ctx, [param, value]) => {
    if (typeof param !== 'string' || !AFFINE_3D_KEYS.includes(param)) {
      return `${String(param)} is not an affine coefficient`
    }
    return typeof value === 'number' && Number.isFinite(value)
      ? undefined
      : `${param} takes a number`
  },
  execute(ctx, param?: unknown, value?: unknown) {
    if (
      typeof param !== 'string' ||
      !AFFINE_3D_KEYS.includes(param) ||
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      return
    }
    ctx.setFlameDescriptor((draft) => {
      const affine = draft.finalTransform as Record<string, number> | undefined
      if (affine && Object.hasOwn(affine, param)) affine[param] = value
    }, 'Final Transform')
  },
})

registerCommand({
  id: 'flame.setTransformAffine',
  describe: ([, which]) =>
    `Reshape a transform (${which === 'post' ? 'post' : 'pre'}-affine)`,
  label: 'Set Transform Affine',
  description:
    "Replace a transform's whole pre- or post-affine (the affine editor's drag)",
  normalizeArgs(ctx, [transformRef, which, affine, origin]) {
    const normalized = [
      normalizeTransformRef(ctx, transformRef),
      which === 'post' ? 'post' : 'pre',
      affine,
    ]
    return origin === 'grid' || origin === 'randomize' || origin === 'reset'
      ? [...normalized, origin]
      : normalized
  },
  coalesceKey: ([transformRef, which, , origin]) =>
    `affineMatrix:${String(transformRef)}:${String(which)}:${typeof origin === 'string' ? origin : 'grid'}`,
  rejectArgs: (_ctx, [, , affine]) =>
    isAffineLike(affine) ? undefined : NOT_AN_AFFINE,
  execute(ctx, transformRef?: unknown, which?: unknown, affine?: unknown) {
    if (!isAffineLike(affine)) return
    const key = which === 'post' ? 'postAffine' : 'preAffine'
    const next = deepClone(affine) as TransformFunction['preAffine']
    ctx.setFlameDescriptor((draft) => {
      const tKey = resolveTransformKey(draft.transforms, transformRef)
      const transform = tKey ? draft.transforms[tKey] : undefined
      if (transform) transform[key] = next
    }, 'Affine')
  },
})

registerCommand({
  id: 'flame.setAllTransformColors',
  describe: ([colors]) => {
    const count =
      colors !== null && typeof colors === 'object'
        ? Object.keys(colors).length
        : 0
    return count === 0
      ? 'Randomize every transform colour'
      : `Randomize ${count} transform colours`
  },
  label: 'Randomize All Colors',
  description: 'Set every transform colour at once, by transform id',
  rejectArgs: (_ctx, [colors]) =>
    colors !== null && typeof colors === 'object'
      ? undefined
      : 'there are no transform colors to set',
  execute(ctx, colors?: unknown) {
    if (colors === null || typeof colors !== 'object') return
    const next = deepClone(colors) as Record<string, { x: number; y: number }>
    ctx.setFlameDescriptor((draft) => {
      for (const [tid, color] of Object.entries(next)) {
        const transform = draft.transforms[tid as TransformId]
        if (
          transform &&
          Number.isFinite(color?.x) &&
          Number.isFinite(color?.y)
        ) {
          transform.color = { x: color.x, y: color.y }
        }
      }
    }, 'Randomize All Colors')
  },
})
