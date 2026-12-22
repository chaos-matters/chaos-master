// Pins the clipboard helper: it answers whether the text reached the
// clipboard and never throws, and a refused text can be selected instead.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText, selectText } from './clipboard'

/** Gives the page's navigator this clipboard, or none. */
function stubClipboard(
  writeText: ((text: string) => Promise<void>) | undefined,
) {
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  })
}

afterEach(() => {
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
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

describe('selectText', () => {
  it('selects all of a text field', () => {
    const field = document.createElement('textarea')
    field.value = 'https://example.test/?s=abc'
    document.body.append(field)
    selectText(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([
      0,
      field.value.length,
    ])
  })

  it('selects the text of any other element', () => {
    const pre = document.createElement('pre')
    pre.textContent = 'a prompt for the agent'
    document.body.append(pre)
    selectText(pre)
    expect(window.getSelection()?.toString()).toBe('a prompt for the agent')
  })
})
