/**
 * The Animation tab says what sound the video gets: the loaded track by name,
 * cut or looped to the video's length, and None when there is no track or the
 * browser cannot encode one.
 */
import { cleanup, fireEvent, render, screen, within, } from '@solidjs/testing-library'
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { createTimelineState } from '@/utils/timeline'
import { Modal } from '../Modal/Modal'
import { createExportPngDialog } from './ExportPngDialog'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

// The dialog's live preview is a WebGPU canvas, which jsdom cannot run.
vi.mock('@/lib/Root', () => ({ Root: () => null }))
vi.mock('@/lib/AutoCanvas', () => ({ AutoCanvas: () => null }))

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

function flame(): FlameDescriptor {
  return deepClone(examples.example1)
}

/** A browser with WebCodecs whose audio encoder takes Opus only, as
 *  Chrome for Linux does. */
function stubEncoders() {
  vi.stubGlobal('VideoEncoder', vi.fn())
  vi.stubGlobal('VideoFrame', vi.fn())
  vi.stubGlobal('AudioEncoder', {
    isConfigSupported: (config: AudioEncoderConfig) =>
      Promise.resolve({ supported: config.codec === 'opus' }),
  })
}

/** Opens the dialog on its Animation tab, with keyframes up to `lastFrame`
 *  at 30 fps, and `track` loaded. */
async function openAnimationTab(
  lastFrame: number,
  track?: { name: string; seconds: number },
) {
  const timeline = createRoot(() => createTimelineState())
  timeline.addKeyframe('renderSettings.exposure', 0, 0.25)
  timeline.addKeyframe('renderSettings.exposure', lastFrame, 0.5)
  const buffer = track
    ? ({
        duration: track.seconds,
        numberOfChannels: 2,
        sampleRate: 48000,
      } as AudioBuffer)
    : undefined
  let dialog: ReturnType<typeof createExportPngDialog> | undefined
  render(() => (
    <ToastProvider>
      <Modal>
        {(() => {
          dialog = createExportPngDialog(
            flame(),
            flame,
            () => timeline,
            () => 1,
            () => undefined,
            () => undefined,
            () => undefined,
            () => undefined,
            () => 16 / 9,
            () => undefined,
            () => undefined,
            undefined,
            undefined,
            undefined,
            () => buffer,
            undefined,
            () => track?.name,
          )
          return null
        })()}
      </Modal>
    </ToastProvider>
  ))
  void dialog!.showExportPngDialog()
  const open = document.querySelector<HTMLElement>('dialog[open]')!
  fireEvent.click(within(open).getByRole('button', { name: 'Animation' }))
  // The encoder probe answers asynchronously.
  for (let i = 0; i < 5; i++) await Promise.resolve()
  return open
}

function soundRow(dialog: HTMLElement) {
  return within(dialog).getByText('Sound').parentElement!.textContent
}

describe('the Render Flame Sound row', () => {
  it('names the track and says it is cut to a shorter video', async () => {
    stubEncoders()
    const dialog = await openAnimationTab(149, {
      name: 'Ember Drift',
      seconds: 12,
    })
    expect(soundRow(dialog)).toBe('SoundEmber Drift, cut to 5.0 s')
  })

  it('names the track alone when it is as long as the video', async () => {
    stubEncoders()
    const dialog = await openAnimationTab(359, {
      name: 'Ember Drift',
      seconds: 12,
    })
    expect(soundRow(dialog)).toBe('SoundEmber Drift')
  })

  it('says None without a track', async () => {
    stubEncoders()
    const dialog = await openAnimationTab(149)
    expect(soundRow(dialog)).toBe('SoundNone')
  })

  it('says None when the browser has no audio encoder', async () => {
    const dialog = await openAnimationTab(149, {
      name: 'Ember Drift',
      seconds: 12,
    })
    expect(soundRow(dialog)).toBe("SoundNone, this browser can't encode audio")
    expect(screen.queryByText(/Ember Drift/)).toBeNull()
  })
})
