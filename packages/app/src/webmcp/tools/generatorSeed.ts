// What randomize_flame and mutate_flame share: the seed a run uses, and the
// answer when the flame it makes is refused.

/** The seed the caller gave, or a random one. */
export function resolveSeed(rawSeed?: unknown): number {
  if (typeof rawSeed === 'number' && Number.isFinite(rawSeed)) {
    return rawSeed >>> 0
  }
  return Math.floor(Math.random() * 0x1_0000_0000)
}

/** The command refused what `seed` makes, and the flame is as it was. */
export function seedTooLarge(seed: number): { error: string } {
  return {
    error: `Seed ${seed} makes a flame with more transforms or variations than the app can draw. Nothing changed: try another seed.`,
  }
}
