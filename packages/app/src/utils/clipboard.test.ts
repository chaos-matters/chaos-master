// Pins the clipboard helper: it answers whether the text reached the
// clipboard, never throws, and hands the text over by hand when it did not.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText, handOverText } from './clipboard'

/** Gives the page's navigator this clipboard, or none. */
function stubClipboard(
  writeText: ((text: string) => Promise<void>) | undefined,
) {
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  })
}

function stubPrompt() {
  const prompt = vi.fn<(message?: string, value?: string) => string | null>(
    () => null,
  )
  vi.stubGlobal('prompt', prompt)
  return prompt
}

afterEach(() => {
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('copyText', () => {
  it('answers yes once the browser took the text', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    stubClipboard(writeText)
    await expect(copyText('hello')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledExactlyOnceWith('hello')
  })

  it('answers no when the browser refuses, and does not throw', async () => {
    stubClipboard(() =>
      Promise.reject(
        new DOMException('Document is not focused.', 'NotAllowedError'),
      ),
    )
    await expect(copyText('hello')).resolves.toBe(false)
  })

  it('answers no when writeText throws before it returns a promise', async () => {
    stubClipboard(() => {
      throw new TypeError('Illegal invocation')
    })
    await expect(copyText('hello')).resolves.toBe(false)
  })

  it('answers no where the browser has no clipboard', async () => {
    stubClipboard(undefined)
    await expect(copyText('hello')).resolves.toBe(false)
  })

  // Safari only allows a write inside the tap that asked for it, so the
  // helper must reach writeText before its first await.
  it('asks the browser in the same tick as the call', () => {
    const writeText = vi.fn(() => Promise.resolve())
    stubClipboard(writeText)
    void copyText('now')
    expect(writeText).toHaveBeenCalledExactlyOnceWith('now')
  })
})

describe('handOverText', () => {
  it('selects all of a text field that shows the text', () => {
    const field = document.createElement('textarea')
    field.value = 'https://example.test/?s=abc'
    document.body.append(field)
    const prompt = stubPrompt()
    handOverText(field.value, { select: field })
    expect([field.selectionStart, field.selectionEnd]).toEqual([
      0,
      field.value.length,
    ])
    expect(prompt).not.toHaveBeenCalled()
  })

  it('selects the text of any other element that shows it', () => {
    const pre = document.createElement('pre')
    pre.textContent = 'a prompt for the agent'
    document.body.append(pre)
    stubPrompt()
    handOverText('a prompt for the agent', { select: pre })
    expect(window.getSelection()?.toString()).toBe('a prompt for the agent')
  })

  it('opens a prompt holding the text when it is not on screen', () => {
    const prompt = stubPrompt()
    handOverText('{"a":1}', { prompt: 'Copy this JSON' })
    expect(prompt).toHaveBeenCalledExactlyOnceWith('Copy this JSON', '{"a":1}')
  })

  it('opens no prompt for a copy nobody tapped for', () => {
    const prompt = stubPrompt()
    handOverText('text', { auto: true })
    expect(prompt).not.toHaveBeenCalled()
  })
})
