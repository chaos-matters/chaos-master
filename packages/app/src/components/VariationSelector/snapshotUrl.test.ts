// Tests that a preview snapshot's object URL outlives its load and is still revoked exactly once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotUrls, RETIRE_AFTER_MS } from './snapshotUrl'

/** An Image whose load the test settles by hand. */
class FakeImage {
  static made: FakeImage[] = []
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  src = ''
  constructor() {
    FakeImage.made.push(this)
  }
}

let created: string[]
let revoked: string[]
let next: number

/** Whether a URL can still be fetched: created and not yet revoked. */
const live = (url: string | undefined) =>
  url !== undefined && created.includes(url) && !revoked.includes(url)

beforeEach(() => {
  vi.useFakeTimers()
  created = []
  revoked = []
  next = 0
  FakeImage.made = []
  vi.stubGlobal('Image', FakeImage)
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:test/${String(next++)}`
    created.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    revoked.push(url)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const blob = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })

describe('createSnapshotUrls', () => {
  it('keeps the URL alive while its image loads, then shows it', () => {
    const shown: (string | undefined)[] = []
    const urls = createSnapshotUrls((url) => shown.push(url))

    urls.load(blob())
    const image = FakeImage.made[0]!
    expect(live(image.src)).toBe(true)
    expect(shown).toEqual([])

    image.onload?.()
    expect(shown).toEqual([image.src])
    expect(live(image.src)).toBe(true)
  })

  it('does not revoke a shown snapshot when its request is withdrawn', () => {
    // The capture effect re-runs after the snapshot is shown; that used to
    // revoke the URL the tile's background still pointed at.
    const shown: (string | undefined)[] = []
    const urls = createSnapshotUrls((url) => shown.push(url))

    const withdraw = urls.load(blob())
    FakeImage.made[0]!.onload?.()
    withdraw()

    expect(live(shown.at(-1))).toBe(true)
    expect(revoked).toEqual([])
  })

  it('revokes a withdrawn URL only once its load has settled', () => {
    const shown: (string | undefined)[] = []
    const urls = createSnapshotUrls((url) => shown.push(url))

    const withdraw = urls.load(blob())
    const image = FakeImage.made[0]!
    withdraw()
    expect(live(image.src)).toBe(true)

    image.onload?.()
    expect(shown).toEqual([])
    expect(revoked).toEqual([image.src])
  })

  it('revokes the URL of an image that failed to load', () => {
    const shown: (string | undefined)[] = []
    const urls = createSnapshotUrls((url) => shown.push(url))

    urls.load(blob())
    const image = FakeImage.made[0]!
    image.onerror?.()

    expect(shown).toEqual([])
    expect(revoked).toEqual([image.src])
  })

  it('retires the old snapshot after the new one is shown, and only then', () => {
    const order: string[] = []
    const urls = createSnapshotUrls((url) => order.push(`show ${String(url)}`))
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
      revoked.push(url)
      order.push(`revoke ${url}`)
    })

    urls.load(blob())
    FakeImage.made[0]!.onload?.()
    urls.load(blob())
    FakeImage.made[1]!.onload?.()
    // The old tile background may still be fetching it.
    vi.advanceTimersByTime(RETIRE_AFTER_MS - 1)
    expect(order).toEqual(['show blob:test/0', 'show blob:test/1'])
    vi.advanceTimersByTime(1)

    expect(order).toEqual([
      'show blob:test/0',
      'show blob:test/1',
      'revoke blob:test/0',
    ])
  })

  it('clears the shown snapshot and revokes it', () => {
    const shown: (string | undefined)[] = []
    const urls = createSnapshotUrls((url) => shown.push(url))

    urls.load(blob())
    FakeImage.made[0]!.onload?.()
    urls.clear()
    expect(shown.at(-1)).toBeUndefined()
    vi.advanceTimersByTime(RETIRE_AFTER_MS)

    expect(revoked).toEqual(['blob:test/0'])
  })

  it('revokes every URL it created once disposed, and no URL twice', () => {
    const urls = createSnapshotUrls(() => {})

    urls.load(blob())
    FakeImage.made[0]!.onload?.() // shown
    urls.load(blob()) // still loading at disposal
    urls.load(blob())
    FakeImage.made[2]!.onerror?.() // failed
    urls.dispose()
    // A tile that unmounts just after its snapshot appeared may still be
    // fetching it: the shown URL outlives the preview briefly.
    expect(revoked).toEqual(['blob:test/2'])
    FakeImage.made[1]!.onload?.() // settles after disposal
    vi.advanceTimersByTime(RETIRE_AFTER_MS)

    expect(created).toHaveLength(3)
    expect([...revoked].sort()).toEqual([...created].sort())
    expect(urls.load(blob())).toBeTypeOf('function')
    expect(created).toHaveLength(3)
  })
})
