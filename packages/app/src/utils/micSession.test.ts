// Pins the microphone lifecycle: one request at a time, an abandoned request
// disposes what it opens, and the owner disposes every analyzer it lets go.
import { createRoot, createSignal } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import { createMicRequests, ownLiveAnalyzer } from './micSession'

const analyzer = () => ({ dispose: vi.fn() })
type Analyzer = ReturnType<typeof analyzer>

/** A request that opens when the test says so. */
function deferredOpen() {
  const settle: { open?: (a: Analyzer) => void; fail?: (e: unknown) => void } =
    {}
  const open = vi.fn(
    () =>
      new Promise<Analyzer>((resolve, reject) => {
        settle.open = resolve
        settle.fail = reject
      }),
  )
  return { open, settle }
}

describe('createMicRequests', () => {
  it('opens nothing while a request is pending', async () => {
    const { open, settle } = deferredOpen()
    const requests = createRoot(() => createMicRequests(open))
    const first = requests.request()
    expect(requests.pending()).toBe(true)
    expect(requests.request()).toBeUndefined()
    expect(open).toHaveBeenCalledTimes(1)
    const opened = analyzer()
    settle.open?.(opened)
    await expect(first).resolves.toBe(opened)
    expect(requests.pending()).toBe(false)
  })

  it('disposes what a released request opens', async () => {
    const { open, settle } = deferredOpen()
    const requests = createRoot(() => createMicRequests(open))
    const first = requests.request()
    requests.release()
    expect(requests.pending()).toBe(false)
    const opened = analyzer()
    settle.open?.(opened)
    await expect(first).resolves.toBeUndefined()
    expect(opened.dispose).toHaveBeenCalledTimes(1)
  })

  it('passes a refusal on, unless the request was released', async () => {
    const refused = new Error('denied')
    const live = deferredOpen()
    const requests = createRoot(() => createMicRequests(live.open))
    const first = requests.request()
    live.settle.fail?.(refused)
    await expect(first).rejects.toBe(refused)
    expect(requests.pending()).toBe(false)

    const second = requests.request()
    requests.release()
    live.settle.fail?.(refused)
    await expect(second).resolves.toBeUndefined()
  })
})

describe('ownLiveAnalyzer', () => {
  function own(initial: 'file' | 'mic' = 'mic') {
    return createRoot((dispose) => {
      const [source, setSource] = createSignal<'file' | 'mic'>(initial)
      const [audible, setAudible] = createSignal(true)
      const [live, replace] = ownLiveAnalyzer<Analyzer>(source, audible)
      return { live, replace, setSource, setAudible, dispose }
    })
  }

  it('disposes the analyzer it replaces, once', () => {
    const owner = own()
    const first = analyzer()
    const second = analyzer()
    owner.replace(first)
    owner.replace(first)
    owner.replace(second)
    expect(first.dispose).toHaveBeenCalledTimes(1)
    expect(second.dispose).not.toHaveBeenCalled()
    expect(owner.live()).toBe(second)
    owner.dispose()
  })

  it('drops the analyzer when the source leaves the microphone', () => {
    const owner = own()
    const live = analyzer()
    owner.replace(live)
    owner.setSource('file')
    expect(live.dispose).toHaveBeenCalledTimes(1)
    expect(owner.live()).toBeUndefined()
    owner.dispose()
  })

  it('disposes an analyzer offered while the source is a file', () => {
    const owner = own('file')
    const late = analyzer()
    owner.replace(late)
    expect(late.dispose).toHaveBeenCalledTimes(1)
    expect(owner.live()).toBeUndefined()
    owner.dispose()
  })

  it('disposes the analyzer it holds when its owner ends', () => {
    const owner = own()
    const live = analyzer()
    owner.replace(live)
    owner.dispose()
    expect(live.dispose).toHaveBeenCalledTimes(1)
  })

  it('drops the analyzer once audio is no longer audible', () => {
    const owner = own()
    const live = analyzer()
    owner.replace(live)
    owner.setAudible(false)
    expect(live.dispose).toHaveBeenCalledTimes(1)
    expect(owner.live()).toBeUndefined()
    owner.dispose()
  })

  it('disposes an analyzer offered while audio is not audible', () => {
    const owner = own()
    owner.setAudible(false)
    const late = analyzer()
    owner.replace(late)
    expect(late.dispose).toHaveBeenCalledTimes(1)
    expect(owner.live()).toBeUndefined()
    owner.dispose()
  })
})
