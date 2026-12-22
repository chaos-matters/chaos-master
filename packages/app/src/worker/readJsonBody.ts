// Reads a request body as JSON within a byte limit. The platform takes bodies
// far larger than any route here wants, and content-length may be missing or
// wrong, so the body is counted as it arrives and the read stops at the limit.

/** What readJsonBody answers for a body over its limit. */
export const BODY_TOO_LARGE: unique symbol = Symbol('body too large')

/**
 * The body parsed as JSON, or BODY_TOO_LARGE once it holds more than
 * maxBytes bytes: the stream is cancelled there and nothing past the limit is
 * kept. A body of exactly maxBytes is read. A content-length over the limit
 * is refused before anything is read. Throws, as request.json() does, when
 * the body is empty or not JSON.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > maxBytes) {
    await request.body?.cancel()
    return BODY_TOO_LARGE
  }
  if (!request.body) return JSON.parse('')

  const reader = request.body.getReader()
  // One decoder in streaming mode, so a character split across two chunks
  // comes out whole.
  const decoder = new TextDecoder()
  const parts: string[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > maxBytes) {
      await reader.cancel()
      return BODY_TOO_LARGE
    }
    parts.push(decoder.decode(value, { stream: true }))
  }
  parts.push(decoder.decode())
  return JSON.parse(parts.join(''))
}
