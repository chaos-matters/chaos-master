// Pins the copy button primitive: "copied" shows only after a copy worked,
// for a moment, and a refused copy hands the text over instead. There are no
// dialogs around it here, so a prompt stands in for the one that would hold
// the text (components/Modal/useTextToCopy.test.tsx).
import { createRoot } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCopyFeedback } from './createCopyFeedback'

let writes: string[]
let refuse: boolean

beforeEach(() => {
  vi.useFakeTimers()
  writes = []
  refuse = false
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text: string) => {
        writes.push(text)
        return refuse
          ? Promise.reject(new DOMException('denied', 'NotAllowedError'))
          : Promise.resolve()
      },
    },
  })
})

function stubPrompt() {
  const prompt = vi.fn<(message?: string, value?: string) => string | null>(
    () => null,
  )
  vi.stubGlobal('prompt', prompt)
  return prompt
}

afterEach(() => {
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function withFeedback(ms?: number) {
  let dispose!: () => void
  const feedback = createRoot((d) => {
    dispose = d
    return createCopyFeedback(ms)
  })
  return { ...feedback, dispose }
}

describe('createCopyFeedback', () => {
  it('says copied after the copy worked, then goes back', async () => {
    const { copied, copy, dispose } = withFeedback(1500)
    expect(copied()).toBe(false)
    await expect(copy('hi')).resolves.toBe(true)
    expect(copied()).toBe(true)
    vi.advanceTimersByTime(1499)
    expect(copied()).toBe(true)
    vi.advanceTimersByTime(1)
    expect(copied()).toBe(false)
    dispose()
  })

  it('says nothing when the copy was refused, and hands the text over', async () => {
    refuse = true
    const prompt = stubPrompt()
    const { copied, copy, dispose } = withFeedback()
    await expect(copy('the text', { title: 'Copy this link' })).resolves.toBe(
      false,
    )
    expect(copied()).toBe(false)
    expect(prompt).toHaveBeenCalledExactlyOnceWith('Copy this link', 'the text')
    dispose()
  })

  it('selects a refused text where it is on screen instead', async () => {
    refuse = true
    const prompt = stubPrompt()
    const field = document.createElement('textarea')
    field.value = 'the text'
    const { copy, dispose } = withFeedback()
    await copy('the text', { select: field })
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 8])
    expect(prompt).not.toHaveBeenCalled()
    dispose()
  })

  it('opens nothing for a refused copy nobody tapped for', async () => {
    refuse = true
    const prompt = stubPrompt()
    const { copy, dispose } = withFeedback()
    await copy('the text', { auto: true })
    expect(prompt).not.toHaveBeenCalled()
    dispose()
  })

  it('takes back an earlier copied when the next copy is refused', async () => {
    stubPrompt()
    const { copied, copy, dispose } = withFeedback()
    await copy('first')
    expect(copied()).toBe(true)
    refuse = true
    await copy('second')
    expect(copied()).toBe(false)
    dispose()
  })

  it('restarts the moment on a second copy instead of cutting it short', async () => {
    const { copied, copy, dispose } = withFeedback(2000)
    await copy('one')
    vi.advanceTimersByTime(1500)
    await copy('two')
    vi.advanceTimersByTime(1500)
    expect(copied()).toBe(true)
    vi.advanceTimersByTime(500)
    expect(copied()).toBe(false)
    dispose()
  })

  it('copies nothing for empty text', async () => {
    const { copied, copy, dispose } = withFeedback()
    await expect(copy('')).resolves.toBe(false)
    expect(writes).toEqual([])
    expect(copied()).toBe(false)
    dispose()
  })

  it('reports what a custom write answered, for copies that are not text', async () => {
    const { copied, copy, dispose } = withFeedback()
    await expect(copy(() => Promise.resolve(false))).resolves.toBe(false)
    expect(copied()).toBe(false)
    await expect(copy(() => Promise.resolve(true))).resolves.toBe(true)
    expect(copied()).toBe(true)
    dispose()
  })

  it('treats a custom write that throws as refused', async () => {
    const { copied, copy, dispose } = withFeedback()
    await expect(copy(() => Promise.reject(new Error('no')))).resolves.toBe(
      false,
    )
    // A browser with no clipboard throws before there is a promise at all.
    await expect(
      copy(() => {
        throw new TypeError('no clipboard')
      }),
    ).resolves.toBe(false)
    expect(copied()).toBe(false)
    dispose()
  })

  it('leaves no timer behind once its owner is gone', async () => {
    const { copy, dispose } = withFeedback()
    await copy('hi')
    expect(vi.getTimerCount()).toBe(1)
    dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
