// flame.randomize: what a person's random flame says about itself, against
// the benchmark's seeded reference flames, which must stay as they are.
import { describe, expect, it } from 'vitest'
import { createSeededSurpriseFlame } from '@/benchmarks/flameSources'
import { examples } from '@/flame/examples'
import { generateSeededRandomFlame } from '@/flame/randomize'
import { deepClone } from '@/utils/clone'
import { deriveOgMeta } from '@/utils/shareLink'
import { getCommand } from '../registry'
// Importing it also registers the commands.
import { generateDefaults } from './generate'
import type { CommandContext } from '../types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

function randomize(seed: number): FlameDescriptor {
  let flame = deepClone(Object.values(examples)[0]!) as FlameDescriptor
  const ctx = {
    flameDescriptor: () => flame,
    setFlameDescriptor: (updater: (draft: FlameDescriptor) => unknown) => {
      flame = (updater(deepClone(flame)) ?? flame) as FlameDescriptor
    },
  } as unknown as CommandContext
  const command = getCommand('flame.randomize')
  if (!command) throw new Error('flame.randomize is not registered')
  command.execute(ctx, seed, generateDefaults(2))
  return flame
}

describe('flame.randomize', () => {
  // The seed of a random flame seen shared from the phone, whose card read
  // "Deterministic benchmark flame generated from seed 1386900006."
  const seed = 1386900006

  it('gives a random flame no benchmark description, so its card describes the flame', () => {
    const flame = randomize(seed)
    const transforms = Object.keys(flame.transforms).length
    expect(flame.metadata.name).toBe(`Surprise ${seed}`)
    expect(flame.metadata.description).toBe('')
    expect(deriveOgMeta(flame)).toEqual({
      title: `Surprise ${seed}`,
      description: `${transforms} transform${transforms === 1 ? '' : 's'} • Created with Lumen Apeiron`,
    })
  })

  it('draws the same flame as before for its seed', () => {
    const reference = generateSeededRandomFlame(generateDefaults(2), seed)
    const flame = randomize(seed)
    expect(flame.transforms).toEqual(reference.transforms)
    expect(flame.renderSettings).toEqual(reference.renderSettings)
  })
})

describe('benchmark reference flames', () => {
  it('keep their description and so their digest', () => {
    const source = createSeededSurpriseFlame(82)
    expect(source.flame.metadata.description).toBe(
      'Deterministic benchmark flame generated from seed 82.',
    )
    // The digest hashes the whole flame, metadata included. Results saved
    // before this change are compared by it.
    expect(source.digest).toBe('cm-flame-v1:401642fa9df210f2')
  })
})
