import { generateSeededRandomFlame, mutateFlameSeeded, MUTATION_PRESETS, } from '@/flame/randomize'
import { isFlameGraphWithinLimits, isSafeFlameEntityId, MAX_FLAME_TRANSFORMS, tryValidateFlame, } from '@/flame/schema/flameSchema'
import { isVariationTypeFor, randomFlameVariationTypes, } from '@/flame/variationRegistry'
import { recorderStream } from '@/recorder/recorder'
import { snapshotOrigin, snapshotOriginLabel } from '@/recorder/snapshotOrigin'
import { DEFAULT_SEAT } from '@/seats/seatId'
import { deepClone } from '@/utils/clone'
import { registerCommand } from '../registry'
import { TOO_LARGE_REFUSAL } from './flame/helpers'
import type { CommandContext } from '../types'
import type { GenerateRandomFlameConfig, MutateFlameOptions, } from '@/flame/randomize'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { Dims } from '@/flame/variationRegistry'

/**
 * Deterministic primitives behind Generate/Mutate. normalizeArgs pins a
 * concrete seed AND the full config into the args, so the command is
 * deterministic and a take saved with a seeded step still replays. A live run
 * does not leave the seed in a take, though: see `recordGeneratedFlame`. The
 * workspace's Generate/Mutate handlers add UI-owned behavior on top
 * (randomizer thumbnail history, per-field render-settings randomization, the
 * sidebar's variation-category selection) and record their result the same
 * way, through `flame.load`.
 */

/** One draw of ambient randomness, pinned into the recorded args. */
function mintSeed(): number {
  return Math.floor(Math.random() * 0x1_0000_0000)
}

/** The randomizer card's baseline generation shape, drawing from General and
 *  Blur like the card does. (An empty `allowedVariations` would mean the full
 *  pool — symmetry and post variations included, which render black on a
 *  fresh transform until someone tunes them.)
 *
 *  Exported because `asGenerateConfig` accepts only a COMPLETE config — a
 *  partial `{ dimensions: 3 }` fails every one of its checks and falls back to
 *  the flame's current dimension, silently. A caller that wants to randomize
 *  at a chosen dimension has to hand over the whole shape. */
export function generateDefaults(dimensions: Dims): GenerateRandomFlameConfig {
  return {
    strength: 0.5,
    minTransforms: 2,
    maxTransforms: 4,
    minVariations: 1,
    maxVariations: 2,
    allowedVariations: randomFlameVariationTypes(dimensions),
    dimensions,
  }
}

const MUTATE_DEFAULTS: MutateFlameOptions = {
  mutateAffine: true,
  affineMode: 'smart',
  mutateVariations: 'modify',
  mutateColors: true,
  ...MUTATION_PRESETS.Moderate,
}

export const MAX_GENERATED_TRANSFORMS = 10
export const MAX_GENERATED_VARIATIONS_PER_TRANSFORM = 10
const MAX_ALLOWED_VARIATIONS = 512
const MAX_SELECTED_TRANSFORMS = MAX_FLAME_TRANSFORMS

const GENERATE_CONFIG_KEYS = new Set([
  'strength',
  'minTransforms',
  'maxTransforms',
  'minVariations',
  'maxVariations',
  'allowedVariations',
  'dimensions',
])

const MUTATION_OPTION_KEYS = new Set([
  'mutateAffine',
  'affineMode',
  'mutateVariations',
  'mutateColors',
  'affineMutationRate',
  'variationWeightRate',
  'variationSwapChance',
  'colorMutationRate',
  'addTransformChance',
  'removeTransformChance',
  'selectedTransformIds',
])

function hasOnlyKeys(input: Record<string, unknown>, allowed: Set<string>) {
  return Object.keys(input).every((key) => allowed.has(key))
}

function asGenerateConfig(
  value: unknown,
  fallbackDimensions?: Dims,
): GenerateRandomFlameConfig | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }
  const input = value as Record<string, unknown>
  if (!hasOnlyKeys(input, GENERATE_CONFIG_KEYS)) return undefined
  const dimensions =
    input.dimensions === 2 || input.dimensions === 3
      ? input.dimensions
      : fallbackDimensions
  const strength = input.strength
  const minTransforms = input.minTransforms
  const maxTransforms = input.maxTransforms
  const minVariations = input.minVariations
  const maxVariations = input.maxVariations
  const allowedVariations = input.allowedVariations
  if (
    typeof strength !== 'number' ||
    dimensions === undefined ||
    !Number.isFinite(strength) ||
    strength < 0 ||
    strength > 1 ||
    !Number.isInteger(minTransforms) ||
    !Number.isInteger(maxTransforms) ||
    !Number.isInteger(minVariations) ||
    !Number.isInteger(maxVariations) ||
    (minTransforms as number) < 1 ||
    (maxTransforms as number) < (minTransforms as number) ||
    (maxTransforms as number) > MAX_GENERATED_TRANSFORMS ||
    (minVariations as number) < 1 ||
    (maxVariations as number) < (minVariations as number) ||
    (maxVariations as number) > MAX_GENERATED_VARIATIONS_PER_TRANSFORM ||
    !isFlameGraphWithinLimits(
      maxTransforms as number,
      (maxTransforms as number) * (maxVariations as number),
      maxVariations as number,
    ) ||
    !Array.isArray(allowedVariations) ||
    allowedVariations.length > MAX_ALLOWED_VARIATIONS ||
    new Set(allowedVariations).size !== allowedVariations.length ||
    !allowedVariations.every(
      (entry) =>
        typeof entry === 'string' && isVariationTypeFor(dimensions, entry),
    )
  ) {
    return undefined
  }
  return {
    strength,
    minTransforms: minTransforms as number,
    maxTransforms: maxTransforms as number,
    minVariations: minVariations as number,
    maxVariations: maxVariations as number,
    allowedVariations:
      allowedVariations as GenerateRandomFlameConfig['allowedVariations'],
    dimensions,
  }
}

function asMutationOptions(value: unknown): MutateFlameOptions | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }
  const input = value as Record<string, unknown>
  if (!hasOnlyKeys(input, MUTATION_OPTION_KEYS)) return undefined
  const rate = (key: string, max = 1) =>
    input[key] === undefined ||
    (typeof input[key] === 'number' &&
      Number.isFinite(input[key]) &&
      input[key] >= 0 &&
      input[key] <= max)
  const selected = input.selectedTransformIds
  if (
    typeof input.mutateAffine !== 'boolean' ||
    (input.affineMode !== 'smart' && input.affineMode !== 'full') ||
    (input.mutateVariations !== 'modify' &&
      input.mutateVariations !== 'all' &&
      input.mutateVariations !== 'none') ||
    typeof input.mutateColors !== 'boolean' ||
    !rate('affineMutationRate') ||
    !rate('variationWeightRate') ||
    !rate('variationSwapChance') ||
    !rate('colorMutationRate') ||
    !rate('addTransformChance', 0.3) ||
    !rate('removeTransformChance', 0.3) ||
    (selected !== undefined &&
      (!Array.isArray(selected) ||
        selected.length > MAX_SELECTED_TRANSFORMS ||
        new Set(selected).size !== selected.length ||
        !selected.every((entry) => isSafeFlameEntityId(entry))))
  ) {
    return undefined
  }
  return {
    mutateAffine: input.mutateAffine,
    affineMode: input.affineMode,
    mutateVariations: input.mutateVariations,
    mutateColors: input.mutateColors,
    ...(input.affineMutationRate === undefined
      ? {}
      : { affineMutationRate: input.affineMutationRate as number }),
    ...(input.variationWeightRate === undefined
      ? {}
      : { variationWeightRate: input.variationWeightRate as number }),
    ...(input.variationSwapChance === undefined
      ? {}
      : { variationSwapChance: input.variationSwapChance as number }),
    ...(input.colorMutationRate === undefined
      ? {}
      : { colorMutationRate: input.colorMutationRate as number }),
    ...(input.addTransformChance === undefined
      ? {}
      : { addTransformChance: input.addTransformChance as number }),
    ...(input.removeTransformChance === undefined
      ? {}
      : { removeTransformChance: input.removeTransformChance as number }),
    ...(selected === undefined
      ? {}
      : { selectedTransformIds: [...(selected as string[])] }),
  }
}

/**
 * Shared by `normalizeArgs` and `execute` so the two can never drift, and
 * idempotent: re-running it on already-normalized args (the registry path)
 * returns them unchanged, while a direct `execute()` call still gets sane
 * values.
 */
function resolveSeededArgs(
  ctx: CommandContext,
  seed: unknown,
  config: unknown,
): [number, GenerateRandomFlameConfig] {
  const dims = (ctx.flameDescriptor().renderSettings.dimensions ?? 2) as 2 | 3
  return [
    typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : mintSeed(),
    asGenerateConfig(config, dims) ?? generateDefaults(dims),
  ]
}

/**
 * What a live Randomize or Mutate leaves in a running take: the flame it made,
 * as a `flame.load` with the origin the desktop card records, so the step
 * still reads "Randomize Flame" or "Mutate Flame". A seed replays through the
 * generator of the app that replays it, and a later change to that generator
 * would rebuild another flame.
 *
 * Once, here, for every caller: the phone rail, the tablet deck, the agent
 * tools and `execute_command`. The recorder ignores the call while a replay or
 * a video runs the command, so a take saved with seeds still replays them.
 */
function recordGeneratedFlame(
  ctx: CommandContext,
  kind: 'flame.randomize' | 'flame.mutate',
  flame: FlameDescriptor,
): void {
  const origin = snapshotOrigin(kind)
  const label = snapshotOriginLabel(origin)
  // The palette stash as the command left it: empty in the editor.
  const paletteRestoreColors = deepClone(ctx.paletteRestoreColors?.() ?? {})
  recorderStream(ctx.seatId ?? DEFAULT_SEAT).replaceCurrentRecordedAction(
    'flame.load',
    [deepClone(flame), label, paletteRestoreColors, origin],
    label,
    kind,
  )
}

/** Puts `flame` in place of the current one. In the editor the palette
 *  stash empties with it, as it does for the desktop card's Randomize: the
 *  colours from before the old flame's palette are not the new flame's. */
function replaceFlame(
  ctx: CommandContext,
  flame: FlameDescriptor,
  description: string,
): void {
  const write = () => {
    ctx.setFlameDescriptor(() => flame, description)
  }
  if (ctx.withNewFlame) ctx.withNewFlame(description, write)
  else write()
}

/** The flame `seed` and `config` generate, or undefined when it does not
 *  validate (a graph past the renderer limits). */
function randomizedFlame(
  ctx: CommandContext,
  seed: unknown,
  config: unknown,
): FlameDescriptor | undefined {
  const [s, cfg] = resolveSeededArgs(ctx, seed, config)
  // The seeded generator is the benchmark's, and its description says so.
  // The benchmark hashes the flame with it, so it is dropped here, where the
  // flame becomes the person's: their share card, the phone's flame card and
  // a Discord showcase all read it.
  const seeded = generateSeededRandomFlame(cfg, s)
  return tryValidateFlame({
    ...seeded,
    metadata: { ...seeded.metadata, description: '' },
  })
}

/** The current flame mutated by `seed`, or undefined when the result does
 *  not validate. */
function mutatedFlame(
  ctx: CommandContext,
  seed: unknown,
  config: unknown,
  options: unknown,
): FlameDescriptor | undefined {
  const [s, cfg] = resolveSeededArgs(ctx, seed, config)
  const opts = asMutationOptions(options) ?? MUTATE_DEFAULTS
  return tryValidateFlame(
    mutateFlameSeeded(deepClone(ctx.flameDescriptor()), cfg, opts, s),
  )
}

registerCommand({
  id: 'flame.randomize',
  describe: () => 'Randomize the flame',
  label: 'Randomize Flame',
  description:
    'Replace the flame with a generated one — deterministic per seed',
  validateReplayArgs(args) {
    if (args.length !== 2) return 'randomize expects a seed and config'
    const [seed, config] = args
    if (
      typeof seed !== 'number' ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 0xffff_ffff
    ) {
      return 'seed must be an unsigned 32-bit integer'
    }
    return asGenerateConfig(config) ? undefined : 'invalid generator config'
  },
  normalizeArgs(ctx, [seed, config]) {
    return resolveSeededArgs(ctx, seed, config)
  },
  // Generating is cheap (about 1.5 ms for twelve transforms), so the flame a
  // seed makes is built once to refuse and again to apply.
  rejectArgs: (ctx, [seed, config]) =>
    randomizedFlame(ctx, seed, config) ? undefined : TOO_LARGE_REFUSAL,
  execute(ctx, seed?: unknown, config?: unknown) {
    // Built OUTSIDE the setter: the setter must stay pure (it runs once
    // under produceWithPatches, but purity is the contract).
    const generated = randomizedFlame(ctx, seed, config)
    if (!generated) return
    replaceFlame(ctx, generated, 'Randomize Flame')
    recordGeneratedFlame(ctx, 'flame.randomize', ctx.flameDescriptor())
  },
})

registerCommand({
  id: 'flame.mutate',
  describe: () => 'Mutate the flame',
  label: 'Mutate Flame',
  description:
    'Mutate the current flame — deterministic per seed and input flame',
  validateReplayArgs(args) {
    if (args.length !== 3) {
      return 'mutate expects a seed, generator config, and mutation options'
    }
    const [seed, config, options] = args
    if (
      typeof seed !== 'number' ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 0xffff_ffff
    ) {
      return 'seed must be an unsigned 32-bit integer'
    }
    if (!asGenerateConfig(config)) return 'invalid generator config'
    return asMutationOptions(options) ? undefined : 'invalid mutation options'
  },
  normalizeArgs(ctx, [seed, config, options]) {
    return [...resolveSeededArgs(ctx, seed, config), options ?? MUTATE_DEFAULTS]
  },
  rejectArgs: (ctx, [seed, config, options]) =>
    mutatedFlame(ctx, seed, config, options) ? undefined : TOO_LARGE_REFUSAL,
  execute(ctx, seed?: unknown, config?: unknown, options?: unknown) {
    const validated = mutatedFlame(ctx, seed, config, options)
    if (!validated) return
    replaceFlame(ctx, validated, 'Mutate Flame')
    recordGeneratedFlame(ctx, 'flame.mutate', ctx.flameDescriptor())
  },
})
