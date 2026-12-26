// Ask before analytics starts: the one runtime both sites run, the app
// through lib/telemetry.ts and the landing page through its own
// src/lib/analytics.ts. No framework, so the landing's bundle takes only this.
//
// Who is asked is packages/core/src/analytics/decision.ts. Here is what a page
// does about it:
//
// - Until a yes, a visitor who is asked gets no Google Analytics: no script,
//   no data layer, no request, no cookie. Its cookies from an earlier visit
//   are removed when the question is shown and after a no.
// - A visitor outside the regions is counted as before, without a word.
//   While the country is being looked up, events are held, then sent if
//   counting starts and dropped if the visitor is asked.
// - Events asked for before a yes are dropped, never sent later.
// - A no after counting stops every hit at once (Google's documented
//   `ga-disable-<id>` switch) and removes the cookies; a yes after a no starts
//   at once, and the tag is never loaded twice.
// - An answer given in another tab, or before the back/forward cache kept
//   this page, reaches the page when it is shown again.
// - A preview build (no id, a flag) asks and keeps the answer the same way and
//   never touches Google Analytics: no script, no data layer, no gtag.
import { answerCookie, expiredCookies, googleCookieNames, readAnswer, } from '@chaos-master/core/analytics/answerCookie'
import { countryFromTrace, decide } from '@chaos-master/core/analytics/decision'
import type { AnalyticsAnswer } from '@chaos-master/core/analytics/decision'

export type { AnalyticsAnswer }

/**
 * - off: start() has not run.
 * - deciding: the clock is outside the regions and the country is being
 *   looked up.
 * - asking: the question is on screen, and Google Analytics is not.
 * - counting: the tag is loaded and hits go out (in a preview, only the state).
 * - declined: a no; Google Analytics does not load and no hit leaves.
 */
export type AnalyticsStatus =
  'off' | 'deciding' | 'asking' | 'counting' | 'declined'

export type Gtag = (...args: unknown[]) => void

/** The window's part in it: Google's data layer, its gtag, and its switch. */
export interface AnalyticsGlobal {
  dataLayer?: unknown[]
  gtag?: Gtag
  [disable: `ga-disable-${string}`]: boolean | undefined
}

/** What the runtime needs of the page. browserPage() is the real one. */
export interface AnalyticsPage {
  hostname: string
  global: AnalyticsGlobal
  timeZone: () => string
  /** The visitor's country from our own address's Cloudflare trace, or
   *  null when it gives none. May reject. */
  lookUpCountry: () => Promise<string | null>
  readCookies: () => string
  /** Writes one document.cookie string. May throw where cookies are blocked. */
  writeCookie: (cookie: string) => void
  addScript: (src: string) => void
  /** Hands the page the function to call when another tab may have
   *  answered: on pageshow, when the page is shown again, and when its
   *  window gets the focus back from one beside it. */
  watchAnswer: (recheck: () => void) => void
}

export interface AnalyticsSetup {
  /** The Google Analytics measurement id; '' in a preview build, which
   *  asks and answers all the same and never touches Google Analytics. */
  measurementId: string
  /** The site's own first commands, sent once when the tag starts. */
  configure: (gtag: Gtag, measurementId: string) => void
}

export interface Analytics {
  start: () => void
  status: () => AnalyticsStatus
  answer: (answer: AnalyticsAnswer) => void
  track: (event: string, params?: Record<string, unknown>) => void
  /** Called with each new status; returns the unsubscribe. */
  subscribe: (listener: (status: AnalyticsStatus) => void) => () => void
}

/** The question, in the same words on both sites; each draws it in its own
 *  look, with a link to the privacy notice after it and No and Yes. */
export const ANALYTICS_QUESTION =
  'Can we count your visits with Google Analytics? It sets cookies.'

/** The privacy notice both sites link the question to. */
export const PRIVACY_NOTICE_URL = 'https://about.lumenapeiron.com/privacy/'

/** How many events a page holds while the country is looked up. */
export const HELD_EVENTS_MAX = 32

/** How long the country look-up may take before the visitor is asked. */
const LOOK_UP_TIMEOUT_MS = 3000

const TAG_URL = 'https://www.googletagmanager.com/gtag/js?id='

type HeldEvent = [event: string, params?: Record<string, unknown>]

export function createAnalytics(
  setup: AnalyticsSetup,
  page: AnalyticsPage,
): Analytics {
  const id = setup.measurementId
  const touchesGoogle = id !== ''
  const listeners = new Set<(status: AnalyticsStatus) => void>()
  let status: AnalyticsStatus = 'off'
  let held: HeldEvent[] = []
  let tagLoaded = false

  function setStatus(next: AnalyticsStatus): void {
    if (next === status) return
    status = next
    for (const listener of [...listeners]) listener(next)
  }

  function write(cookie: string): void {
    try {
      page.writeCookie(cookie)
    } catch {
      // Cookies blocked: the answer holds for this page, and the visitor is
      // asked again next time.
    }
  }

  function removeGoogleCookies(): void {
    let jar = ''
    try {
      jar = page.readCookies()
    } catch {
      return
    }
    for (const name of googleCookieNames(jar)) {
      for (const cookie of expiredCookies(name, page.hostname)) write(cookie)
    }
  }

  function gtag(): Gtag {
    const g = page.global
    g.dataLayer ??= []
    if (!g.gtag) {
      // Google's own snippet: it reads the Arguments object, not an array.
      g.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        page.global.dataLayer?.push(arguments)
      }
    }
    return g.gtag
  }

  function startCounting(flush: HeldEvent[]): void {
    setStatus('counting')
    if (!touchesGoogle) return
    page.global[`ga-disable-${id}`] = false
    if (tagLoaded) return
    tagLoaded = true
    const send = gtag()
    setup.configure(send, id)
    for (const [event, params] of flush) send('event', event, params)
    page.addScript(`${TAG_URL}${encodeURIComponent(id)}`)
  }

  function stopCounting(next: 'asking' | 'declined'): void {
    if (touchesGoogle && tagLoaded) page.global[`ga-disable-${id}`] = true
    removeGoogleCookies()
    setStatus(next)
  }

  function lookUp(timeZone: string): void {
    setStatus('deciding')
    const settle = (country: string | null) => {
      if (status !== 'deciding') return
      const pending = held
      held = []
      if (decide({ answer: null, timeZone, country }) === 'count') {
        startCounting(pending)
      } else {
        stopCounting('asking')
      }
    }
    let lookUp: Promise<string | null>
    try {
      lookUp = page.lookUpCountry()
    } catch {
      lookUp = Promise.resolve(null)
    }
    lookUp.then(settle, () => {
      settle(null)
    })
  }

  /**
   * The stored answer wins over this page's state when they differ: another
   * tab answered, or this page was answered before the back/forward cache
   * kept it. A no stops counting and closes the question; a yes starts
   * counting and closes it. No stored answer (expired, removed) changes
   * nothing until the next load.
   */
  function recheck(): void {
    if (status === 'off') return
    let stored: AnalyticsAnswer | null
    try {
      stored = readAnswer(page.readCookies(), page.hostname)
    } catch {
      return
    }
    if (stored === 'no' && status !== 'declined') {
      held = []
      stopCounting('declined')
    } else if (stored === 'yes' && status !== 'counting') {
      held = []
      startCounting([])
    }
  }

  return {
    start() {
      if (status !== 'off') return
      page.watchAnswer(recheck)
      let stored: AnalyticsAnswer | null = null
      try {
        stored = readAnswer(page.readCookies(), page.hostname)
      } catch {
        stored = null
      }
      const timeZone = page.timeZone()
      const first = decide({ answer: stored, timeZone })
      if (first === 'count') startCounting([])
      else if (first === 'decline') stopCounting('declined')
      else if (first === 'ask') stopCounting('asking')
      else lookUp(timeZone)
    },
    status: () => status,
    answer(answer) {
      if (status === 'off') return
      // Whatever waited for the country was asked for before this answer.
      held = []
      write(answerCookie(answer, page.hostname))
      if (answer === 'yes') startCounting([])
      else stopCounting('declined')
    },
    track(event, params) {
      if (status === 'deciding') {
        if (held.length < HELD_EVENTS_MAX) held.push([event, params])
        return
      }
      if (status !== 'counting' || !touchesGoogle) return
      gtag()('event', event, params)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/** The visitor's time zone, '' when the browser gives none. */
function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

/**
 * The country Cloudflare reads from the visitor's address, from the trace it
 * answers on every one of our addresses: our own origin, no other service.
 * Null on a host without it (a 404, or an app's index page in its place).
 */
async function traceCountry(): Promise<string | null> {
  const abort =
    typeof AbortController === 'undefined' ? undefined : new AbortController()
  const timer = setTimeout(() => abort?.abort(), LOOK_UP_TIMEOUT_MS)
  try {
    const response = await fetch('/cdn-cgi/trace', {
      cache: 'no-store',
      credentials: 'omit',
      ...(abort ? { signal: abort.signal } : {}),
    })
    if (!response.ok) return null
    return countryFromTrace(await response.text())
  } finally {
    clearTimeout(timer)
  }
}

/** The page this runs on. */
export function browserPage(): AnalyticsPage {
  return {
    hostname: window.location.hostname,
    global: window as unknown as AnalyticsGlobal,
    timeZone: browserTimeZone,
    lookUpCountry: traceCountry,
    readCookies: () => document.cookie,
    writeCookie: (cookie) => {
      document.cookie = cookie
    },
    addScript: (src) => {
      const script = document.createElement('script')
      script.id = 'ga4-script'
      script.async = true
      script.src = src
      document.head.appendChild(script)
    },
    watchAnswer: (recheck) => {
      // pageshow also fires when the back/forward cache restores the page.
      window.addEventListener('pageshow', recheck)
      window.addEventListener('focus', recheck)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') recheck()
      })
    },
  }
}
