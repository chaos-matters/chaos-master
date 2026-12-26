/**
 * The analytics strip's room: on <html> for the stylesheets, as a signal for
 * the code that measures the window, and as a `resize` for the code that
 * measures on one, once per change.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyticsBarSpace, publishAnalyticsBarSpace, stageHeight, } from './barSpace'

const root = document.documentElement

describe('publishAnalyticsBarSpace', () => {
  afterEach(() => {
    publishAnalyticsBarSpace(0)
  })

  it('tells <html>, the signal and the stage height', () => {
    publishAnalyticsBarSpace(63.2)
    expect(analyticsBarSpace()).toBe(64)
    expect(stageHeight()).toBe(window.innerHeight - 64)
    expect(root.hasAttribute('data-analytics-bar')).toBe(true)
    expect(root.style.getPropertyValue('--la-analytics-bar')).toBe('64px')

    publishAnalyticsBarSpace(0)
    expect(stageHeight()).toBe(window.innerHeight)
    expect(root.hasAttribute('data-analytics-bar')).toBe(false)
    expect(root.style.getPropertyValue('--la-analytics-bar')).toBe('')
  })

  it('sends one resize per change and none for the same number', () => {
    const resized = vi.fn()
    window.addEventListener('resize', resized)
    try {
      publishAnalyticsBarSpace(64)
      publishAnalyticsBarSpace(64)
      expect(resized).toHaveBeenCalledTimes(1)
      publishAnalyticsBarSpace(80)
      publishAnalyticsBarSpace(0)
      publishAnalyticsBarSpace(0)
      expect(resized).toHaveBeenCalledTimes(3)
    } finally {
      window.removeEventListener('resize', resized)
    }
  })

  it('cannot loop through a listener that measures again', () => {
    let calls = 0
    const measure = () => {
      calls += 1
      // What a resize listener reads and the strip publishes again: the
      // same height, since a resize event does not change it.
      publishAnalyticsBarSpace(analyticsBarSpace())
    }
    window.addEventListener('resize', measure)
    try {
      publishAnalyticsBarSpace(72)
      expect(calls).toBe(1)
    } finally {
      window.removeEventListener('resize', measure)
    }
  })
})
