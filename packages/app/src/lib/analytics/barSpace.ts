// The room the analytics question takes at the foot of the window, for the
// few things that size themselves from the window rather than from the page.
//
// While the question is open the page is a little shorter: styles/index.css
// makes <body> the box every fixed layer is placed in and sizes it to
// --la-stage-h, and the question stands in the strip below it
// (components/AnalyticsBar). Everything placed by CSS follows on its own. Code
// that reads window.innerHeight or visualViewport does not, so it subtracts
// this. Zero while the question takes no room: not asked, answered, or out of
// the way in show mode or while a touch keyboard is up.
import { createSignal } from 'solid-js'

const [space, setSpace] = createSignal(0)

/** The question's height in CSS pixels, safe area included; 0 without it. */
export const analyticsBarSpace = space

/** The height of the box the page's fixed layers are placed in: the
 *  window's, less the question's strip. */
export function stageHeight(): number {
  return window.innerHeight - space()
}

/** Set by the question alone, as it measures itself. Writes the same number
 *  to <html> for the stylesheets: the attribute while it takes room, and
 *  --la-analytics-bar for how much. A change is also a `resize` for the
 *  code that measures on one (an open tour, a parked recorder dock, the phone
 *  rail). The same number again changes nothing and sends nothing, so a
 *  listener that measures cannot start a loop: the strip's own height does
 *  not follow a resize event, only its width and words. */
export function publishAnalyticsBarSpace(px: number): void {
  const next = Math.max(0, Math.ceil(px))
  if (next === space()) return
  setSpace(next)
  const root = document.documentElement
  if (next > 0) {
    root.style.setProperty('--la-analytics-bar', `${next}px`)
    root.setAttribute('data-analytics-bar', '')
  } else {
    root.removeAttribute('data-analytics-bar')
    root.style.removeProperty('--la-analytics-bar')
  }
  window.dispatchEvent(new Event('resize'))
}
