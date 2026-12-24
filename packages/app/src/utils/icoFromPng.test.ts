// The favicon made from one picture: a frame per size, and no object URL left
// behind, whether or not the picture could be read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ICO_SIZES, icoFromPng } from './icoFromPng'

const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
let open: Set<string>
let made: number

beforeEach(() => {
  open = new Set()
  made = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:${made++}`
    open.add(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
    open.delete(url)
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
  ) {
    done(new Blob([new Uint8Array(this.width)], { type: 'image/png' }))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** `decode` is the browser's: the test runner's images never load. */
function decodes(result: () => Promise<void>) {
  HTMLImageElement.prototype.decode = vi.fn(result)
}

describe('icoFromPng', () => {
  it('packs a frame per icon size and releases the picture', async () => {
    decodes(() => Promise.resolve())

    const ico = await icoFromPng(png)

    const bytes = new DataView(await ico.arrayBuffer())
    expect(bytes.getUint16(4, true)).toBe(ICO_SIZES.length)
    const widths = ICO_SIZES.map((_, i) => bytes.getUint8(6 + 16 * i) || 256)
    expect(widths).toEqual(ICO_SIZES)
    expect(made).toBe(1)
    expect(open.size).toBe(0)
  })

  it('releases a picture it cannot read', async () => {
    decodes(() => Promise.reject(new Error('not an image')))

    await expect(icoFromPng(png)).rejects.toThrow('not an image')
    expect(open.size).toBe(0)
  })
})
