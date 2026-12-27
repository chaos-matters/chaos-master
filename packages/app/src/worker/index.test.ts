import { afterEach, describe, expect, it, vi } from 'vitest'
import { example1 } from '@/flame/examples/example1'
import { SHOWCASE_CONSENT_VERSION } from '@/lib/communityShowcase'
import { SHORT_LINK_GRACE_SECONDS, SHORT_LINK_STORE_TTL_SECONDS, SHORT_LINK_TTL_SECONDS, } from '@/lib/shortLink'
import worker from './index'
import { resolveOgCard } from './routes/og'
import { MAX_DISCORD_UPLOAD, MAX_OG_UPLOAD, MAX_SHORTEN_BODY, MAX_SHORTEN_PAYLOAD, } from './types'
import type { Env } from './index'

// ── Hand-mocked bindings (no Miniflare needed) ──────────────────────────────
type KvPutOptions = {
  expiration?: number
  expirationTtl?: number
  metadata?: unknown
}

function makeKv() {
  const store = new Map<string, string>()
  const meta = new Map<string, unknown>()
  const expirations = new Map<string, number>()
  return {
    store,
    meta,
    expirations,
    get: vi.fn((k: string) => Promise.resolve(store.get(k) ?? null)),
    getWithMetadata: vi.fn((k: string) =>
      Promise.resolve({
        value: store.get(k) ?? null,
        metadata: store.has(k) ? (meta.get(k) ?? null) : null,
      }),
    ),
    put: vi.fn((k: string, v: string, opts?: KvPutOptions) => {
      store.set(k, v)
      if (opts && 'metadata' in opts && opts.metadata !== undefined) {
        meta.set(k, opts.metadata)
      } else {
        meta.delete(k)
      }
      if (opts?.expiration !== undefined) {
        expirations.set(k, opts.expiration)
      } else {
        expirations.delete(k)
      }
      return Promise.resolve()
    }),
  }
}

function makeR2() {
  const store = new Map<string, Uint8Array>()
  return {
    store,
    head: vi.fn((k: string) =>
      Promise.resolve(store.has(k) ? { key: k } : null),
    ),
    put: vi.fn((k: string, v: Uint8Array) => {
      store.set(k, v)
      return Promise.resolve()
    }),
    get: vi.fn((k: string) =>
      Promise.resolve(store.has(k) ? { body: store.get(k) } : null),
    ),
  }
}
const passLimiter = { limit: vi.fn(() => Promise.resolve({ success: true })) }

function makeEnv(over: Partial<Env> = {}): Env {
  return {
    KV_SHORTENER: makeKv(),
    OG_IMAGES: makeR2(),
    API_RL: passLimiter,
    DISCORD_RL: passLimiter,
    ASSETS: {
      fetch: () =>
        Promise.resolve(
          new Response(
            '<html><head><title>old</title></head><body></body></html>',
            { headers: { 'Content-Type': 'text/html' } },
          ),
        ),
    },
    ...over,
  }
}

const ctx = {}
// Base64 of the 8-byte PNG signature — passes the `iVBORw0KGgo` prefix check.
const PNG = btoa(
  String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
)
const SHOWCASE_PNG = (() => {
  const bytes = new Uint8Array(24)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(8, 13)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  view.setUint32(16, 640)
  view.setUint32(20, 480)
  return btoa(String.fromCharCode(...bytes))
})()
const KEY = 'a'.repeat(32)
const post = (url: string, body: unknown) =>
  new Request(url, { method: 'POST', body: JSON.stringify(body) })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/**
 * A POST whose JSON body arrives as a stream with no content-length:
 * `{"<field>":"<value>","pad":"<spaces>"}` with the pad cut into 64 KiB
 * chunks until the body holds about `bytes` bytes. Counts the chunks pulled
 * and whether the reader cancelled it.
 */
function streamedPost(
  url: string,
  fields: Record<string, string>,
  bytes: number,
) {
  const seen = { pulled: 0, cancelled: false }
  const encoder = new TextEncoder()
  const head = encoder.encode(`${JSON.stringify(fields).slice(0, -1)},"pad":"`)
  const pad = new Uint8Array(64 * 1024).fill(0x20)
  const padChunks = Math.ceil(bytes / pad.byteLength)
  const chunks = [
    head,
    ...Array.from({ length: padChunks }, () => pad),
    encoder.encode('"}'),
  ]
  const body = new ReadableStream<Uint8Array>({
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
  const request = new Request(url, {
    method: 'POST',
    body,
    duplex: 'half',
  } as RequestInit)
  return { request, seen, chunks: chunks.length }
}

// Mirror of the Worker's `ogKey` so a test can address the same content key.
async function ogKey(encoded: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(encoded),
  )
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
}

describe('worker /api/og — S-1 OG integrity', () => {
  it('rejects a non-hex key with 400', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/og/not-a-key', { image: PNG }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(400)
  })

  it('rejects a non-PNG image with 415', async () => {
    const res = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, { image: btoa('not a png') }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(415)
  })

  it('is immutable: first write stores, second is deduped (not overwritten)', async () => {
    const env = makeEnv()
    const r2 = env.OG_IMAGES as ReturnType<typeof makeR2>
    const first = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, { image: PNG, title: 'A' }),
      env,
      ctx,
    )
    expect(first.status).toBe(200)
    expect(r2.put).toHaveBeenCalledTimes(1)

    const second = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, { image: PNG, title: 'EVIL' }),
      env,
      ctx,
    )
    expect(second.status).toBe(200)
    expect((await second.json()) as { deduped?: boolean }).toMatchObject({
      deduped: true,
    })
    expect(r2.put).toHaveBeenCalledTimes(1) // never overwritten
    // Nor is the card's text: the first upload's title stands.
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    expect(JSON.parse(kv.store.get(`og:${KEY}`)!)).toMatchObject({ t: 'A' })
  })

  it('rejects an image over the upload cap with 413', async () => {
    const env = makeEnv()
    const res = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, {
        image: `iVBORw0KGgo${'A'.repeat(MAX_OG_UPLOAD)}`,
      }),
      env,
      ctx,
    )
    expect(res.status).toBe(413)
    expect(
      (env.OG_IMAGES as ReturnType<typeof makeR2>).put,
    ).not.toHaveBeenCalled()
  })

  it('stops reading a body over the cap that has no content-length', async () => {
    const env = makeEnv()
    const { request, seen, chunks } = streamedPost(
      `https://x.test/api/og/${KEY}`,
      { image: PNG, title: 'Fern' },
      2 * MAX_OG_UPLOAD,
    )
    const res = await worker.fetch(request, env, ctx)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'Image too large' })
    expect(seen.cancelled).toBe(true)
    expect(seen.pulled).toBeLessThan(chunks / 2 + 3)
    expect(
      (env.OG_IMAGES as ReturnType<typeof makeR2>).put,
    ).not.toHaveBeenCalled()
  })

  it('stores the image and the card text, the text for SHORT_LINK_STORE_TTL_SECONDS', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const res = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, {
        image: PNG,
        title: 'Fern',
        description: 'Four transforms',
      }),
      env,
      ctx,
    )
    expect(res.status).toBe(200)
    expect((env.OG_IMAGES as ReturnType<typeof makeR2>).store.has(KEY)).toBe(
      true,
    )
    expect(kv.put).toHaveBeenCalledWith(`og:${KEY}`, expect.any(String), {
      expirationTtl: SHORT_LINK_STORE_TTL_SECONDS,
    })
  })

  it('writes the card text again once it has expired, and not the image', async () => {
    // The image never expires and the text does, after SHORT_LINK_STORE_TTL_SECONDS. A later
    // share of the same flame was deduped before the text was written, so
    // from then on the link preview fell back to the defaults for good.
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const r2 = env.OG_IMAGES as ReturnType<typeof makeR2>
    const upload = { image: PNG, title: 'Fern', description: 'Four transforms' }
    await worker.fetch(post(`https://x.test/api/og/${KEY}`, upload), env, ctx)
    kv.store.delete(`og:${KEY}`) // what KV does after SHORT_LINK_STORE_TTL_SECONDS
    kv.put.mockClear()

    const again = await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, upload),
      env,
      ctx,
    )

    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ ok: true, deduped: true })
    expect(r2.put).toHaveBeenCalledTimes(1)
    expect(kv.put).toHaveBeenCalledWith(`og:${KEY}`, expect.any(String), {
      expirationTtl: SHORT_LINK_STORE_TTL_SECONDS,
    })
    expect(await resolveOgCard(env, 'https://x.test', KEY)).toEqual({
      title: 'Fern',
      description: 'Four transforms',
      imageUrl: `https://x.test/og/${KEY}`,
    })
  })

  it('keeps a shared card alive: a deduped upload renews the text it has', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, { image: PNG, title: 'Fern' }),
      env,
      ctx,
    )
    kv.put.mockClear()

    await worker.fetch(
      post(`https://x.test/api/og/${KEY}`, { image: PNG, title: 'Other' }),
      env,
      ctx,
    )

    expect(kv.put).toHaveBeenCalledTimes(1)
    expect(kv.put).toHaveBeenCalledWith(`og:${KEY}`, expect.any(String), {
      expirationTtl: SHORT_LINK_STORE_TTL_SECONDS,
    })
    expect(JSON.parse(kv.store.get(`og:${KEY}`)!)).toMatchObject({
      t: 'Fern',
      img: 1,
    })
  })
})

describe('worker /api/shorten — S-2 payload cap', () => {
  it('shortens a valid payload', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'abc' }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(((await res.json()) as { id: string }).id).toMatch(
      /^[A-Za-z0-9]{8}$/,
    )
  })

  it('rejects an over-cap payload with 413', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', {
        payload: 'x'.repeat(256 * 1024 + 1),
      }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(413)
  })

  it('stops reading a body over the cap that has no content-length', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const { request, seen, chunks } = streamedPost(
      'https://x.test/api/shorten',
      { payload: 'abc' },
      4 * MAX_SHORTEN_BODY,
    )
    const res = await worker.fetch(request, env, ctx)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'Payload too large' })
    expect(seen.cancelled).toBe(true)
    expect(seen.pulled).toBeLessThan(chunks / 4 + 3)
    expect(kv.put).not.toHaveBeenCalled()
  })

  // The cap counts characters of the payload; a body counts bytes. A payload
  // at the cap is accepted however many bytes its characters take in JSON.
  it.each([
    ['ASCII', 'x'],
    ['three-byte', '€'],
    ['escaped control', '\u0001'],
  ])('accepts a payload of 256 KiB %s characters', async (_, char) => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', {
        payload: char.repeat(MAX_SHORTEN_PAYLOAD),
      }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(200)
  })

  it('rejects an empty payload with 400', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', { payload: '' }),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(400)
  })

  it('fails open when the rate limiter throws — S-4 fail-open', async () => {
    const env = makeEnv({
      API_RL: {
        limit: () => {
          throw new Error('rate limiter down')
        },
      },
    })
    const res = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'abc' }),
      env,
      ctx,
    )
    expect(res.status).toBe(200)
  })
})

describe('worker short links — only a short id reaches the store', () => {
  // The store also holds the card texts (og:<key>) and the Discord counters
  // (dshare:<ip>:<day>). Every id ever issued is eight letters and digits.
  const notIds = [
    'og:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'dshare:203.0.113.9:2026-12-22',
    'Ab3dE6g',
    'Ab3dE6gH9',
    'Ab3d-6gH',
  ]

  it.each(notIds)(
    'answers /api/shorten/%s as an unknown link, unread',
    async (id) => {
      const env = makeEnv()
      const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
      kv.store.set(id, 'secret')
      const res = await worker.fetch(
        // The colons go in as they are: a path keeps them unescaped.
        new Request(`https://x.test/api/shorten/${id}`),
        env,
        ctx,
      )
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'Not found' })
      expect(kv.get).not.toHaveBeenCalled()
      expect(kv.getWithMetadata).not.toHaveBeenCalled()
    },
  )

  it.each(notIds)(
    'serves ?s=%s as the app with the default card, unread',
    async (id) => {
      const env = makeEnv()
      const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
      const res = await worker.fetch(
        new Request(`https://x.test/?s=${encodeURIComponent(id)}`),
        env,
        ctx,
      )
      expect(res.status).toBe(200)
      const html = await res.text()
      expect(html).toContain('<title>Fractal Flame — Lumen Apeiron</title>')
      expect(html).toContain('content="https://x.test/og-cover.jpg"')
      expect(kv.get).not.toHaveBeenCalled()
      expect(kv.getWithMetadata).not.toHaveBeenCalled()
    },
  )

  it('still opens an issued short link, by the API and by ?s=', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const made = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'payload-short' }),
      env,
      ctx,
    )
    const { id } = (await made.json()) as { id: string }
    kv.store.set(
      `og:${await ogKey('payload-short')}`,
      JSON.stringify({ t: 'Fern', d: 'Four transforms', img: 1 }),
    )

    const api = await worker.fetch(
      new Request(`https://x.test/api/shorten/${id}`),
      env,
      ctx,
    )
    expect(await api.json()).toEqual({ payload: 'payload-short' })

    const page = await worker.fetch(
      new Request(`https://x.test/?s=${id}`),
      env,
      ctx,
    )
    expect(await page.text()).toContain('<title>Fern</title>')
  })
})

describe('worker short links — two-year lifetime and 90-day grace expiry', () => {
  it('stores { until } for 730 days and KV expiration 90 days later, serving a fresh link', async () => {
    vi.useFakeTimers()
    const createdAtSec = 1_800_000_000
    vi.setSystemTime(createdAtSec * 1000)

    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const made = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'payload-fresh' }),
      env,
      ctx,
    )
    expect(made.status).toBe(200)
    const { id } = (await made.json()) as { id: string }

    const expectedUntil = createdAtSec + SHORT_LINK_TTL_SECONDS
    expect(kv.put).toHaveBeenCalledWith(id, 'payload-fresh', {
      expiration: expectedUntil + SHORT_LINK_GRACE_SECONDS,
      metadata: { until: expectedUntil },
    })

    kv.store.set(
      `og:${await ogKey('payload-fresh')}`,
      JSON.stringify({ t: 'Fresh Flame', d: 'Still open', img: 1 }),
    )

    // One second before `until`, the link and its preview are still live.
    vi.setSystemTime((expectedUntil - 1) * 1000)
    const api = await worker.fetch(
      new Request(`https://x.test/api/shorten/${id}`),
      env,
      ctx,
    )
    expect(api.status).toBe(200)
    expect(await api.json()).toEqual({ payload: 'payload-fresh' })

    const page = await worker.fetch(
      new Request(`https://x.test/?s=${id}`),
      env,
      ctx,
    )
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('<title>Fresh Flame</title>')
  })

  it('answers 410 { error: "expired" } without payload once until has passed', async () => {
    vi.useFakeTimers()
    const createdAtSec = 1_800_000_000
    vi.setSystemTime(createdAtSec * 1000)

    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const id = 'Ab3dE6gH'
    const until = createdAtSec + SHORT_LINK_TTL_SECONDS
    await kv.put(id, 'payload-ended', {
      expiration: until + SHORT_LINK_GRACE_SECONDS,
      metadata: { until },
    })

    // At `until`, the entry is still in KV (90-day grace) but ended for visitors.
    vi.setSystemTime(until * 1000)
    const api = await worker.fetch(
      new Request(`https://x.test/api/shorten/${id}`),
      env,
      ctx,
    )
    expect(api.status).toBe(410)
    const body = (await api.json()) as Record<string, unknown>
    expect(body).toEqual({ error: 'expired' })
    expect(body).not.toHaveProperty('payload')
  })

  it('serves the default OG card for an ended ?s= link as if it were unknown', async () => {
    vi.useFakeTimers()
    const createdAtSec = 1_800_000_000
    vi.setSystemTime(createdAtSec * 1000)

    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const id = 'Ab3dE6gH'
    const until = createdAtSec + SHORT_LINK_TTL_SECONDS
    await kv.put(id, 'payload-ended', {
      expiration: until + SHORT_LINK_GRACE_SECONDS,
      metadata: { until },
    })
    kv.store.set(
      `og:${await ogKey('payload-ended')}`,
      JSON.stringify({ t: 'Ended Flame', d: 'Should not show', img: 1 }),
    )

    vi.setSystemTime(until * 1000)
    const page = await worker.fetch(
      new Request(`https://x.test/?s=${id}`),
      env,
      ctx,
    )
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('<title>Fractal Flame — Lumen Apeiron</title>')
    expect(html).toContain('content="https://x.test/og-cover.jpg"')
    expect(html).not.toContain('Ended Flame')
  })

  it('still serves an entry without metadata as today', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const id = 'Legacy12'
    kv.store.set(id, 'payload-legacy')
    kv.store.set(
      `og:${await ogKey('payload-legacy')}`,
      JSON.stringify({ t: 'Legacy Flame', d: 'No metadata', img: 1 }),
    )

    const api = await worker.fetch(
      new Request(`https://x.test/api/shorten/${id}`),
      env,
      ctx,
    )
    expect(api.status).toBe(200)
    expect(await api.json()).toEqual({ payload: 'payload-legacy' })

    const page = await worker.fetch(
      new Request(`https://x.test/?s=${id}`),
      env,
      ctx,
    )
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('<title>Legacy Flame</title>')
  })

  it('answers 404 for an unknown short id and serves the default card', async () => {
    const env = makeEnv()
    const api = await worker.fetch(
      new Request('https://x.test/api/shorten/Unkn0wn1'),
      env,
      ctx,
    )
    expect(api.status).toBe(404)
    expect(await api.json()).toEqual({ error: 'Not found' })

    const page = await worker.fetch(
      new Request('https://x.test/?s=Unkn0wn1'),
      env,
      ctx,
    )
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('<title>Fractal Flame — Lumen Apeiron</title>')
    expect(html).toContain('content="https://x.test/og-cover.jpg"')
  })
})

describe('worker /api/share-discord — community showcase staging', () => {
  function discordBody(showcase?: unknown) {
    return {
      image: SHOWCASE_PNG,
      title: 'Shared Flame',
      author: 'Ada Artist',
      token: '',
      showcase,
    }
  }

  function successfulDiscord() {
    return vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
  }

  it('stages an explicitly consented share as pending and unpublished', async () => {
    const db = makeD1([])
    const r2 = makeR2()
    vi.stubGlobal('fetch', successfulDiscord())
    const res = await worker.fetch(
      post(
        'https://x.test/api/share-discord',
        discordBody({
          consent: true,
          consentVersion: SHOWCASE_CONSENT_VERSION,
          flame: example1,
          shareUrl: 'https://x.test/?flame=abc',
        }),
      ),
      makeEnv({
        CONTENT_DB: db,
        OG_IMAGES: r2,
        DISCORD_WEBHOOK_URL: 'https://discord.test/webhook',
      }),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, showcase: 'queued' })
    expect(db.calls).toHaveLength(2)
    expect(db.calls[0]?.sql).toContain('published, submission_source')
    expect(db.calls[0]?.params).toEqual(
      expect.arrayContaining(['discord', 'pending', SHOWCASE_CONSENT_VERSION]),
    )
    expect(JSON.parse(String(db.calls[0]?.params[5]))).toMatchObject({
      metadata: { name: 'Shared Flame', author: 'Ada Artist' },
    })
    expect(r2.put).toHaveBeenCalledOnce()
    expect(r2.put.mock.calls[0]?.[0]).toMatch(
      /^gallery\/community\/community-shared-flame-[a-f0-9]{8}\.png$/,
    )
  })

  it('stops reading a body over the cap that has no content-length', async () => {
    const discord = successfulDiscord()
    vi.stubGlobal('fetch', discord)
    const { request, seen, chunks } = streamedPost(
      'https://x.test/api/share-discord',
      { image: SHOWCASE_PNG, title: 'Shared Flame', author: 'Ada Artist' },
      2 * MAX_DISCORD_UPLOAD,
    )
    const res = await worker.fetch(
      request,
      makeEnv({ DISCORD_WEBHOOK_URL: 'https://discord.test/webhook' }),
      ctx,
    )
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'Image too large' })
    expect(seen.cancelled).toBe(true)
    expect(seen.pulled).toBeLessThan(chunks / 2 + 3)
    expect(discord).not.toHaveBeenCalled()
  })

  it('does not touch gallery storage without explicit consent', async () => {
    const db = makeD1([])
    const r2 = makeR2()
    vi.stubGlobal('fetch', successfulDiscord())
    const res = await worker.fetch(
      post('https://x.test/api/share-discord', discordBody()),
      makeEnv({
        CONTENT_DB: db,
        OG_IMAGES: r2,
        DISCORD_WEBHOOK_URL: 'https://discord.test/webhook',
      }),
      ctx,
    )

    expect(await res.json()).toEqual({
      ok: true,
      showcase: 'not-requested',
    })
    expect(db.calls).toHaveLength(0)
    expect(r2.put).not.toHaveBeenCalled()
  })

  it('keeps a successful Discord share when the showcase migration is pending', async () => {
    const db = makeD1([], {
      failOnce: 'D1_ERROR: no such column: submission_source',
    })
    vi.stubGlobal('fetch', successfulDiscord())
    const res = await worker.fetch(
      post(
        'https://x.test/api/share-discord',
        discordBody({
          consent: true,
          consentVersion: SHOWCASE_CONSENT_VERSION,
          flame: example1,
          shareUrl: 'https://x.test/?s=abc123',
        }),
      ),
      makeEnv({
        CONTENT_DB: db,
        DISCORD_WEBHOOK_URL: 'https://discord.test/webhook',
      }),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, showcase: 'unavailable' })
    expect(db.calls).toHaveLength(1)
  })

  it.each([
    {
      name: 'a cross-origin share URL',
      image: undefined,
      showcase: {
        consent: true,
        consentVersion: SHOWCASE_CONSENT_VERSION,
        flame: example1,
        shareUrl: 'https://attacker.test/?flame=abc',
      },
    },
    {
      name: 'an invalid flame descriptor',
      image: undefined,
      showcase: {
        consent: true,
        consentVersion: SHOWCASE_CONSENT_VERSION,
        flame: {},
        shareUrl: 'https://x.test/?flame=abc',
      },
    },
    {
      name: 'a stale consent version',
      image: undefined,
      showcase: {
        consent: true,
        consentVersion: 'home-showcase-v0',
        flame: example1,
        shareUrl: 'https://x.test/?flame=abc',
      },
    },
    {
      name: 'an image without a structural PNG header',
      image: PNG,
      showcase: {
        consent: true,
        consentVersion: SHOWCASE_CONSENT_VERSION,
        flame: example1,
        shareUrl: 'https://x.test/?flame=abc',
      },
    },
  ])(
    'keeps Discord successful but refuses $name',
    async ({ showcase, image }) => {
      const db = makeD1([])
      const r2 = makeR2()
      vi.stubGlobal('fetch', successfulDiscord())
      const res = await worker.fetch(
        post('https://x.test/api/share-discord', {
          ...discordBody(showcase),
          image: image ?? SHOWCASE_PNG,
        }),
        makeEnv({
          CONTENT_DB: db,
          OG_IMAGES: r2,
          DISCORD_WEBHOOK_URL: 'https://discord.test/webhook',
        }),
        ctx,
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, showcase: 'unavailable' })
      expect(db.calls).toHaveLength(0)
      expect(r2.put).not.toHaveBeenCalled()
    },
  )
})

describe('worker — S-3 security headers', () => {
  it('sets nosniff and an enforced CSP (with unsafe-eval for TypeGPU) on responses', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'abc' }),
      makeEnv(),
      ctx,
    )
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const csp = res.headers.get('Content-Security-Policy') ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("'unsafe-eval'")
  })

  /*
   * The mic is a FEATURE here — audio-reactive wiring and sonification both
   * take live input. `microphone=()` is an empty allowlist, which blocks our
   * own origin too: getUserMedia never prompts, it throws "microphone is not
   * allowed in this document", and the panel looks broken rather than denied.
   *
   * Worth a test because nothing else catches it: the app builds, deploys and
   * renders perfectly, and the only symptom is a permission prompt that never
   * appears on a page nobody tests headlessly.
   */
  it('allows the microphone for this origin, and nothing else it does not use', async () => {
    const res = await worker.fetch(
      post('https://x.test/api/shorten', { payload: 'abc' }),
      makeEnv(),
      ctx,
    )
    const pp = res.headers.get('Permissions-Policy') ?? ''
    expect(pp).toContain('microphone=(self)')
    // Still denied to embedders — `self` is not `*`.
    expect(pp).not.toContain('microphone=*')
    // Features the app genuinely never uses stay fully locked.
    for (const denied of ['camera', 'geolocation', 'payment', 'usb']) {
      expect(pp).toContain(`${denied}=()`)
    }
  })

  it('names only features the browsers still know', async () => {
    // Chrome removed the Topics API and its browsing-topics feature, and
    // logged "Unrecognized feature: 'browsing-topics'" on every page load.
    // Safari and Firefox never had it.
    const res = await worker.fetch(
      new Request('https://x.test/'),
      makeEnv(),
      ctx,
    )
    expect(res.headers.get('Permissions-Policy')).toBe(
      'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(self), payment=(), usb=()',
    )
  })
})

describe('worker — what the policy lets the app load', () => {
  const directive = async (name: string) =>
    (
      (
        await worker.fetch(new Request('https://x.test/'), makeEnv(), ctx)
      ).headers.get('Content-Security-Policy') ?? ''
    )
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith(`${name} `)) ?? ''

  it('lets the export card play its video from a blob: URL', async () => {
    // Without media-src, <video src="blob:..."> falls back to default-src
    // 'self' and is refused: the finished animation's card stayed empty.
    expect(await directive('media-src')).toBe("media-src 'self' blob:")
  })

  it("loads fonts from its own origin and MathJax's data: font only", async () => {
    // MathJax's SVG output adds an @font-face for MJX-ZERO (the zero-width
    // font of its line breaks) as a data: URL. Inter is served from the
    // app's own files (assets/fonts/inter), so no font host is allowed.
    expect(await directive('font-src')).toBe("font-src 'self' data:")
  })

  it('loads stylesheets from its own origin only', async () => {
    expect(await directive('style-src')).toBe(
      "style-src 'self' 'unsafe-inline'",
    )
  })
})

describe('worker — review host is kept out of search', () => {
  const get = (url: string) => new Request(url, { method: 'GET' })

  /*
   * The failure this guards against is silent and invisible in a browser:
   * dev.lumenapeiron.com serves production's build, and left alone it answers
   * /robots.txt from public/ — `Allow: /` plus a Sitemap: line handing a
   * crawler production's whole URL list from a duplicate origin.
   */
  it('answers the review host with a Disallow, not the production robots.txt', async () => {
    const res = await worker.fetch(
      get('https://dev.lumenapeiron.com/robots.txt'),
      makeEnv(),
      ctx,
    )
    const body = await res.text()
    expect(body).toContain('Disallow: /')
    expect(body).not.toContain('Allow: /')
    expect(body).not.toContain('Sitemap:')
  })

  it('leaves production robots.txt to the static assets', async () => {
    const assets = vi.fn(() => Promise.resolve(new Response('User-agent: *')))
    await worker.fetch(
      get('https://lumenapeiron.com/robots.txt'),
      makeEnv({ ASSETS: { fetch: assets } }),
      ctx,
    )
    expect(assets).toHaveBeenCalledOnce()
  })

  // robots.txt only prevents the crawl. Anything already fetched — a link
  // shared into a chat, a page a crawler saw before the disallow landed —
  // needs the header to drop back out of the index.
  it('marks every review-host response noindex, including the SPA', async () => {
    for (const path of ['/', '/robots.txt', '/benchmarks']) {
      const res = await worker.fetch(
        get(`https://dev.lumenapeiron.com${path}`),
        makeEnv(),
        ctx,
      )
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    }
  })

  it('never marks production noindex', async () => {
    const res = await worker.fetch(
      get('https://lumenapeiron.com/'),
      makeEnv(),
      ctx,
    )
    expect(res.headers.get('X-Robots-Tag')).toBeNull()
  })
})

describe('worker — every non-production origin is kept out of search', () => {
  const get = (url: string) => new Request(url, { method: 'GET' })

  /*
   * Written as a table so the next review origin cannot be missed. The PR
   * preview is the one that slipped: `wrangler deploy --env preview` has no
   * route, so it serves from *.workers.dev, and deploy.yml posts that URL on
   * every public pull request.
   */
  const REVIEW_ORIGINS = [
    'https://dev.lumenapeiron.com',
    'https://about.dev.lumenapeiron.com',
    'https://chaos-master-preview.komediruzecki.workers.dev',
    'https://chaos-master.komediruzecki.workers.dev',
  ]

  it.each(REVIEW_ORIGINS)(
    '%s never serves Allow: / or the production sitemap',
    async (origin) => {
      const res = await worker.fetch(
        get(`${origin}/robots.txt`),
        makeEnv(),
        ctx,
      )
      const body = await res.text()
      expect(body).toContain('Disallow: /')
      expect(body).not.toContain('Allow: /')
      expect(body).not.toContain('Sitemap:')
    },
  )

  it.each(REVIEW_ORIGINS)('%s marks the SPA noindex', async (origin) => {
    const res = await worker.fetch(get(`${origin}/`), makeEnv(), ctx)
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  })

  it('does not mistake a lookalike production host for a review host', async () => {
    for (const origin of [
      'https://lumenapeiron.com',
      'https://notdev.lumenapeiron.com.example',
    ]) {
      const res = await worker.fetch(get(`${origin}/`), makeEnv(), ctx)
      expect(res.headers.get('X-Robots-Tag')).toBeNull()
    }
  })
})

describe('worker OG meta injection — XSS escaping guard', () => {
  it('escapes a crafted OG title in the rendered <head>', async () => {
    const env = makeEnv()
    const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
    const flame = 'payload-123'
    kv.store.set(
      `og:${await ogKey(flame)}`,
      JSON.stringify({
        t: '</title><script>alert(1)</script>',
        d: 'd',
        img: 0,
      }),
    )
    const res = await worker.fetch(
      new Request(`https://x.test/?flame=${flame}`),
      env,
      ctx,
    )
    const html = await res.text()
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  // String.replace reads $$, $&, $` and $' in a replacement string as
  // patterns, so a flame named "Cash $$$" lost a sign and "A $& B" pulled the
  // replaced text into its own card.
  const pageWithDefaults =
    '<html><head><title>old</title>\n' +
    '    <!-- og:default:start -->\n' +
    '    <meta property="og:title" content="default" />\n' +
    '    <!-- og:default:end -->\n' +
    '  </head><body></body></html>'
  const pageWithoutDefaults =
    '<html><head><title>old</title></head><body></body></html>'

  it.each([
    ['with the default tags', pageWithDefaults],
    ['without them', pageWithoutDefaults],
  ])(
    'keeps dollar signs in a card title and description, %s',
    async (_, page) => {
      const env = makeEnv({
        ASSETS: {
          fetch: () =>
            Promise.resolve(
              new Response(page, { headers: { 'Content-Type': 'text/html' } }),
            ),
        },
      })
      const kv = env.KV_SHORTENER as ReturnType<typeof makeKv>
      const flame = 'payload-dollars'
      kv.store.set(
        `og:${await ogKey(flame)}`,
        JSON.stringify({ t: "Cash $$$ $' $`", d: 'A $& B', img: 0 }),
      )
      const res = await worker.fetch(
        new Request(`https://x.test/?flame=${flame}`),
        env,
        ctx,
      )
      const html = await res.text()
      expect(html).toContain('<title>Cash $$$ $&#39; $`</title>')
      expect(html).toContain(
        '<meta property="og:title" content="Cash $$$ $&#39; $`" />',
      )
      expect(html).toContain(
        '<meta property="og:description" content="A $&amp; B" />',
      )
      expect(html).not.toContain('content="default"')
      expect(html.match(/<title>/g)).toHaveLength(1)
      expect(html.match(/og:title/g)).toHaveLength(1)
    },
  )
})

// ── Home gallery content (D1) ───────────────────────────────────────────────
// A minimal stand-in for the D1 binding: records the SQL and bound params so a
// test can assert the query shape without a real database.
function makeD1(
  rows: Record<string, unknown>[],
  options: { failOnce?: string } = {},
) {
  const calls: { sql: string; params: unknown[] }[] = []
  let failure = options.failOnce
  return {
    calls,
    prepare(sql: string) {
      const call = { sql, params: [] as unknown[] }
      calls.push(call)
      const stmt = {
        bind(...params: unknown[]) {
          call.params = params
          return stmt
        },
        all: () => {
          if (failure !== undefined) {
            const message = failure
            failure = undefined
            return Promise.reject(new Error(message))
          }
          return Promise.resolve({ results: rows })
        },
        first: () => {
          if (failure !== undefined) {
            const message = failure
            failure = undefined
            return Promise.reject(new Error(message))
          }
          return Promise.resolve(rows[0] ?? null)
        },
        run: () => {
          if (failure !== undefined) {
            const message = failure
            failure = undefined
            return Promise.reject(new Error(message))
          }
          return Promise.resolve({ success: true })
        },
      }
      return stmt
    },
  }
}

const galleryRow = {
  slug: 'first-light',
  title: 'First Light',
  caption: null,
  author: 'unknown',
  submission_source: 'curated',
  moderation_status: 'curated',
  consent_version: null,
  reviewed_at: null,
  collection: 'original',
  provenance_kind: 'project-original',
  source_url: null,
  license: 'AGPL-3.0-only',
  license_url: null,
  attribution: 'Created by Lumen Apeiron',
  changes: null,
  original_id: null,
  section: 'hero',
  capability: null,
  flame: JSON.stringify({ transforms: { t1: {} } }),
  animation: null,
  dimensions: 2,
  transform_count: 4,
  poster_key: null,
  poster_width: null,
  poster_height: null,
  poster_frame: null,
}

describe('worker /api/gallery', () => {
  it('returns 503 when no content database is bound', async () => {
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(503)
  })

  it('lists published items and omits the flame descriptors', async () => {
    const db = makeD1([galleryRow])
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as { items: Record<string, unknown>[] }
    expect(body.items).toHaveLength(1)
    // The list endpoint must stay small — descriptors are fetched per item.
    expect(db.calls[0]?.sql).not.toContain('flame,')
    expect(db.calls[0]?.sql).toContain('published = 1')
    expect(db.calls[0]?.sql).toContain('provenance_kind')
    expect(db.calls[0]?.sql).toContain('moderation_status')
    expect(db.calls[0]?.sql).toContain("moderation_status = 'approved'")
    expect(res.headers.get('Cache-Control')).toContain('max-age=')
  })

  it('keeps serving while the provenance migration is pending', async () => {
    const db = makeD1([galleryRow], {
      failOnce: 'D1_ERROR: no such column: collection',
    })
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(db.calls).toHaveLength(2)
    expect(db.calls[1]?.sql).toContain("'unknown' AS provenance_kind")
  })

  it('keeps serving curated rows while the community migration is pending', async () => {
    const db = makeD1([galleryRow], {
      failOnce: 'D1_ERROR: no such column: submission_source',
    })
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(db.calls).toHaveLength(2)
    expect(db.calls[1]?.sql).toContain("'curated' AS submission_source")
    expect(db.calls[1]?.sql).not.toContain("moderation_status = 'approved'")
  })

  it('filters by section and rejects an unknown one', async () => {
    const db = makeD1([galleryRow])
    const ok = await worker.fetch(
      new Request('https://x.test/api/gallery?section=motion'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(ok.status).toBe(200)
    expect(db.calls[0]?.params).toEqual(['motion'])

    const bad = await worker.fetch(
      new Request('https://x.test/api/gallery?section=; DROP TABLE'),
      makeEnv({ CONTENT_DB: makeD1([]) }),
      ctx,
    )
    expect(bad.status).toBe(400)
  })

  it('parses the stored JSON when returning a single item', async () => {
    const db = makeD1([
      { ...galleryRow, animation: JSON.stringify({ tracks: [] }) },
    ])
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/first-light'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      flame: { transforms: Record<string, unknown> }
      animation: { tracks: unknown[] }
    }
    // Clients must receive objects, not strings needing a second decode.
    expect(body.flame.transforms).toHaveProperty('t1')
    expect(body.animation.tracks).toEqual([])
    expect(db.calls[0]?.params).toEqual(['first-light'])
    expect(db.calls[0]?.sql).toContain('attribution')
    expect(db.calls[0]?.sql).toContain("moderation_status = 'approved'")
  })

  it('uses the provenance compatibility projection for a single item too', async () => {
    const legacyRow = {
      ...galleryRow,
      collection: 'foundation',
      provenance_kind: 'unknown',
      source_url: null,
      license: null,
      license_url: null,
      attribution: null,
      changes: null,
      original_id: null,
    }
    const db = makeD1([legacyRow], {
      failOnce: 'D1_ERROR: no such column: provenance_kind',
    })
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/first-light'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(db.calls).toHaveLength(2)
    expect(db.calls[1]?.params).toEqual(['first-light'])
    for (const alias of [
      'AS collection',
      'AS provenance_kind',
      'AS source_url',
      'NULL AS license,',
      'AS license_url',
      'AS attribution',
      'AS changes',
      'AS original_id',
    ]) {
      expect(db.calls[1]?.sql).toContain(alias)
    }
    const body = (await res.json()) as Record<string, unknown>
    expect(body).toMatchObject({
      collection: 'foundation',
      provenance_kind: 'unknown',
      source_url: null,
      license: null,
    })
  })

  // Home renders an animated row live at the frame its poster was captured at,
  // so both endpoints have to carry that frame. Dropped from either SELECT, the
  // client sees "frame unknown" and silently falls back to the poster.
  it('carries poster_frame through both gallery endpoints', async () => {
    const row = {
      ...galleryRow,
      animation: JSON.stringify({ tracks: [] }),
      poster_key: 'first-light-abcd1234.webp',
      poster_frame: 31,
    }
    const list = await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv({ CONTENT_DB: makeD1([row]) }),
      ctx,
    )
    const listBody = (await list.json()) as {
      items: { poster_frame: number | null }[]
    }
    expect(listBody.items[0]?.poster_frame).toBe(31)

    const item = await worker.fetch(
      new Request('https://x.test/api/gallery/first-light'),
      makeEnv({ CONTENT_DB: makeD1([row]) }),
      ctx,
    )
    const itemBody = (await item.json()) as { poster_frame: number | null }
    expect(itemBody.poster_frame).toBe(31)
  })

  // A row may carry a curated ORDERED list of extra descriptors, which is what
  // makes `cap-randomizer` play a path rather than rest on one still.
  it('parses a curated sequence for the single item, and keeps it out of the list', async () => {
    const row = {
      ...galleryRow,
      sequence: JSON.stringify([{ transforms: { a: {} } }, { transforms: {} }]),
    }
    const itemDb = makeD1([row])
    const item = await worker.fetch(
      new Request('https://x.test/api/gallery/first-light'),
      makeEnv({ CONTENT_DB: itemDb }),
      ctx,
    )
    const body = (await item.json()) as { sequence: unknown[] | null }
    expect(Array.isArray(body.sequence)).toBe(true)
    expect(body.sequence).toHaveLength(2)
    expect(itemDb.calls[0]?.sql).toContain('sequence')

    // The list stays small for the same reason it omits `flame`: these are the
    // largest values in the table and nothing in a list view reads them.
    const listDb = makeD1([row])
    await worker.fetch(
      new Request('https://x.test/api/gallery'),
      makeEnv({ CONTENT_DB: listDb }),
      ctx,
    )
    expect(listDb.calls[0]?.sql).not.toContain('sequence')
  })

  it('reports no sequence for the rows that have none', async () => {
    for (const stored of [null, undefined, '']) {
      const res = await worker.fetch(
        new Request('https://x.test/api/gallery/first-light'),
        makeEnv({ CONTENT_DB: makeD1([{ ...galleryRow, sequence: stored }]) }),
        ctx,
      )
      const body = (await res.json()) as { sequence: unknown }
      expect(body.sequence).toBeNull()
    }
  })

  it('serves the row anyway when its sequence is unreadable', async () => {
    // A stale deploy or a bad hand edit costs the row its walk, not its place
    // on Home — unlike `flame`, which the row cannot be shown without.
    for (const stored of ['{not json', JSON.stringify({ nope: true })]) {
      const res = await worker.fetch(
        new Request('https://x.test/api/gallery/first-light'),
        makeEnv({ CONTENT_DB: makeD1([{ ...galleryRow, sequence: stored }]) }),
        ctx,
      )
      expect(res.status).toBe(200)
      const body = (await res.json()) as {
        sequence: unknown
        flame: Record<string, unknown>
      }
      expect(body.sequence).toBeNull()
      expect(body.flame).toHaveProperty('transforms')
    }
  })

  it('rejects a malformed slug before it reaches the query', async () => {
    const db = makeD1([galleryRow])
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/Bad_Slug!'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(400)
    expect(db.calls).toHaveLength(0)
  })

  it('404s an unpublished or unknown slug', async () => {
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/nope'),
      makeEnv({ CONTENT_DB: makeD1([]) }),
      ctx,
    )
    expect(res.status).toBe(404)
  })
})

// ── Home settings (D1) ──────────────────────────────────────────────────────
describe('worker /api/gallery/config', () => {
  it('returns 503 when no content database is bound', async () => {
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv(),
      ctx,
    )
    expect(res.status).toBe(503)
  })

  it('returns the rows as one object, cached like the gallery reads', async () => {
    const db = makeD1([
      { key: 'portal_tour_id', value: 'example2-creation' },
      { key: 'future_key', value: 'ignored by this build' },
    ])
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      config: {
        portal_tour_id: 'example2-creation',
        future_key: 'ignored by this build',
      },
    })
    expect(db.calls[0]?.sql).toContain('home_config')
    expect(res.headers.get('Cache-Control')).toContain('max-age=')
  })

  it('returns an empty map when nothing is configured', async () => {
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: makeD1([]) }),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ config: {} })
  })

  // 'config' is a valid slug shape, so route order is the whole guard here: put
  // the per-slug route first and this becomes a 404 from gallery_items.
  it('is matched before the per-slug route', async () => {
    const db = makeD1([{ key: 'portal_tour_id', value: 'app' }])
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(db.calls[0]?.sql).not.toContain('gallery_items')
  })

  // A database whose migrations have not been applied has no settings — which
  // is what an empty config means. Reporting it as a server fault made every
  // Home visit on a fresh deploy log a 500 and told the client its perfectly
  // healthy backend was broken.
  it('serves an empty config when home_config does not exist', async () => {
    const db = {
      prepare() {
        throw new Error('no such table: home_config')
      },
    }
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ config: {} })
    // Cached like the real thing: an unconfigured deploy must not be asked
    // again on every request either.
    expect(res.headers.get('Cache-Control')).toContain('max-age=')
  })

  // D1 raises the missing table from the statement, not from prepare(), and
  // decorates it — the qualified name and the SQLITE_ERROR suffix are what a
  // real deploy actually threw.
  it('serves an empty config for D1’s own missing-table wording', async () => {
    const db = {
      prepare() {
        return {
          all: () =>
            Promise.reject(
              new Error(
                'D1_ERROR: no such table: main.home_config: SQLITE_ERROR',
              ),
            ),
        }
      },
    }
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ config: {} })
  })

  // The whole point of naming the table: a genuine failure must still be one.
  it('500s on a real SQL or D1 error', async () => {
    const db = {
      prepare() {
        throw new Error('D1_ERROR: no such column: value: SQLITE_ERROR')
      },
    }
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Server error' })
  })

  it('500s rather than leaking the error text of a failure', async () => {
    const db = {
      prepare() {
        throw new Error('connection to 10.0.0.7 refused (secret-host)')
      },
    }
    const res = await worker.fetch(
      new Request('https://x.test/api/gallery/config'),
      makeEnv({ CONTENT_DB: db }),
      ctx,
    )
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Server error' })
  })
})

describe('worker frontend routing', () => {
  it('redirects the trailing-slash benchmark route to its canonical URL', async () => {
    const res = await worker.fetch(
      new Request('https://x.test/benchmarks/?suite=renderer'),
      makeEnv(),
      ctx,
    )

    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe(
      'https://x.test/benchmarks?suite=renderer',
    )
  })

  it('redirects the trailing-slash explorer route, keeping the view', async () => {
    // The view lives in the fragment, which never reaches the worker; the
    // browser carries it across a redirect by itself.
    const res = await worker.fetch(
      new Request('https://x.test/explore/?from=menu'),
      makeEnv(),
      ctx,
    )

    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe('https://x.test/explore?from=menu')
  })

  it.each(['GET', 'HEAD'])(
    'redirects %s on the flame atlas trailing slash while preserving the query',
    async (method) => {
      const res = await worker.fetch(
        new Request('https://x.test/flame-atlas/?world=verdant', {
          method,
        }),
        makeEnv(),
        ctx,
      )

      expect(res.status).toBe(308)
      expect(res.headers.get('location')).toBe(
        'https://x.test/flame-atlas?world=verdant',
      )
    },
  )

  it.each(['/api', '/api/not-a-real-route'])(
    'keeps unknown API route %s as a JSON 404 response',
    async (pathname) => {
      const res = await worker.fetch(
        new Request(`https://x.test${pathname}`),
        makeEnv(),
        ctx,
      )

      expect(res.status).toBe(404)
      expect(res.headers.get('content-type')).toContain('application/json')
      expect(await res.json()).toEqual({ error: 'Not found' })
    },
  )

  it.each(['/benchmarks', '/flame-atlas', '/flame-atlas/index.html'])(
    'delegates %s to the asset binding',
    async (pathname) => {
      const assetFetch = vi.fn(() =>
        Promise.resolve(
          new Response('<html><body>page app</body></html>', {
            headers: { 'Content-Type': 'text/html' },
          }),
        ),
      )
      const request = new Request(`https://x.test${pathname}`)

      const res = await worker.fetch(
        request,
        makeEnv({ ASSETS: { fetch: assetFetch } }),
        ctx,
      )

      expect(res.status).toBe(200)
      expect(assetFetch).toHaveBeenCalledOnce()
      expect(assetFetch).toHaveBeenCalledWith(request)
    },
  )
})

describe('worker — CSP script nonce', () => {
  const cspOf = async () =>
    (
      await worker.fetch(
        post('https://x.test/api/shorten', { payload: 'abc' }),
        makeEnv(),
        ctx,
      )
    ).headers.get('Content-Security-Policy') ?? ''
  const scriptSrc = (csp: string) =>
    csp
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith('script-src ')) ?? ''

  it('carries a fresh script-src nonce on every response', async () => {
    // Cloudflare's bot detection ("JavaScript Detections") injects an inline
    // <script> into the HTML it serves for this zone and copies the nonce it
    // finds in the CSP response header onto that tag. Without one the browser
    // refuses the script on every page load; a hash cannot work because the
    // injected script embeds the request's ray id.
    const a = scriptSrc(await cspOf())
    const b = scriptSrc(await cspOf())
    const nonce = /'nonce-([A-Za-z0-9+/]{22}==)'/
    expect(a).toMatch(nonce)
    expect(b).toMatch(nonce)
    expect(a.match(nonce)?.[1]).not.toBe(b.match(nonce)?.[1])
    // The nonce is the only inline allowance: scripts still get no
    // 'unsafe-inline', and the app's own <script src> tags stay on 'self'.
    expect(a).not.toContain("'unsafe-inline'")
    expect(a).toContain("'self'")
  })
})

describe('worker /og — share cards and nothing else in the store', () => {
  const picture = new Uint8Array([1, 2, 3])
  const ask = (env: Env, path: string) =>
    worker.fetch(new Request(`https://x.test/og/${path}`), env, ctx)

  it('serves a card by its key, with .png or without', async () => {
    const env = makeEnv()
    await env.OG_IMAGES.put(KEY, picture)
    for (const path of [KEY, `${KEY}.png`]) {
      const res = await ask(env, path)
      expect(res.status, path).toBe(200)
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(picture)
    }
  })

  it('does not serve a gallery picture, which may still wait for approval', async () => {
    // Cards and the showcase's pictures share one store. A shared flame's
    // picture is there from the moment it is sent in, under gallery/.
    const env = makeEnv()
    const poster = 'gallery/community/fern-1a2b3c4d.png'
    await env.OG_IMAGES.put(poster, picture)
    for (const path of [poster, `${poster}.png`]) {
      expect((await ask(env, path)).status, path).toBe(404)
    }
  })
})
