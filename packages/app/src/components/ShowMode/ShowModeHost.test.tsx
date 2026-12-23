// The ways in and out of show mode: bare H and Escape (never while typing,
// with a modifier, or under a dialog), Back, the restore button and what
// ends it (a tour, an export, a page over the editor); the restore button's
// fade, the hidden pointer, and focus going back where it was.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpotlightTourState, SpotlightTourContext, } from '@/contexts/SpotlightTourContext'
import { setAnimationExportRunning } from '@/flame/renderStats'
import { setActiveTab } from '@/lib/activeTab'
import { popBack } from '@/lib/backStack'
import { exitShowMode, showMode } from '@/stores/showMode'
import { ShowModeButton } from './ShowModeButton'
import { SHOW_MODE_IDLE_MS, ShowModeHost } from './ShowModeHost'
import type { TourGuide } from '@/components/SpotlightTour/tourTypes'

const root = document.documentElement

function mount() {
  const tour = createSpotlightTourState(
    () => ({ id: 'intro', steps: [{}] }) as unknown as TourGuide,
  )
  render(() => (
    <SpotlightTourContext.Provider value={tour}>
      <ShowModeButton />
      <input aria-label="Name" />
      <ShowModeHost />
    </SpotlightTourContext.Provider>
  ))
  return { tour }
}

const press = (init: KeyboardEventInit, target: Element = document.body) =>
  fireEvent.keyDown(target, { bubbles: true, ...init })
const pressH = (init: KeyboardEventInit = {}, target?: Element) =>
  press({ key: 'h', code: 'KeyH', ...init }, target)

beforeEach(() => {
  setActiveTab('workspace')
})

afterEach(() => {
  cleanup()
  exitShowMode()
  setAnimationExportRunning(false)
  document.querySelectorAll('dialog').forEach((d) => {
    d.remove()
  })
  vi.useRealTimers()
})

describe('show mode keys', () => {
  it('starts on a bare H and ends on the next', () => {
    mount()
    pressH()
    expect(showMode()).toBe(true)
    expect(root.hasAttribute('data-show-mode')).toBe(true)
    expect(screen.getByRole('button', { name: 'Show controls' })).toBeTruthy()

    pressH()
    expect(showMode()).toBe(false)
    expect(root.hasAttribute('data-show-mode')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Show controls' })).toBeNull()
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Alt', { altKey: true }],
    ['Shift', { shiftKey: true }],
  ])('leaves %s+H alone', (_, modifier) => {
    mount()
    pressH(modifier)
    expect(showMode()).toBe(false)
  })

  it('leaves H to a field being typed in', () => {
    mount()
    const field = screen.getByRole('textbox', { name: 'Name' })
    field.focus()
    pressH({}, field)
    expect(showMode()).toBe(false)
  })

  it('leaves H and Escape to an open dialog', () => {
    mount()
    pressH()
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)
    press({ key: 'Escape', code: 'Escape' })
    expect(showMode()).toBe(true)
    pressH()
    expect(showMode()).toBe(true)
  })

  it('ends on Escape, before the panels that close on it hear the key', () => {
    mount()
    const panelEscape = vi.fn()
    window.addEventListener('keydown', panelEscape)
    pressH()
    press({ key: 'Escape', code: 'Escape' })
    expect(showMode()).toBe(false)
    expect(panelEscape).not.toHaveBeenCalled()
    window.removeEventListener('keydown', panelEscape)
  })

  it('ends on Back', () => {
    mount()
    pressH()
    expect(popBack()).toBe(true)
    expect(showMode()).toBe(false)
  })
})

describe('the restore button', () => {
  it('ends show mode and gives focus back to what started it', () => {
    mount()
    const start = screen.getByRole('button', { name: 'Show mode' })
    start.focus()
    fireEvent.click(start)
    // Tabbed to, as the one control left on screen.
    const restore = screen.getByRole('button', { name: 'Show controls' })
    restore.focus()

    fireEvent.click(restore)
    expect(showMode()).toBe(false)
    expect(document.activeElement).toBe(start)
  })

  it('fades and hides the pointer after a rest, and comes back on a move or tap', () => {
    vi.useFakeTimers()
    mount()
    pressH()
    const restore = screen.getByRole('button', { name: 'Show controls' })
    expect(restore.className).toMatch(/shown/)
    expect(root.hasAttribute('data-show-idle')).toBe(false)

    vi.advanceTimersByTime(SHOW_MODE_IDLE_MS)
    expect(restore.className).not.toMatch(/shown/)
    expect(root.hasAttribute('data-show-idle')).toBe(true)

    fireEvent.pointerMove(window)
    expect(restore.className).toMatch(/shown/)
    expect(root.hasAttribute('data-show-idle')).toBe(false)

    vi.advanceTimersByTime(SHOW_MODE_IDLE_MS)
    fireEvent.pointerDown(window)
    expect(restore.className).toMatch(/shown/)

    // Reached by Tab, it stays while it has the focus.
    vi.advanceTimersByTime(SHOW_MODE_IDLE_MS)
    expect(restore.className).not.toMatch(/shown/)
    restore.focus()
    vi.advanceTimersByTime(SHOW_MODE_IDLE_MS)
    expect(restore.className).toMatch(/shown/)
    restore.blur()
    expect(restore.className).not.toMatch(/shown/)
  })
})

describe('the restore button under the camera', () => {
  it('wakes on a tap the canvas keeps to itself', () => {
    vi.useFakeTimers()
    mount()
    // The camera stops its pointer events from bubbling.
    const canvas = document.createElement('canvas')
    canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
    })
    document.body.append(canvas)
    pressH()
    vi.advanceTimersByTime(SHOW_MODE_IDLE_MS)
    const restore = screen.getByRole('button', { name: 'Show controls' })
    expect(restore.className).not.toMatch(/shown/)

    fireEvent.pointerDown(canvas)
    expect(restore.className).toMatch(/shown/)
    canvas.remove()
  })
})

describe('what keeps show mode from running', () => {
  it('ends it when a tour starts, and does not start under one', () => {
    const { tour } = mount()
    pressH()
    tour.startTour('intro')
    expect(showMode()).toBe(false)
    pressH()
    expect(showMode()).toBe(false)
    expect(
      screen
        .getByRole('button', { name: 'Show mode' })
        .hasAttribute('disabled'),
    ).toBe(true)
  })

  it('ends it when a main-canvas export starts, and does not start under one', () => {
    mount()
    pressH()
    setAnimationExportRunning(true)
    expect(showMode()).toBe(false)
    pressH()
    expect(showMode()).toBe(false)
  })

  it('ends it when Home covers the editor', () => {
    mount()
    pressH()
    setActiveTab('home')
    expect(showMode()).toBe(false)
  })
})
