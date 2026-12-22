import { isFlameGraphWithinLimits } from '@/flame/schema/flameSchema'
import { symmetryLayout, symmetryPreAffines, symmetryTransform, symmetryWeight, } from '@/flame/symmetry'
import { generateTransformId, generateVariationId, } from '@/flame/transformFunction'
import { registerCommand } from '../../registry'
import { num } from '../describeArgs'
import { graphCounts, isSymmetryControlOrigin, symmetryArgsError, symmetryTransformCount, } from './helpers'
import type { CommandContext } from '../../types'
import type { TransformId, VariationId } from '@/flame/schema/flameSchema'
import type { SymmetryType } from '@/flame/symmetryDetection'

const symmetryType = (type: unknown): SymmetryType =>
  type === 'dihedral' ? 'dihedral' : 'rotational'

/** Why `flame.applySymmetry` refuses: arguments a replay would refuse, or
 *  a set of transforms that would take the flame past the renderer's graph
 *  limits once the old set is gone. */
function symmetryRefusal(
  ctx: CommandContext,
  n: unknown,
  type: unknown,
  ids: unknown,
): string | undefined {
  const argsError = symmetryArgsError([n, type, ids])
  if (argsError) return argsError
  const count = symmetryTransformCount(n, type)
  const retained = graphCounts(
    ctx.flameDescriptor(),
    (transformId) => !transformId.startsWith('_sym__'),
  )
  return isFlameGraphWithinLimits(
    retained.transformCount + count,
    retained.totalVariationCount + count,
    Math.max(retained.largestVariationCount, count > 0 ? 1 : 0),
  )
    ? undefined
    : 'the symmetry would take the flame past the renderer limits'
}

registerCommand({
  id: 'flame.applySymmetry',
  describe: ([n, type]) => {
    const fold = num(n, 0)
    const kind = type === 'dihedral' ? 'dihedral' : 'rotational'
    return fold === undefined
      ? `Apply ${kind} symmetry`
      : `Apply ${fold}-fold ${kind} symmetry`
  },
  label: 'Apply Symmetry',
  description:
    'Replace the generated symmetry transforms with an n-fold rotational or dihedral set',
  validateReplayArgs(args) {
    return symmetryArgsError(args)
  },
  normalizeArgs(_ctx, [n, type, ids, origin]) {
    const count = symmetryTransformCount(n, type)
    const existing = Array.isArray(ids) ? ids : []
    const normalized = [
      n,
      type === 'dihedral' ? 'dihedral' : 'rotational',
      Array.from({ length: count }, (_, i) => {
        const pair = existing[i]
        return Array.isArray(pair) &&
          typeof pair[0] === 'string' &&
          typeof pair[1] === 'string'
          ? pair
          : [generateTransformId('sym'), generateVariationId()]
      }),
    ]
    return isSymmetryControlOrigin(origin)
      ? [...normalized, origin]
      : normalized
  },
  rejectArgs: (ctx, [n, type, ids]) => symmetryRefusal(ctx, n, type, ids),
  execute(ctx, n?: unknown, type?: unknown, ids?: unknown) {
    if (symmetryRefusal(ctx, n, type, ids) !== undefined) return
    const pairs = ids as [string, string][]
    ctx.setFlameDescriptor((draft) => {
      for (const tid of Object.keys(draft.transforms) as TransformId[]) {
        if (tid.startsWith('_sym__')) delete draft.transforms[tid]
      }
      // The same transforms applySymmetryToFlame writes, under the ids the
      // normalized args carry so a replay writes them again.
      const layout = symmetryLayout(draft)
      const weight = symmetryWeight(draft.transforms)
      symmetryPreAffines(n as number, symmetryType(type), layout).forEach(
        (preAffine, index) => {
          const pair = pairs[index]
          if (!pair) return
          draft.transforms[pair[0] as TransformId] = symmetryTransform(
            preAffine,
            weight,
            layout,
            pair[1] as VariationId,
          )
        },
      )
    }, 'Apply Symmetry')
  },
})
