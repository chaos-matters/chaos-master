/**
 * The Animation tab says what sound the video gets: the loaded track by name,
 * cut or looped to the video's length, and None when there is no track or the
 * browser cannot encode one. Music alone, a track and its audio rows with no
 * keyframes, opens the tab too, for a video as long as the track.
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
import type { AudioMappingEntry } from '@/utils/audioMapping'
import type { TimelineState } from '@/utils/timeline'

// The dialog's live preview is a WebGPU canvas, which jsdom cannot run.
vi.mock('@/lib/Root', () => ({ Root: () => null }))
vi.mock('@/lib/AutoCanvas', () => ({ AutoCanvas: () => null }))

afterEach(() => {
  localStorage.clear()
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

type Track = { name: string; seconds: number }

/** Opens the dialog over `timeline`, with `track` loaded and wired to
 *  `mappings`. Answers the open dialog and the jobs it enqueues. */
function openDialog(
  timeline: TimelineState,
  track?: Track,
  mappings: AudioMappingEntry[] = [],
) {
  const enqueueAnimationJob = vi.fn()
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
            enqueueAnimationJob,
            undefined,
            undefined,
            undefined,
            () => buffer,
            () => ({ preset: 'custom', mappings }),
            () => track?.name,
          )
          return null
        })()}
      </Modal>
    </ToastProvider>
  ))
  void dialog!.showExportPngDialog()
  const open = document.querySelector<HTMLElement>('dialog[open]')!
  return { open, enqueueAnimationJob }
}

function animationTab(dialog: HTMLElement) {
  return within(dialog).getByRole<HTMLButtonElement>('button', {
    name: 'Animation',
  })
}

async function showAnimationTab(dialog: HTMLElement) {
  fireEvent.click(animationTab(dialog))
  // The encoder probe answers asynchronously.
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

/** Opens the dialog on its Animation tab, with keyframes up to `lastFrame`
 *  at 30 fps, and `track` loaded. */
async function openAnimationTab(lastFrame: number, track?: Track) {
  const timeline = createRoot(() => createTimelineState())
  timeline.addKeyframe('renderSettings.exposure', 0, 0.25)
  timeline.addKeyframe('renderSettings.exposure', lastFrame, 0.5)
  const { open } = openDialog(timeline, track)
  await showAnimationTab(open)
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

describe('a video of the music alone', () => {
  const track = { name: 'Ember Drift', seconds: 12 }
  const mappings: AudioMappingEntry[] = [
    {
      audioFeature: 'rms',
      target: { kind: 'renderSetting', param: 'exposure' },
      sensitivity: 1,
      range: [0.2, 0.6],
    },
  ]
  const noKeyframes = () => createRoot(() => createTimelineState())
  const field = (dialog: HTMLElement, name: string) =>
    within(dialog).getByLabelText<HTMLInputElement>(name)

  it("needs no keyframes, and takes the track's length", async () => {
    stubEncoders()
    const { open } = openDialog(noKeyframes(), track, mappings)
    await showAnimationTab(open)
    expect(field(open, 'Start Frame').value).toBe('0')
    expect(field(open, 'End Frame').value).toBe('359')
    expect(soundRow(open)).toBe('SoundEmber Drift')
  })

  it('renders every frame of the track in the background', async () => {
    stubEncoders()
    const { open, enqueueAnimationJob } = openDialog(
      noKeyframes(),
      track,
      mappings,
    )
    await showAnimationTab(open)
    fireEvent.click(field(open, 'Render in background (offscreen)'))
    fireEvent.click(
      within(open).getByRole('button', { name: 'Render Animation' }),
    )
    expect(enqueueAnimationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        frameStart: 0,
        frameEnd: 359,
        playCount: 1,
        audioMapping: mappings,
      }),
    )
  })

  it("keeps the track's length when the frame rate changes", async () => {
    stubEncoders()
    const { open } = openDialog(noKeyframes(), track, mappings)
    await showAnimationTab(open)
    fireEvent.change(field(open, 'FPS'), { target: { value: '60' } })
    expect(field(open, 'End Frame').value).toBe('719')
    expect(soundRow(open)).toBe('SoundEmber Drift')
  })

  it('leaves an end frame someone typed alone', async () => {
    stubEncoders()
    const { open } = openDialog(noKeyframes(), track, mappings)
    await showAnimationTab(open)
    fireEvent.change(field(open, 'End Frame'), { target: { value: '89' } })
    fireEvent.change(field(open, 'FPS'), { target: { value: '60' } })
    expect(field(open, 'End Frame').value).toBe('89')
  })

  it('plays once, whatever the last keyframed video was set to', async () => {
    stubEncoders()
    localStorage.setItem('export/play-count', '3')
    const { open } = openDialog(noKeyframes(), track, mappings)
    await showAnimationTab(open)
    expect(field(open, 'Play Count').value).toBe('1')
  })

  it('stays closed for a track that moves nothing', () => {
    const { open } = openDialog(noKeyframes(), track)
    expect(animationTab(open).disabled).toBe(true)
  })

  it('stays closed for audio rows with no track', () => {
    const { open } = openDialog(noKeyframes(), undefined, mappings)
    expect(animationTab(open).disabled).toBe(true)
  })
})
