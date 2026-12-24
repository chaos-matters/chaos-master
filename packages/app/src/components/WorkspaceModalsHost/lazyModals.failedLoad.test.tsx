/**
 * A window whose code does not arrive: the connection is gone, or a new
 * release replaced the files the open page asks for. The click used to do
 * nothing, then and ever after. Now it says so and the next click asks again.
 */
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLazyDiscordShareModal, WINDOW_NOT_LOADED_MESSAGE, } from './lazyModals'

const { showToast, load, shown } = vi.hoisted(() => ({
  showToast: vi.fn(),
  load: { fails: true },
  shown: vi.fn(() => Promise.resolve('shared')),
}))

vi.mock('@/contexts/ToastContext', () => ({
  useOptionalToast: () => ({ showToast }),
}))

// The factory throws while the network is "down", as the import would.
vi.mock('@/components/DiscordShareModal/DiscordShareModal', () => ({
  get createDiscordShareModal() {
    if (load.fails) throw new TypeError('Failed to fetch the module')
    return () => ({ showDiscordShareModal: shown })
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a window that does not load', () => {
  it('says so, opens nothing, and loads on the next click', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { showDiscordShareModal } = createRoot(() =>
      createLazyDiscordShareModal(),
    )
    const options = {} as never

    await expect(showDiscordShareModal(options)).resolves.toBeUndefined()
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      WINDOW_NOT_LOADED_MESSAGE,
      8000,
    )
    expect(shown).not.toHaveBeenCalled()

    load.fails = false
    await expect(showDiscordShareModal(options)).resolves.toBe('shared')
    expect(showToast).toHaveBeenCalledOnce()
  })
})
