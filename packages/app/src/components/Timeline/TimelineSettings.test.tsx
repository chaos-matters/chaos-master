/**
 * The timeline's FPS, Frames and Speed boxes. A box someone clears keeps the
 * value it had: `Number('')` is 0, and a speed of 0 is a playhead that never
 * moves. A number past a box's own range lands on its nearest end, so a
 * Speed of 0.4 is 1, not 0.
 */
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { TimelineContextProvider } from '@/contexts/TimelineContext'
import { createTimelineState } from '@/utils/timeline'
import { TimelineSettings } from './TimelineSettings'
import type { TimelineConfig } from '@/utils/timeline'

afterEach(cleanup)

function mount() {
  const timeline = createTimelineState()
  timeline.setConfig({ ...timeline.config(), fps: 24, endFrame: 120 })
  timeline.updateConfigUndoable({ timeScale: 3 })
  render(() => (
    <TimelineContextProvider value={timeline}>
      <TimelineSettings />
    </TimelineContextProvider>
  ))
  const box = (target: string) =>
    document.querySelector<HTMLInputElement>(
      `[data-tour-target="${target}"] input[type="number"]`,
    )!
  return { timeline, box }
}

const BOXES = [
  { name: 'FPS', target: 'timeline-fps', key: 'fps', had: 24 },
  { name: 'Frames', target: 'timeline-duration', key: 'endFrame', had: 120 },
  { name: 'Speed', target: 'timeline-speed', key: 'timeScale', had: 3 },
] as const satisfies readonly {
  name: string
  target: string
  key: keyof TimelineConfig
  had: number
}[]

describe('TimelineSettings number boxes', () => {
  it.each(BOXES)(
    'a cleared $name box keeps the value it had',
    ({ target, key, had }) => {
      const { timeline, box } = mount()
      const input = box(target)
      input.value = ''
      fireEvent.change(input)

      expect(timeline.config()[key]).toBe(had)
      expect(input.value).toBe(String(had))
    },
  )

  it.each(BOXES)(
    'a $name box takes a whole number it is given',
    ({ target, key }) => {
      const { timeline, box } = mount()
      const input = box(target)
      input.value = '7'
      fireEvent.change(input)

      expect(timeline.config()[key]).toBe(7)
    },
  )

  it('a number too large to hold keeps the value it had', () => {
    const { timeline, box } = mount()
    const input = box('timeline-speed')
    input.value = '1e400'
    fireEvent.change(input)

    expect(timeline.config().timeScale).toBe(3)
  })

  it('a Speed under 1 lands on 1, not on a stopped playhead', () => {
    const { timeline, box } = mount()
    const input = box('timeline-speed')
    input.value = '0.4'
    fireEvent.change(input)

    expect(timeline.config().timeScale).toBe(1)
    expect(input.value).toBe('1')
  })
})
