/**
 * The Arena and the duel put themselves over the editor from a state the
 * workspace holds. When their code does not come, that state has to end, and
 * the editor must be there as before: it used to go down to the crash screen.
 */
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { createSignal, ErrorBoundary } from 'solid-js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Modal } from '@/components/Modal/Modal'
import { WorkspaceModalsHost } from './WorkspaceModalsHost'
import type { WorkspaceModalsHostProps } from './WorkspaceModalsHost'

const { endDuel } = vi.hoisted(() => ({ endDuel: vi.fn() }))

vi.mock('@/arcade/duelActions', () => ({ endDuelOnLoadFailure: endDuel }))
vi.mock('@/components/Arcade/PilotOverlay', () => ({
  PilotOverlay: () => null,
}))
vi.mock('@/components/SoftwareVersion/SoftwareVersion', () => ({
  SoftwareVersion: () => null,
}))
vi.mock('@/components/SpotlightTour/SpotlightTour', () => ({
  SpotlightTour: () => null,
}))
// Each throws as its import would once a release has replaced the file.
vi.mock('@/components/ArenaOverlay', () => ({
  get ArenaOverlay() {
    throw new TypeError('Failed to fetch the module')
  },
  get then(): undefined {
    throw new TypeError('Failed to fetch the module')
  },
}))
vi.mock('@/components/Duel/DuelStage', () => ({
  get DuelStage() {
    throw new TypeError('Failed to fetch the module')
  },
  get then(): undefined {
    throw new TypeError('Failed to fetch the module')
  },
}))

function mountHost(state: { arena?: boolean; duel?: boolean }) {
  const [showArena, setShowArena] = createSignal(state.arena === true)
  // The duel's own state, which changes while the duel shows.
  const [phase, setPhase] = createSignal(state.duel ? 'setup' : 'idle')
  const crashed = vi.fn(() => null)
  const props = {
    devCrashTest: () => false,
    duelShowing: () => phase() !== 'idle',
    showArena,
    onCloseArena: () => setShowArena(false),
    cmdContext: { the: 'context' },
  } as unknown as WorkspaceModalsHostProps
  render(() => (
    <Modal>
      <ErrorBoundary fallback={crashed}>
        <WorkspaceModalsHost {...props} />
      </ErrorBoundary>
    </Modal>
  ))
  return { showArena, crashed, setPhase }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(null)))
})
afterEach(() => {
  cleanup()
  endDuel.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('closes the Arena once its message is closed', async () => {
  const { showArena, crashed } = mountHost({ arena: true })
  await screen.findByRole('alert')
  expect(showArena()).toBe(true)

  fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
  await waitFor(() => {
    expect(showArena()).toBe(false)
  })
  expect(crashed).not.toHaveBeenCalled()
})

it('ends the duel, once, whatever phase it gets to meanwhile', async () => {
  const { crashed, setPhase } = mountHost({ duel: true })
  setPhase('running')
  await waitFor(() => {
    expect(endDuel).toHaveBeenCalledExactlyOnceWith(
      { the: 'context' },
      expect.any(TypeError),
    )
  })
  expect(crashed).not.toHaveBeenCalled()
})
