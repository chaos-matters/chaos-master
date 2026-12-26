/**
 * The export dialog pauses an animation that plays. The playhead ran on
 * otherwise, and an export reads a keyframed blend strength there: a video
 * exported from a phone or a tablet, or through Ctrl+E, mixed the flames by
 * the strength of a later frame. Only the desktop's own button paused first.
 */
import '@/commands/builtins'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { cancelSessionRecording, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { deepClone } from '@/utils/clone'
import { createTimelineState } from '@/utils/timeline'
import { Modal } from '../Modal/Modal'
import { createExportPngDialog } from './ExportPngDialog'
import type { CommandContext } from '@/commands/types'
import type { TimelineState } from '@/utils/timeline'

// The dialog's live preview is a WebGPU canvas, which jsdom cannot run.
vi.mock('@/lib/Root', () => ({ Root: () => null }))
vi.mock('@/lib/AutoCanvas', () => ({ AutoCanvas: () => null }))

afterEach(() => {
  cancelSessionRecording()
  localStorage.clear()
  cleanup()
})

function mount(timeline: TimelineState | undefined) {
  const flame = deepClone(examples.example1)
  let dialog: ReturnType<typeof createExportPngDialog> | undefined
  render(() => (
    <ToastProvider>
      <Modal>
        {(() => {
          dialog = createExportPngDialog(
            flame,
            () => flame,
            () => timeline,
            () => 1,
            () => undefined,
            () => undefined,
            () => undefined,
            () => undefined,
            () => 16 / 9,
            () => undefined,
            () => undefined,
          )
          return null
        })()}
      </Modal>
    </ToastProvider>
  ))
  return dialog!
}

const openedDialog = () => document.querySelector<HTMLElement>('dialog[open]')

/** Two flames mixed by a keyframed strength, playing from frame 12. */
function playingBlend() {
  const timeline = createRoot(() => createTimelineState())
  timeline.addKeyframe('blendWeight', 0, 0)
  timeline.addKeyframe('blendWeight', 30, 1)
  timeline.setCurrentFrame(12)
  timeline.play()
  return timeline
}

describe('opening the export dialog over an animation', () => {
  it.each([undefined, 'animation'] as const)(
    'pauses one that plays, on the frame it shows (tab: %s)',
    async (tab) => {
      const timeline = playingBlend()
      void mount(timeline).showExportPngDialog(tab)
      expect(openedDialog()).toBeInstanceOf(HTMLElement)
      await Promise.resolve()

      expect(timeline.isPlaying()).toBe(false)
      expect(timeline.currentFrame()).toBe(12)
    },
  )

  it('opens without a timeline', async () => {
    void mount(undefined).showExportPngDialog()
    await Promise.resolve()
    expect(openedDialog()).toBeInstanceOf(HTMLElement)
  })

  it('leaves the Pause in a take, so its replay stops there too', async () => {
    const timeline = playingBlend()
    timeline.pause()
    const dialog = mount(timeline)
    const ctx = {
      modal: {
        open: () => {
          void dialog.showExportPngDialog()
        },
      },
    } as unknown as CommandContext
    startSessionRecording(examples.example1)
    timeline.play()
    timeline.advanceFrame()
    executeCommand('export.png', ctx)
    await Promise.resolve()

    const steps = stopSessionRecording()!.actions
    expect(steps.map(({ id, args }) => [id, ...args])).toEqual([
      ['timeline.setPlaying', true, 12],
      ['export.png'],
      ['timeline.setPlaying', false, 13, 1],
    ])
  })

  it('pauses again for the render when Space has started it since', async () => {
    const timeline = playingBlend()
    void mount(timeline).showExportPngDialog('animation')
    await Promise.resolve()
    timeline.play()

    fireEvent.click(screen.getByRole('button', { name: /^Render Animation/ }))
    expect(timeline.isPlaying()).toBe(false)
  })
})
