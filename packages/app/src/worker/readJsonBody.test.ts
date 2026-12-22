// readJsonBody against bodies the platform can hand a route: no
// content-length, a wrong one, chunks that split a character, and a stream
// that never ends.
import { describe, expect, it } from 'vitest'
import { BODY_TOO_LARGE, readJsonBody } from './readJsonBody'

const encode = (text: string) => new TextEncoder().encode(text)

/** A body from these chunks, counting how many were pulled and whether it was cancelled. */
function chunked(chunks: Uint8Array[]) {
  const seen = { pulled: 0, cancelled: false }
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks[seen.pulled]
      if (!next) {
        controller.close()
        return
      }
      seen.pulled += 1
      controller.enqueue(next)
    },
    cancel() {
      seen.cancelled = true
    },
  })
  return { stream, seen }
}

/** A body that never ends: 64 KiB of spaces per pull. */
function endless() {
  const seen = { pulled: 0, cancelled: false }
  const chunk = new Uint8Array(64 * 1024).fill(0x20)
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      seen.pulled += 1
      controller.enqueue(chunk)
    },
    cancel() {
      seen.cancelled = true
    },
  })
  return { stream, seen }
}

/** The request shape the helper reads, with any content-length, true or not. */
function requestOf(
  body: ReadableStream<Uint8Array> | null,
  contentLength?: string,
): Request {
  const headers = new Headers()
  if (contentLength !== undefined) headers.set('content-length', contentLength)
  return { headers, body } as unknown as Request
}

describe('readJsonBody', () => {
  it('reads a body without a content-length', async () => {
    const { stream } = chunked([encode('{"a":'), encode('1}')])
    expect(await readJsonBody(requestOf(stream), 100)).toEqual({ a: 1 })
  })

  it('reads a body of exactly the limit, and refuses one byte more', async () => {
    const text = `{"p":"${'x'.repeat(92)}"}` // 100 bytes
    expect(encode(text).byteLength).toBe(100)
    const exact = chunked([encode(text)])
    expect(await readJsonBody(requestOf(exact.stream), 100)).toEqual({
      p: 'x'.repeat(92),
    })
    const over = chunked([encode(text)])
    expect(await readJsonBody(requestOf(over.stream), 99)).toBe(BODY_TOO_LARGE)
  })

  it('stops reading an endless body at the limit and cancels it', async () => {
    const { stream, seen } = endless()
    const result = await readJsonBody(requestOf(stream), 1024 * 1024)
    expect(result).toBe(BODY_TOO_LARGE)
    expect(seen.cancelled).toBe(true)
    // 16 chunks of 64 KiB fill the limit; the 17th goes over it.
    expect(seen.pulled).toBeLessThanOrEqual(18)
  })

  it('counts the bytes that arrive, not the content-length that says fewer', async () => {
    const { stream, seen } = endless()
    expect(await readJsonBody(requestOf(stream, '10'), 200_000)).toBe(
      BODY_TOO_LARGE,
    )
    expect(seen.cancelled).toBe(true)
  })

  it('refuses a content-length over the limit without reading', async () => {
    const { stream, seen } = endless()
    expect(await readJsonBody(requestOf(stream, '101'), 100)).toBe(
      BODY_TOO_LARGE,
    )
    expect(seen.pulled).toBe(0)
    expect(seen.cancelled).toBe(true)
  })

  it('ignores a content-length that is not a number', async () => {
    const { stream } = chunked([encode('[1,2]')])
    expect(await readJsonBody(requestOf(stream, 'lots'), 100)).toEqual([1, 2])
  })

  it('keeps a character whose bytes arrive in two chunks', async () => {
    // "\u00e9" is C3 A9 and the treble clef is F0 9D 84 9E: cut inside both.
    const bytes = encode('{"t":"caf\u00e9 \u{1d11e}"}')
    const e = bytes.indexOf(0xc3) + 1
    const clef = bytes.indexOf(0xf0) + 1
    const { stream } = chunked([
      bytes.slice(0, e),
      bytes.slice(e, clef),
      bytes.slice(clef),
    ])
    expect(await readJsonBody(requestOf(stream), 100)).toEqual({
      t: 'caf\u00e9 \u{1d11e}',
    })
  })

  it('throws, as request.json() does, for an empty body or one that is not JSON', async () => {
    await expect(readJsonBody(requestOf(null), 100)).rejects.toThrow(
      SyntaxError,
    )
    const { stream } = chunked([encode('not json')])
    await expect(readJsonBody(requestOf(stream), 100)).rejects.toThrow(
      SyntaxError,
    )
  })

  it('reads a real Request', async () => {
    const request = new Request('https://x.test/', {
      method: 'POST',
      body: JSON.stringify({ payload: 'abc' }),
    })
    expect(await readJsonBody(request, 100)).toEqual({ payload: 'abc' })
  })
})
