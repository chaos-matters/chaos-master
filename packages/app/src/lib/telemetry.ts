// Google Analytics 4 for the app (packages/app), asked for first where it has
// to be. lib/analytics/analytics.ts decides who is asked, runs the tag and
// keeps the answer; this module gives it the app's page view, opens the
// question (components/AnalyticsBar) and offers the events.
//
// A build without a measurement id has no analytics at all: no question, no
// setting. The phone apps are such builds, and every call here returns at its
// first line in them (`__NATIVE_BUILD__`), so the question's chunk is never
// part of their bundle. A build with no id and VITE_ANALYTICS_PREVIEW=true
// asks and keeps the answer the same way and never touches Google Analytics,
// so the question can be looked at on a preview and on localhost.
import { createSignal } from 'solid-js'
import { browserPage, createAnalytics } from './analytics/analytics'
import type { Analytics, AnalyticsAnswer, AnalyticsStatus, Gtag, } from './analytics/analytics'

declare const __NATIVE_BUILD__: boolean

const gaId = (import.meta.env.VITE_GA_ID as string | undefined) ?? ''
const preview = import.meta.env.VITE_ANALYTICS_PREVIEW === 'true'

const [status, setStatus] = createSignal<AnalyticsStatus>('off')

/** Where analytics stands on this page; 'off' where the build or the host
 *  has none, so nothing about it is offered. */
export const analyticsStatus = status

let analytics: Analytics | undefined

/**
 * Local development is not a data source — it would mix developer sessions
 * into the same property as real traffic. Deployed environments (including
 * dev.lumenapeiron.com, which is built with `--mode development`) still
 * report, so the funnel can be validated before it goes to production;
 * separate them in GA by hostname.
 */
function isLocalhost(): boolean {
  const { hostname } = window.location
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  )
}

/** The app's first commands, sent once when the tag starts. */
function configure(gtag: Gtag, measurementId: string): void {
  // Report the page WITHOUT its query string. Share links carry user content
  // and capability tokens in the URL — `?flame=` (the encoded flame +
  // timeline), `?cv=` (user-authored WGSL) and `?s=` (the short id that
  // resolves to a stored payload). GA4's default page_location is the full
  // href, which would hand all of that to Google and let anyone with
  // property access reopen every shared flame.
  const cleanLocation = `${window.location.origin}${window.location.pathname}`

  gtag('js', new Date())
  gtag('config', measurementId, {
    // Send page_view explicitly (below) rather than letting GA4 generate it,
    // so page_location is deterministically the scrubbed value.
    send_page_view: false,
    page_location: cleanLocation,
  })
  gtag('event', 'page_view', {
    page_location: cleanLocation,
    page_title: document.title,
  })

  // Site search, from GA4's enhanced measurement, reads the real address and
  // not the page_location above, and `s` is one of its default query
  // parameters: a `?s=<shareId>` visit would report the share id as a search
  // term. Leaving out the page_view above does not stop it. The property's web
  // stream has Site search switched off (Admin > Data streams > Enhanced
  // measurement), checked on 26 December 2026. Keep it off, or take `s` out
  // of its parameters, while share links use `?s=`.
}

/** Opens the question: its own chunk, loaded only when it is asked. */
function showQuestion(): void {
  if (__NATIVE_BUILD__) return
  import('@/components/AnalyticsBar/mountAnalyticsBar')
    .then((bar) => {
      bar.mountAnalyticsBar(analyticsStatus, answerAnalytics)
    })
    .catch(() => {
      // The chunk did not load (offline, a deploy in between). The visitor
      // stays asked, so Google Analytics stays off, and Settings answers.
    })
}

export function initTelemetry(): void {
  if (__NATIVE_BUILD__) return
  if (typeof window === 'undefined' || analytics !== undefined) return
  const askOnly = gaId === '' && preview
  if (gaId === '' && !askOnly) return
  // A preview is meant to be looked at locally; a build with an id is not.
  if (!askOnly && isLocalhost()) return

  analytics = createAnalytics(
    { measurementId: askOnly ? '' : gaId, configure },
    browserPage(),
  )
  analytics.subscribe((next) => {
    setStatus(next)
    if (next === 'asking') showQuestion()
  })
  analytics.start()
}

/** The visitor's answer, from the question or from Settings. */
export function answerAnalytics(answer: AnalyticsAnswer): void {
  if (__NATIVE_BUILD__) return
  analytics?.answer(answer)
}

export function trackEvent(
  eventName: string,
  params?: Record<string, unknown>,
): void {
  if (__NATIVE_BUILD__) return
  analytics?.track(eventName, params)
}

export function trackAppInit(webgpuSupported: boolean): void {
  trackEvent('app_init', {
    webgpu_supported: webgpuSupported,
  })
}

export function trackFlameShortened(): void {
  trackEvent('flame_shortened')
}

export function trackOgPreviewGenerated(): void {
  trackEvent('og_preview_generated')
}

export function trackDiscordShare(): void {
  trackEvent('flame_shared_discord')
}
