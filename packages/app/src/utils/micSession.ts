// The microphone's lifecycle: one request at a time, a request abandoned while
// the browser answers gives back what it opened, and the workspace disposes a
// live analyzer that is replaced, dropped or left by a switch away from the
// microphone, whichever control or command made the switch. Hidden audio
// follows the file track's rule: it stops unless "keep playing" is on.
import { createEffect, createSignal, onCleanup, untrack } from 'solid-js'
import { createLiveAnalyzer } from './audioAnalysis'
import type { Accessor } from 'solid-js'
import type { LiveAudioAnalyzer } from './audioAnalysis'

type Disposable = { dispose(): void }

export type MicRequests<T> = {
  /** True while a request waits on the browser. */
  pending: Accessor<boolean>
  /**
   * Asks for the microphone, unless a request is already waiting: then it
   * returns undefined and opens nothing. Resolves to the analyzer, or to
   * undefined when the request was released before it opened, by which time
   * what it opened is disposed. Rejects as `open` does.
   */
  request(): Promise<T | undefined> | undefined
  /** Abandons the request in flight, if any: it opens nothing for anyone. */
  release(): void
}

export function createMicRequests<T extends Disposable>(
  open: () => Promise<T>,
): MicRequests<T> {
  const [pending, setPending] = createSignal(false)
  // Each request's number; a release moves it on, so the request in flight
  // knows on arrival that nobody wants its microphone any more.
  let current = 0

  return {
    pending,
    request() {
      if (pending()) return undefined
      const mine = ++current
      setPending(true)
      return open().then(
        (opened) => {
          if (mine !== current) {
            opened.dispose()
            return undefined
          }
          setPending(false)
          return opened
        },
        (error: unknown) => {
          if (mine !== current) return undefined
          setPending(false)
          throw error
        },
      )
    },
    release() {
      current++
      setPending(false)
    },
  }
}

/**
 * The workspace's live analyzer: at most one, and only while the source is
 * the microphone and `audible()` holds (the audio panel is on screen, or
 * "keep playing when closed" is on). Returns it with the setter to change it
 * by: the analyzer it replaces is disposed at once, and one offered while
 * either does not hold is disposed instead of kept, so a request answered
 * after the panel went is given back. A switch of `audioSource` away from
 * 'mic' or `audible()` turning false drops the analyzer, from any control,
 * command or layout change, and so does the owner's end. The panel going
 * away does not stop the microphone by itself. Disposing stops every track
 * of its stream and closes its AudioContext.
 */
export function ownLiveAnalyzer<T extends Disposable = LiveAudioAnalyzer>(
  audioSource: Accessor<'file' | 'mic'>,
  audible: Accessor<boolean> = () => true,
): [Accessor<T | undefined>, (analyzer: T | undefined) => void] {
  const [liveAnalyzer, setLiveAnalyzer] = createSignal<T>()
  const wanted = () => audioSource() === 'mic' && audible()
  const replace = (next: T | undefined) => {
    // An analyzer that arrives after the source moved off the microphone
    // (a command refused the switch, or reverted it), or after its panel
    // went with "keep playing" off, has nobody to drive.
    if (next !== undefined && !untrack(wanted)) {
      next.dispose()
      next = undefined
    }
    const previous = untrack(liveAnalyzer)
    if (previous === next) return
    setLiveAnalyzer(() => next)
    previous?.dispose()
  }
  createEffect(() => {
    if (!wanted()) replace(undefined)
  })
  onCleanup(() => {
    untrack(liveAnalyzer)?.dispose()
  })
  return [liveAnalyzer, replace]
}

/** What a panel needs to drive the microphone through the workspace. */
export type MicSourceProps = {
  liveAnalyzer: Accessor<LiveAudioAnalyzer | undefined>
  onLiveAnalyzerChange: (analyzer: LiveAudioAnalyzer | undefined) => void
  onSourceChange: (source: 'file' | 'mic') => void
}

/**
 * A panel's microphone. `enable` asks for it once, however often it is
 * called while the browser answers, and hands it to the workspace with the
 * source set first. `release` stops it, and the request in flight with it,
 * and clears the reason a refused request left in `error`.
 * The panel going away releases nothing: whether hidden audio keeps playing
 * is the workspace's rule (see ownLiveAnalyzer), and a request answered after
 * the panel went is handed over all the same, to be kept or given back.
 */
export function useMicSource(
  props: MicSourceProps,
  open: () => Promise<LiveAudioAnalyzer> = () => createLiveAnalyzer(30),
) {
  const requests = createMicRequests(open)
  const [error, setError] = createSignal<string | null>(null)

  function enable() {
    const request = requests.request()
    if (!request) return
    setError(null)
    request
      .then((analyzer) => {
        if (!analyzer) return
        // The source first: the workspace disposes an analyzer offered while
        // the source is not the microphone.
        props.onSourceChange('mic')
        props.onLiveAnalyzerChange(analyzer)
      })
      .catch((e: unknown) => {
        setError(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Microphone access denied. Check browser permissions.'
            : e instanceof Error
              ? e.message
              : 'Failed to access microphone',
        )
      })
  }

  function release() {
    requests.release()
    setError(null)
    if (props.liveAnalyzer()) props.onLiveAnalyzerChange(undefined)
  }

  return { connecting: requests.pending, error, enable, release }
}
