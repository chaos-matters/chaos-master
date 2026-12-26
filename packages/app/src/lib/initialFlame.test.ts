// The flame the workspace opens on, and the one load that brings it again
// (lib/initialFlame.ts).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { examples } from '@/flame/examples'
import { example1 } from '@/flame/examples/example1'
import { deepClone } from '@/utils/clone'
import { resolveInitialFlame } from './initialFlame'

const welcome = deepClone(examples.example2)
const query = deepClone(examples.example3)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the flame the workspace opens on', () => {
  it('is a welcome flame that was ready, and its own hand-off is no load', () => {
    const initial = resolveInitialFlame({ welcome, query })
    expect(initial.flame.transforms).toEqual(welcome.transforms)
    expect(initial.isOpenedOn(welcome)).toBe(true)
  })

  it('is a link that was ready, and its own effect is no load', () => {
    const initial = resolveInitialFlame({ query })
    expect(initial.flame.transforms).toEqual(query.transforms)
    expect(initial.isOpenedOn(query)).toBe(true)
  })

  it('is the starter flame otherwise, and a link that arrives later is a load', () => {
    const initial = resolveInitialFlame({})
    expect(initial.flame).toBe(example1)
    expect(initial.isOpenedOn(query)).toBe(false)
  })

  it('is asked once: the same flame handed over again later is a load', () => {
    const initial = resolveInitialFlame({ welcome })
    expect(initial.isOpenedOn(welcome)).toBe(true)
    expect(initial.isOpenedOn(welcome)).toBe(false)
  })

  it('says so when it is opened on, so a finished take can be detached', () => {
    const onOpenedOn = vi.fn()
    const initial = resolveInitialFlame({ query, onOpenedOn })
    initial.isOpenedOn(deepClone(query))
    expect(onOpenedOn).not.toHaveBeenCalled()
    initial.isOpenedOn(query)
    expect(onOpenedOn).toHaveBeenCalledOnce()
  })

  it('is not a copy of that flame, which is a load like any other', () => {
    const initial = resolveInitialFlame({ welcome })
    expect(initial.isOpenedOn(deepClone(welcome))).toBe(false)
  })

  it('falls back to the starter flame past a link that is not a flame', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const initial = resolveInitialFlame({ query: { not: 'a flame' } })
    expect(initial.flame).toBe(example1)
    expect(initial.isOpenedOn({ not: 'a flame' })).toBe(false)
  })
})
