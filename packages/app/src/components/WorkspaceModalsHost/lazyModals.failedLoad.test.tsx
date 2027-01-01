/**
 * A launcher whose window does not load: the click answers undefined, as when
 * nothing was chosen, and the next one asks again. lib/lazyWindow.test.tsx has
 * what the person sees meanwhile.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, expect, it, vi } from 'vitest'
import { Modal } from '@/components/Modal/Modal'
import { createLazyDiscordShareModal } from './lazyModals'

const { load, shown } = vi.hoisted(() => ({
  load: { fails: true },
  shown: vi.fn(() => Promise.resolve('shared')),
}))

// The factory throws while the network is "down", as the import would.
vi.mock('@/components/DiscordShareModal/DiscordShareModal', () => ({
  get createDiscordShareModal() {
    if (load.fails) throw new TypeError('Failed to fetch the module')
    return () => ({ showDiscordShareModal: shown })
  },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens nothing, and loads on the next click', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(null)))
  let launcher!: ReturnType<typeof createLazyDiscordShareModal>
  const Host = () => {
    launcher = createLazyDiscordShareModal()
    return null
  }
  render(() => (
    <Modal>
      <Host />
    </Modal>
  ))

  const first = launcher.showDiscordShareModal({} as never)
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
  await expect(first).resolves.toBeUndefined()
  expect(shown).not.toHaveBeenCalled()

  load.fails = false
  await expect(launcher.showDiscordShareModal({} as never)).resolves.toBe(
    'shared',
  )
})
