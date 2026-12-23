// Pins the one show-mode signal: it starts and ends on request, a blocker
// keeps it from starting, and taking the blocker away lets it start again.
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it } from 'vitest'
import { blockShowMode, enterShowMode, exitShowMode, showMode, showModeBlocked, toggleShowMode, } from './showMode'

const unblock: (() => void)[] = []

afterEach(() => {
  exitShowMode()
  for (const release of unblock.splice(0)) release()
})

describe('show mode', () => {
  it('starts off, and starts and ends on request', () => {
    expect(showMode()).toBe(false)
    expect(enterShowMode()).toBe(true)
    expect(showMode()).toBe(true)
    exitShowMode()
    expect(showMode()).toBe(false)
  })

  it('toggles', () => {
    toggleShowMode()
    expect(showMode()).toBe(true)
    toggleShowMode()
    expect(showMode()).toBe(false)
  })

  it('does not start while a blocker holds', () => {
    const [busy, setBusy] = createSignal(true)
    unblock.push(blockShowMode(busy))
    expect(showModeBlocked()).toBe(true)
    expect(enterShowMode()).toBe(false)
    toggleShowMode()
    expect(showMode()).toBe(false)

    setBusy(false)
    expect(showModeBlocked()).toBe(false)
    expect(enterShowMode()).toBe(true)
  })

  it('starts again once the blocker is taken away', () => {
    const release = blockShowMode(() => true)
    expect(enterShowMode()).toBe(false)
    release()
    expect(enterShowMode()).toBe(true)
  })
})
