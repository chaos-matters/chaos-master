/**
 * A tour whose component goes away mid-step leaves nothing running: the step's
 * settling chain (two frames, 80 ms, then the step's own delay) must not go on
 * to measure a page it is no longer on, nor animate the flame.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpotlightTourState, SpotlightTourContext, } from '@/contexts/SpotlightTourContext'
import { ThemeContextProvider } from '@/contexts/ThemeContext'
import { SpotlightTour } from './SpotlightTour'
import type { TourContext, TourGuide } from './tourTypes'

/** Two frames of the fake clock, short of the 80 ms that follow them. */
const TWO_FRAMES = 40
const ANIMATION_DELAY = 500

function mountTour() {
  const onAnimate = vi.fn()
  const guide: TourGuide = {
    id: 'unmount-test',
    name: 'Unmount test',
    description: '',
    steps: [
      {
        target: 'body',
        title: 'One',
        description: 'The first step',
        onAnimate,
        animationDelay: ANIMATION_DELAY,
      },
    ],
  }
  const tour = createSpotlightTourState(() => guide)
  const tourContext = {
    finishAllAnimations: () => {},
    snapshotFlame: () => ({}),
    restoreFlame: () => {},
  } as unknown as TourContext
  const { unmount } = render(() => (
    <ThemeContextProvider>
      <SpotlightTourContext.Provider value={tour}>
        <SpotlightTour tourContext={tourContext} />
      </SpotlightTourContext.Provider>
    </ThemeContextProvider>
  ))
  tour.startTour(guide.id)
  return { onAnimate, unmount }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a tour that unmounts mid-step', () => {
  it('animates the step while it stays', () => {
    const { onAnimate } = mountTour()

    vi.advanceTimersByTime(TWO_FRAMES + 80 + ANIMATION_DELAY)

    expect(onAnimate).toHaveBeenCalledTimes(1)
  })

  it('stops measuring the page', () => {
    const { unmount } = mountTour()
    vi.advanceTimersByTime(TWO_FRAMES)
    const measured = vi.spyOn(document.body, 'getBoundingClientRect')

    unmount()
    vi.runAllTimers()

    expect(measured).not.toHaveBeenCalled()
  })

  it('leaves the flame alone', () => {
    const { onAnimate, unmount } = mountTour()
    vi.advanceTimersByTime(TWO_FRAMES + 80)

    unmount()
    vi.runAllTimers()

    expect(onAnimate).not.toHaveBeenCalled()
  })
})
