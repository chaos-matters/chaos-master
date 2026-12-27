import { SHORT_LINK_STORE_TTL_SECONDS } from '@/lib/shortLink'
import { BODY_TOO_LARGE, readJsonBody } from '../readJsonBody'
import { DEFAULT_DESCRIPTION, DEFAULT_OG_PATH, DEFAULT_TITLE, MAX_OG_UPLOAD, SITE_NAME, } from '../types'
import { base64ToBytes, errMsg, escapeHtml, isShortId, json } from '../utils'
import { readShortLink } from './shorten'
import type { Env, OgMeta } from '../types'

/**
 * Content-addressed key for a share payload: a hash of the encoded payload.
 * The OG image + meta are keyed by this (not by the short id), so `?flame=…`
 * and `?s=<id>` resolve to the same image — even when the shortener wasn't used
 * or failed. The client computes the identical key when uploading.
 */
export async function ogKey(encoded: string): Promise<string> {
  const data = new TextEncoder().encode(encoded)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
}

/** What `ogKey` makes: a card is stored and served under nothing else. */
const CARD_KEY = /^[0-9a-f]{32}$/

/** The stored card text for a content key, or none (absent or unreadable). */
async function readOgMeta(env: Env, key: string): Promise<OgMeta | undefined> {
  try {
    const raw = (await env.KV_SHORTENER.get(`og:${key}`)) as string | null
    return raw ? (JSON.parse(raw) as OgMeta) : undefined
  } catch (err) {
    console.error('Error reading OG meta:', errMsg(err))
    return undefined
  }
}

/** Look up the stored OG title/description/image for a content key. */
export async function resolveOgCard(
  env: Env,
  origin: string,
  key: string,
): Promise<{ title: string; description: string; imageUrl?: string }> {
  const meta = await readOgMeta(env, key)
  return {
    title: meta?.t || DEFAULT_TITLE,
    description: meta?.d || DEFAULT_DESCRIPTION,
    imageUrl: `${origin}${meta?.img ? `/og/${key}` : DEFAULT_OG_PATH}`,
  }
}

export function buildMetaTags(opts: {
  title: string
  description: string
  pageUrl: string
  imageUrl?: string
}): string {
  const t = escapeHtml(opts.title)
  const d = escapeHtml(opts.description)
  const u = escapeHtml(opts.pageUrl)
  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${u}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
  ]
  if (opts.imageUrl) {
    const i = escapeHtml(opts.imageUrl)
    tags.push(
      `<meta property="og:image" content="${i}" />`,
      `<meta name="twitter:image" content="${i}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    )
  } else {
    tags.push(`<meta name="twitter:card" content="summary" />`)
  }
  return tags.join('\n    ')
}

/**
 * Fetch the built index.html from static assets and inject OG/Twitter meta tags
 * (plus a richer <title>) so social crawlers render a preview card.
 */
export async function injectMeta(
  env: Env,
  origin: string,
  title: string,
  metaHtml: string,
): Promise<Response> {
  const assetRes = await env.ASSETS.fetch(`${origin}/`)
  let html = await assetRes.text()

  // Every replacement goes in as a function: a replacement string reads $$,
  // $& and $` as patterns, and a card's text is whatever its flame is named.
  const titleTag = `<title>${escapeHtml(title)}</title>`
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => titleTag)
  const swapped = html.replace(
    /<!-- og:default:start -->[\s\S]*?<!-- og:default:end -->/,
    () => metaHtml,
  )
  html =
    swapped !== html
      ? swapped
      : html.replace('</head>', () => `    ${metaHtml}\n  </head>`)

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  })
}

/**
 * Attach an OG preview image + meta, keyed by content hash (POST /api/og/:key).
 */
export async function handleOgPost(
  request: Request,
  env: Env,
  pathname: string,
): Promise<Response> {
  const key = pathname.split('/').pop()
  if (!key || !CARD_KEY.test(key)) {
    return json({ error: 'Invalid key' }, 400)
  }
  try {
    // The cap counts the body's bytes, so it also holds the image's base64.
    const parsed = await readJsonBody(request, MAX_OG_UPLOAD)
    if (parsed === BODY_TOO_LARGE) {
      return json({ error: 'Image too large' }, 413)
    }
    const body = parsed as {
      image?: string
      title?: string
      description?: string
    }
    if (!body.image || typeof body.image !== 'string') {
      return json({ error: 'Missing image' }, 400)
    }
    if (!body.image.startsWith('iVBORw0KGgo')) {
      return json({ error: 'Not a PNG image' }, 415)
    }
    const ogBytes = base64ToBytes(body.image)
    const existing = await env.OG_IMAGES.head(key)
    if (!existing) {
      await env.OG_IMAGES.put(key, ogBytes, {
        httpMetadata: { contentType: 'image/png' },
      })
    }
    // The image is kept for good and its text for SHORT_LINK_STORE_TTL_SECONDS
    // (two years plus the 90-day grace window, so a restored link keeps its
    // card), written on every upload, deduped or not. Returning before this
    // left a card whose text had expired without any: every later share of the
    // flame was deduped, and its link preview showed the defaults for good.
    // A card that still has text keeps it and only lives longer: a later
    // upload may not retitle a card any more than replace its image. Where
    // the text is gone the upload's own takes its place: the app's key is the
    // hash of the share payload and its text comes from the flame in it.
    // Nothing here checks that, as nothing does on a first upload.
    const stored = existing ? await readOgMeta(env, key) : undefined
    const meta: OgMeta = stored ?? {
      t: body.title?.slice(0, 200),
      d: body.description?.slice(0, 300),
      img: 1,
    }
    await env.KV_SHORTENER.put(`og:${key}`, JSON.stringify(meta), {
      expirationTtl: SHORT_LINK_STORE_TTL_SECONDS,
    })
    return json(existing ? { ok: true, deduped: true } : { ok: true })
  } catch (err) {
    console.error('Error handling /api/og POST:', errMsg(err))
    return json({ error: 'Bad request' }, 400)
  }
}

/**
 * Serve an OG preview image (GET /og/:id).
 */
export async function handleOgGet(
  pathname: string,
  env: Env,
): Promise<Response> {
  const id = pathname.slice('/og/'.length).replace(/\.png$/, '')
  // The store also holds the showcase's pictures, pending ones included.
  if (!CARD_KEY.test(id)) return new Response('Not found', { status: 404 })
  try {
    const obj = await env.OG_IMAGES.get(id)
    if (!obj) return new Response('Not found', { status: 404 })
    return new Response(obj.body, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch (err) {
    console.error('Error serving OG image:', errMsg(err))
    return new Response('Server error', { status: 500 })
  }
}

/**
 * Inject meta tags for shared links so crawlers see a rich preview (/ or /index.html).
 */
export async function handleMetaInject(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response | null> {
  const shortId = url.searchParams.get('s')
  const flame = url.searchParams.get('flame')

  if (shortId) {
    let card = {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      imageUrl: `${url.origin}${DEFAULT_OG_PATH}`,
    } as { title: string; description: string; imageUrl?: string }
    try {
      // A link with anything but a short id, or one whose `until` has passed,
      // gets the default card, as an unknown one does.
      const lookup = isShortId(shortId)
        ? await readShortLink(env, shortId)
        : { status: 'missing' as const }
      if (lookup.status === 'found') {
        card = await resolveOgCard(env, url.origin, await ogKey(lookup.payload))
      }
    } catch (err) {
      console.error('Error resolving short link OG:', errMsg(err))
    }
    const metaHtml = buildMetaTags({
      ...card,
      pageUrl: `${url.origin}/?s=${shortId}`,
    })
    return injectMeta(env, url.origin, card.title, metaHtml)
  }

  if (flame) {
    const card = await resolveOgCard(env, url.origin, await ogKey(flame))
    const metaHtml = buildMetaTags({
      ...card,
      pageUrl: url.toString(),
    })
    return injectMeta(env, url.origin, card.title, metaHtml)
  }

  return null
}
