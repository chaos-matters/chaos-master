// randomize_flame and mutate_flame answer with an error when the generator
// made a flame the app cannot draw, instead of a success with a seed for a
// flame that never opened.
import '@/commands/builtins'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearWebMcpContext, setWebMcpContext } from '@/webmcp/contextBridge'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { mutateFlame } from './mutateFlame'
import { randomizeFlame } from './randomizeFlame'
import type * as Randomize from '@/flame/randomize'

// A generator that always overshoots: what it returns fails the schema.
vi.mock('@/flame/randomize', async (importOriginal) => ({
  ...(await importOriginal<typeof Randomize>()),
  generateSeededRandomFlame: () => ({ transforms: 'too many' }),
  mutateFlameSeeded: () => ({ transforms: 'too many' }),
}))

afterEach(() => {
  clearWebMcpContext()
})

describe('a generator that declines', () => {
  it('randomize_flame says so and leaves the flame', async () => {
    const ctx = createMockCommandContext()
    setWebMcpContext(ctx)
    const before = JSON.stringify(ctx.flameDescriptor())

    const result = await randomizeFlame.execute({ seed: 7 }, {})

    expect(result).toEqual({
      error:
        'Seed 7 makes a flame with more transforms or variations than the app can draw. Nothing changed: try another seed.',
    })
    expect(JSON.stringify(ctx.flameDescriptor())).toBe(before)
  })

  it('mutate_flame says so and leaves the flame', async () => {
    const ctx = createMockCommandContext()
    setWebMcpContext(ctx)
    const before = JSON.stringify(ctx.flameDescriptor())

    const result = await mutateFlame.execute({ seed: 7 }, {})

    expect(result).toEqual({
      error:
        'Seed 7 makes a flame with more transforms or variations than the app can draw. Nothing changed: try another seed.',
    })
    expect(JSON.stringify(ctx.flameDescriptor())).toBe(before)
  })
})
