/**
 * Pause and play on the touch layouts. They mount neither the timeline nor
 * the desktop's floating actions, so an animated flame played with no way to
 * stop it.
 */
import '@/commands/builtins'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimelineContextProvider } from '@/contexts/TimelineContext'
import { setAnimationExportRunning } from '@/flame/renderStats'
import { createTimelineState } from '@/utils/timeline'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { TabletInspectorDeck } from './TabletInspectorDeck'
import { TouchHUD } from './TouchHUD'

function animated() {
  const timeline = createRoot(() => createTimelineState())
  timeline.addKeyframe('renderSettings.exposure', 0, 0.2)
  timeline.addKeyframe('renderSettings.exposure', 60, 0.6)
  timeline.setAnimationEnabled(true)
  return timeline
}

function mount(
  host: 'TouchHUD' | 'TabletInspectorDeck',
  timeline: ReturnType<typeof createTimelineState>,
) {
  const ctx = createMockCommandContext()
  render(() => (
    <TimelineContextProvider value={timeline}>
      {host === 'TouchHUD' ? (
        <TouchHUD
          ctx={ctx}
          flame={ctx.flameDescriptor}
          onOpenSettings={vi.fn()}
        />
      ) : (
        <TabletInspectorDeck
          ctx={ctx}
          flame={ctx.flameDescriptor}
          onSnapshot={vi.fn()}
        />
      )}
    </TimelineContextProvider>
  ))
}

const button = (name: string) => screen.queryByRole('button', { name })

describe.each(['TouchHUD', 'TabletInspectorDeck'] as const)(
  'pausing an animated flame in the %s',
  (host) => {
    afterEach(cleanup)

    it('pauses the animation, and plays it again', () => {
      const timeline = animated()
      timeline.play()
      mount(host, timeline)

      fireEvent.click(button('Pause animation')!)
      expect(timeline.isPlaying()).toBe(false)
      expect(button('Pause animation')).toBeNull()

      fireEvent.click(button('Play animation')!)
      expect(timeline.isPlaying()).toBe(true)
      timeline.pause()
    })

    it('is not there for a flame that has no animation', () => {
      const still = createRoot(() => createTimelineState())
      mount(host, still)
      expect(button('Play animation')).toBeNull()
      expect(button('Pause animation')).toBeNull()
    })

    it('can stop playback while a video renders, but not start it', () => {
      const timeline = animated()
      timeline.play()
      mount(host, timeline)
      setAnimationExportRunning(true)
      fireEvent.click(button('Pause animation')!)
      expect(timeline.isPlaying()).toBe(false)
      fireEvent.click(button('Play animation')!)
      expect(timeline.isPlaying()).toBe(false)

      setAnimationExportRunning(false)
      fireEvent.click(button('Play animation')!)
      expect(timeline.isPlaying()).toBe(true)
      timeline.pause()
    })

    it('goes away when the animation is switched off', () => {
      const timeline = animated()
      mount(host, timeline)
      expect(button('Play animation')).not.toBeNull()
      timeline.setAnimationEnabled(false)
      expect(button('Play animation')).toBeNull()
    })
  },
)
