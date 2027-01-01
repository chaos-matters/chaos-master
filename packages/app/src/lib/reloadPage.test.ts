/** "Reload page": the flame goes into Recents first, and a page that cannot
 *  keep it, or would come back as the browser's offline page, stays. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepFlameOnReload, reloadPage, takeKeptNotice } from './reloadPage'
import type { FlushOutcome } from './documentLoad'

let answer: () => Promise<Response>
let forget = () => {}
const reload = vi.fn()

/** An editor whose flame does `outcome` when it is to be kept. */
function editor(outcome: FlushOutcome) {
  const keep = vi.fn(() => ({ outcome, name: 'Aurora' }))
  forget = keepFlameOnReload(keep)
  return keep
}

beforeEach(() => {
  answer = () => Promise.resolve(new Response(null))
  vi.stubGlobal(
    'fetch',
    vi.fn(() => answer()),
  )
  const stored = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  })
  reload.mockReset()
})
afterEach(() => {
  forget()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('reloadPage', () => {
  it('keeps the flame, reloads, and the next page can name it once', async () => {
    const keep = editor('saved')
    reload.mockImplementation(() => {
      expect(keep).toHaveBeenCalledOnce()
    })
    await expect(reloadPage(reload)).resolves.toBeUndefined()
    expect(reload).toHaveBeenCalledOnce()
    expect(takeKeptNotice()).toEqual([
      'Your edited flame "Aurora" is in Recents.',
    ])
    expect(takeKeptNotice()).toEqual([])
  })

  it('reloads over a flame nobody edited, and names none', async () => {
    editor('clean')
    await reloadPage(reload)
    expect(reload).toHaveBeenCalledOnce()
    expect(takeKeptNotice()).toEqual([])
  })

  it.each(['full', 'refused'] satisfies FlushOutcome[])(
    'stays when the flame could not be kept: %s',
    async (outcome) => {
      editor(outcome)
      await expect(reloadPage(reload)).resolves.toBe(outcome)
      expect(reload).not.toHaveBeenCalled()
    },
  )

  it('stays when keeping the flame throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    forget = keepFlameOnReload(() => {
      throw new Error('a flame that cannot be cloned')
    })
    await expect(reloadPage(reload)).resolves.toBe('refused')
    expect(reload).not.toHaveBeenCalled()
  })

  it.each([
    ['nothing answers', () => Promise.reject(new TypeError('offline'))],
    [
      'the host is down',
      () => Promise.resolve(new Response(null, { status: 503 })),
    ],
  ])('stays, and keeps nothing, when %s', async (_, answers) => {
    answer = answers
    const keep = editor('saved')
    await expect(reloadPage(reload)).resolves.toBe('offline')
    expect(keep).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads although the browser refuses the line for the next page', async () => {
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new DOMException('denied', 'SecurityError')
      },
    })
    editor('saved')
    await reloadPage(reload)
    expect(reload).toHaveBeenCalledOnce()
    expect(takeKeptNotice()).toEqual([])
  })
})
