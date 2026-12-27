import { isShortLinkExpired, shortLinkTimings } from '@/lib/shortLink'
import { BODY_TOO_LARGE, readJsonBody } from '../readJsonBody'
import { MAX_SHORTEN_BODY, MAX_SHORTEN_PAYLOAD } from '../types'
import { errMsg, generateShortId, isShortId, json } from '../utils'
import type { Env } from '../types'

export type ShortLinkLookup =
  | { status: 'found'; payload: string }
  | { status: 'expired' }
  | { status: 'missing' }

/**
 * Look up a short link in KV along with its `{ until }` expiry metadata.
 * Entries without metadata stay live until KV evicts them on its own expiration.
 */
export async function readShortLink(
  env: Env,
  shortId: string,
): Promise<ShortLinkLookup> {
  const { value, metadata } = (await env.KV_SHORTENER.getWithMetadata(
    shortId,
  )) as { value: string | null; metadata: unknown }
  if (!value) return { status: 'missing' }
  if (isShortLinkExpired(metadata)) return { status: 'expired' }
  return { status: 'found', payload: value }
}

/**
 * Create a short link (POST /api/shorten).
 */
export async function handleShortenPost(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    const parsed = await readJsonBody(request, MAX_SHORTEN_BODY)
    if (parsed === BODY_TOO_LARGE) {
      return json({ error: 'Payload too large' }, 413)
    }
    const { payload } = parsed as { payload?: unknown }
    if (typeof payload !== 'string' || payload.length === 0) {
      return json({ error: 'Invalid payload' }, 400)
    }
    // The stored value is capped by its characters; the body bound above is
    // only there so an oversized request is not read whole.
    if (payload.length > MAX_SHORTEN_PAYLOAD) {
      return json({ error: 'Payload too large' }, 413)
    }
    const shortId = generateShortId()
    const { until, expiration } = shortLinkTimings()
    await env.KV_SHORTENER.put(shortId, payload, {
      expiration,
      metadata: { until },
    })
    return json({ id: shortId })
  } catch (err) {
    console.error('Error handling /api/shorten POST:', errMsg(err))
    return json({ error: 'Bad request' }, 400)
  }
}

/**
 * Resolve a short link's payload (GET /api/shorten/:id).
 */
export async function handleShortenGet(
  pathname: string,
  env: Env,
): Promise<Response> {
  const shortId = pathname.split('/').pop()
  if (!shortId) return json({ error: 'Missing ID' }, 400)
  // Anything that is not a short id is an unknown link, the same 404 the app
  // already explains as a link that could not be found or has expired.
  if (!isShortId(shortId)) return json({ error: 'Not found' }, 404)
  try {
    const lookup = await readShortLink(env, shortId)
    if (lookup.status === 'missing') return json({ error: 'Not found' }, 404)
    if (lookup.status === 'expired') return json({ error: 'expired' }, 410)
    return json({ payload: lookup.payload })
  } catch (err) {
    console.error('Error handling /api/shorten GET:', errMsg(err))
    return json({ error: 'Server error' }, 500)
  }
}
