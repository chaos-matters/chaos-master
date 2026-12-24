// The export's progress card keeps clear of the tablet's inspector deck.
import { cleanup, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAnimationExportProgress } from '@/flame/renderStats'
import { ProgressBar } from './ProgressBar'
import ui from './ProgressBar.module.css'

const layout = vi.hoisted(() => ({ deck: false }))

vi.mock('@/stores/workspaceLayoutStore', () => ({
  isTouchLayout: () => true,
  deckFits: () => layout.deck,
}))

function card(): HTMLElement {
  setAnimationExportProgress({
    currentFrame: 0,
    totalFrames: 10,
    currentPointCount: 0,
    targetPointsPerFrame: 100,
    totalFramesComplete: 0,
    currentTimelineFrame: 0,
    startedAt: 0,
  })
  const { container } = render(() => <ProgressBar />)
  return container.firstElementChild as HTMLElement
}

afterEach(() => {
  cleanup()
  setAnimationExportProgress(undefined)
})

describe('the export progress card on a tablet', () => {
  it('centres beside the deck where the deck shows, and on the screen where it does not', () => {
    layout.deck = true
    expect(card().classList.contains(ui.besideDeck!)).toBe(true)
    cleanup()
    layout.deck = false
    expect(card().classList.contains(ui.besideDeck!)).toBe(false)
  })
})
