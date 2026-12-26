// Google Analytics 4 for the landing page, asked for first where it has to be.
// The app's runtime decides who is asked, runs the tag and keeps the answer
// (packages/app/src/lib/analytics/analytics.ts, which has no framework, so
// this page bundles only it and the lists it reads). The answer is shared
// with the app on the live and on the dev addresses, and an answer given in
// another tab reaches this one when it is shown again.
//
// One instance for the page: the question (components/AnalyticsBar.astro),
// the footer's switch (components/Footer.astro) and the launch-link events
// (layouts/Base.astro) all import it. Undefined on a build without an id,
// which has no question and no switch. A build with no id and
// PUBLIC_ANALYTICS_PREVIEW=true asks and keeps the answer the same way and
// never touches Google Analytics.
import { browserPage, createAnalytics } from '@/lib/analytics/analytics'
import type { Analytics, Gtag } from '@/lib/analytics/analytics'

const gaId = import.meta.env.PUBLIC_GA_ID ?? ''
const askOnly =
  gaId === '' && import.meta.env.PUBLIC_ANALYTICS_PREVIEW === 'true'

/** The page's first commands, sent once when the tag starts. */
function configure(gtag: Gtag, measurementId: string): void {
  gtag('js', new Date())
  gtag('config', measurementId, { send_page_view: true })
}

export const analytics: Analytics | undefined =
  gaId !== '' || askOnly
    ? createAnalytics(
        { measurementId: askOnly ? '' : gaId, configure },
        browserPage(),
      )
    : undefined
