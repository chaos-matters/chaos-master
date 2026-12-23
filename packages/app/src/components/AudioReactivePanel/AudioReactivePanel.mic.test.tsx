// The panel never leaves a live microphone behind (release scan S3): a double
// click opens one stream, and File, the close button and a source switch from
// a command each stop every track the panel opened. Hiding the panel follows
// the workspace's rule for hidden audio: the microphone stops unless "keep
// playing when closed" is on. A refused request says why on either source.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ownLiveAnalyzer } from '@/utils/micSession'
import { AudioReactivePanel } from './AudioReactivePanel'
import type { AudioMapping } from '@/utils/audioMappingTypes'

vi.mock('@/utils/storage', () => ({
  safeGetItem: () => null,
  safeSetItem: () => true,
  safeRemoveItem: () => undefined,
}))

type FakeTrack = { readyState: 'live' | 'ended'; stop(): void }

/** Every stream and context the panel opened, and a way to answer each
 *  getUserMedia request when the test chooses. */
function stubMicrophone() {
  const tracks: FakeTrack[] = []
  const contexts: { state: string }[] = []
  const answers: { grant(): void; deny(): void }[] = []
  const getUserMedia = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        answers.push({
          grant() {
            const track: FakeTrack = {
              readyState: 'live',
              stop() {
                this.readyState = 'ended'
              },
            }
            tracks.push(track)
            resolve({ getTracks: () => [track] })
          },
          deny() {
            reject(new DOMException('Permission denied', 'NotAllowedError'))
          },
        })
      }),
  )
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  vi.stubGlobal(
    'AudioContext',
    class {
      sampleRate = 48000
      currentTime = 0
      state = 'running'
      constructor() {
        contexts.push(this)
      }
      close() {
        if (this.state === 'closed') {
          return Promise.reject(new DOMException('closed', 'InvalidStateError'))
        }
        this.state = 'closed'
        return Promise.resolve()
      }
      createMediaStreamSource = node
      createAnalyser = () => ({
        ...node(),
        fftSize: 2048,
        smoothingTimeConstant: 0,
        getFloatTimeDomainData: vi.fn(),
      })
    },
  )
  return {
    getUserMedia,
    /** Grants the oldest unanswered request. */
    answer: () => answers.shift()?.grant(),
    /** Refuses the oldest unanswered request, as a denied permission does. */
    deny: () => answers.shift()?.deny(),
    live: () => tracks.filter((t) => t.readyState === 'live').length,
    running: () => contexts.filter((c) => c.state !== 'closed').length,
  }
}

/** The panel as the workspace mounts it: the source and the live analyzer
 *  live outside it, and the analyzer only changes through the owner, which
 *  keeps it while the panel is on screen or "keep playing" is on. `shown`
 *  covers a panel that stays mounted but slides off screen. */
function renderPanel(keepPlaying = false) {
  const [source, setSource] = createSignal<'file' | 'mic'>('file')
  const [mounted, setMounted] = createSignal(true)
  const [shown, setShown] = createSignal(true)
  const [keep, setKeep] = createSignal(keepPlaying)
  const audible = () => (mounted() && shown()) || keep()
  let analyzer: () => unknown = () => undefined
  const [mapping] = createSignal<AudioMapping>({
    preset: 'custom',
    mappings: [],
  })
  const none = () => undefined
  const ignore = () => undefined
  render(() => {
    const [live, replace] = ownLiveAnalyzer(source, audible)
    analyzer = live
    return (
      <>
        {mounted() && (
          <AudioReactivePanel
            onClose={() => setMounted(false)}
            audioBuffer={none}
            trackName={none}
            onAudioChange={ignore}
            audioMapping={mapping}
            onMappingChange={ignore}
            audioEnabled={() => true}
            onEnabledChange={ignore}
            audioSource={source}
            onSourceChange={setSource}
            onLiveAnalyzerChange={replace}
            liveAnalyzer={live}
            playbackPaused={() => true}
            onPausedChange={ignore}
            playbackTime={() => 0}
            onSeek={ignore}
            fileAnalyzer={none}
            analysisProgress={() => null}
            keepPlayingWhenClosed={keep}
            onKeepPlayingChange={ignore}
            transforms={[]}
          />
        )}
      </>
    )
  })
  return {
    setSource,
    setMounted,
    setShown,
    setKeep,
    source,
    driving: () => analyzer() !== undefined,
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const micButton = () =>
  screen.getByRole('button', { name: 'Switch to microphone audio source' })
const fileButton = () =>
  screen.getByRole('button', { name: 'Switch to file audio source' })

describe('the panel and the microphone', () => {
  let mic: ReturnType<typeof stubMicrophone>
  beforeEach(() => {
    mic = stubMicrophone()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('opens one stream for a double click', async () => {
    renderPanel()
    fireEvent.click(micButton())
    fireEvent.click(micButton())
    mic.answer()
    mic.answer()
    await flush()
    expect(mic.getUserMedia).toHaveBeenCalledTimes(1)
    expect(mic.live()).toBe(1)
    expect(mic.running()).toBe(1)
  })

  it('stops the microphone on File', async () => {
    renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    fireEvent.click(fileButton())
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  it('stops a request that answers after File was picked', async () => {
    renderPanel()
    fireEvent.click(micButton())
    fireEvent.click(fileButton())
    mic.answer()
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  it('stops the microphone when a command switches the source to file', async () => {
    const panel = renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    expect(mic.live()).toBe(1)
    panel.setSource('file')
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  it('stops the microphone on the close button', async () => {
    renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    fireEvent.click(
      screen.getByRole('button', { name: 'Close audio reactive panel' }),
    )
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  it('stops the microphone when the panel goes some other way, keep playing off', async () => {
    const panel = renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    panel.setMounted(false)
    await flush()
    expect(mic.live()).toBe(0)
  })

  it('stops a request that answers after the panel went', async () => {
    const panel = renderPanel()
    fireEvent.click(micButton())
    panel.setMounted(false)
    mic.answer()
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  it('opens the microphone again after the panel let it go', async () => {
    const panel = renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    panel.setMounted(false)
    await flush()
    panel.setMounted(true)
    expect(
      screen.getByText('Microphone off. Press Mic to listen again.'),
    ).toBeTruthy()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    expect(mic.getUserMedia).toHaveBeenCalledTimes(2)
    expect(mic.live()).toBe(1)
  })

  it('stops the microphone when the panel slides off screen, keep playing off', async () => {
    const panel = renderPanel()
    fireEvent.click(micButton())
    mic.answer()
    await flush()
    panel.setShown(false)
    await flush()
    expect(mic.live()).toBe(0)
    expect(mic.running()).toBe(0)
  })

  describe('with keep playing when closed on', () => {
    it('keeps listening and driving the flame when the panel goes', async () => {
      const panel = renderPanel(true)
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      panel.setMounted(false)
      panel.setShown(false)
      await flush()
      expect(mic.live()).toBe(1)
      expect(panel.driving()).toBe(true)
      panel.setMounted(true)
      panel.setShown(true)
      expect(
        screen.getByText('Live — fractal reacts to ambient sound'),
      ).toBeTruthy()
    })

    it('hands over a request that answers after the panel went', async () => {
      const panel = renderPanel(true)
      fireEvent.click(micButton())
      panel.setMounted(false)
      mic.answer()
      await flush()
      expect(mic.live()).toBe(1)
      expect(panel.source()).toBe('mic')
      expect(panel.driving()).toBe(true)
    })

    it('stops once keep playing is turned off while the panel is hidden', async () => {
      const panel = renderPanel(true)
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      panel.setMounted(false)
      await flush()
      expect(mic.live()).toBe(1)
      panel.setKeep(false)
      await flush()
      expect(mic.live()).toBe(0)
      expect(mic.running()).toBe(0)
    })

    it('still stops on the close button, File and a command', async () => {
      const panel = renderPanel(true)
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      fireEvent.click(
        screen.getByRole('button', { name: 'Close audio reactive panel' }),
      )
      await flush()
      expect(mic.live()).toBe(0)
      panel.setMounted(true)
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      expect(mic.live()).toBe(1)
      fireEvent.click(fileButton())
      await flush()
      expect(mic.live()).toBe(0)
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      expect(mic.live()).toBe(1)
      panel.setSource('file')
      await flush()
      expect(mic.live()).toBe(0)
      expect(mic.running()).toBe(0)
    })
  })

  describe('a refused request', () => {
    const denied = 'Microphone access denied. Check browser permissions.'

    it('says so while the source stays on File', async () => {
      const panel = renderPanel()
      fireEvent.click(micButton())
      mic.deny()
      await flush()
      expect(panel.source()).toBe('file')
      expect(screen.getByText(denied)).toBeTruthy()
    })

    it('clears its message when File is pressed', async () => {
      renderPanel()
      fireEvent.click(micButton())
      mic.deny()
      await flush()
      fireEvent.click(fileButton())
      expect(screen.queryByText(denied)).toBeNull()
    })

    it('clears its message once a later request succeeds', async () => {
      renderPanel()
      fireEvent.click(micButton())
      mic.deny()
      await flush()
      fireEvent.click(micButton())
      mic.answer()
      await flush()
      expect(screen.queryByText(denied)).toBeNull()
      expect(mic.live()).toBe(1)
    })
  })
})
