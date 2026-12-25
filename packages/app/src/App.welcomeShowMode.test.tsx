/**
 * Show mode waits for the welcome screen to go: H pressed over it hid the
 * controls of an editor nobody had seen yet.
 */
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterShowMode, exitShowMode, showModeBlocked } from './stores/showMode'

const { Wrappers } = await import('./App')

describe('show mode under the welcome screen', () => {
  afterEach(() => {
    exitShowMode()
    vi.restoreAllMocks()
  })

  it('does not start', () => {
    // Constructing the app logs what happy-dom lacks (WebGPU, IndexedDB);
    // App.integration.test.tsx says why that noise is expected.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const dispose = createRoot((d) => {
      Wrappers()
      return d
    })
    expect(enterShowMode()).toBe(false)

    dispose()
    expect(showModeBlocked()).toBe(false)
  })
})
