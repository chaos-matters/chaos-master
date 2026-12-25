// What keeps show mode away because its own message or keys would be lost
// behind it: a GPU that is gone for good, a flame that failed to draw, the
// audio wiring editor, which covers the page without being a <dialog>, and an
// agent's take, whose Stop is a control.
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetPilot, startPilot } from '@/arcade/pilot'
import { AudioWiringModal } from '@/components/AudioWiringModal/AudioWiringModal'
import { CanvasFailed } from '@/components/CanvasViewport/CanvasFailed'
import { createSpotlightTourState, SpotlightTourContext, } from '@/contexts/SpotlightTourContext'
import { setActiveTab } from '@/lib/activeTab'
import { enterShowMode, exitShowMode, showMode, showModeBlocked, } from '@/stores/showMode'
import { ShowModeHost } from './ShowModeHost'
import type { TourGuide } from '@/components/SpotlightTour/tourTypes'

const [gpuDown, setGpuDown] = createSignal(false)
vi.mock('@/lib/gpuStatus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isGpuTerminallyDown: () => gpuDown(),
}))

function Host() {
  const tour = createSpotlightTourState(
    () => ({ id: 'intro', steps: [{}] }) as unknown as TourGuide,
  )
  return (
    <SpotlightTourContext.Provider value={tour}>
      <ShowModeHost />
    </SpotlightTourContext.Provider>
  )
}

const pressH = () =>
  fireEvent.keyDown(document.body, { key: 'h', code: 'KeyH', bubbles: true })

beforeEach(() => {
  setActiveTab('workspace')
  // The test runner's own localStorage is not a working Storage.
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
})

afterEach(() => {
  cleanup()
  exitShowMode()
  resetPilot()
  setGpuDown(false)
  vi.unstubAllGlobals()
})

describe('show mode stands back', () => {
  it('ends when the GPU is gone, and does not start again', () => {
    render(() => <Host />)
    pressH()
    expect(showMode()).toBe(true)

    setGpuDown(true)
    expect(showMode()).toBe(false)
    pressH()
    expect(showMode()).toBe(false)
  })

  it('ends when the flame could not be drawn', () => {
    const [failed, setFailed] = createSignal(false)
    render(() => (
      <>
        <Host />
        {failed() && <CanvasFailed error={new Error('bad flame')} />}
      </>
    ))
    expect(enterShowMode()).toBe(true)

    setFailed(true)
    expect(showMode()).toBe(false)
    setFailed(false)
    expect(showModeBlocked()).toBe(false)
  })

  it('ends when an agent takes the screen, and does not start meanwhile', () => {
    render(() => <Host />)
    pressH()
    expect(showMode()).toBe(true)

    startPilot({
      mode: 'cinema',
      title: 'Driving',
      stepBudget: 10,
      allowed: ['flame.'],
      qualityRankAtStart: 1,
      seatId: 'player',
      lock: 'screen',
    })
    expect(showMode()).toBe(false)
    expect(enterShowMode()).toBe(false)
  })

  it('leaves H and Escape to the open audio wiring editor', () => {
    const [open, setOpen] = createSignal(true)
    const onClose = vi.fn(() => setOpen(false))
    render(() => (
      <>
        <Host />
        {open() && (
          <AudioWiringModal
            mappings={[]}
            transforms={[]}
            onMappingsChange={() => true}
            presets={{}}
            onClose={onClose}
          />
        )}
      </>
    ))
    pressH()
    expect(showMode()).toBe(false)
    fireEvent.keyDown(document.body, { key: 'Escape', bubbles: true })
    expect(onClose).toHaveBeenCalledOnce()

    pressH()
    expect(showMode()).toBe(true)
  })
})
