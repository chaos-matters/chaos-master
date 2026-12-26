// The analytics question at the foot of the window: whether Google Analytics
// may count the visitor's visits, with No and Yes equal in size, weight and
// colour, nothing chosen for them, and no close button. lib/telemetry.ts opens
// it, on every page index.tsx starts, only for a visitor who is asked
// (lib/analytics/analytics.ts).
//
// It is no layer over the page. While it is open the page gives it a strip of
// its own: styles/index.css sizes <body> to the window less the strip, and
// every fixed layer of every page is placed in <body>, so the stage gets a
// little shorter and no control or flame is ever under the question. It
// steps out of the way, giving the strip back, in show mode and while a touch
// keyboard is up, and returns after. A modal dialog (the top layer) covers
// it for as long as the dialog is open.
//
// First in the tab order, as its own landmark, and read out once by a polite
// status line, without taking the focus.
import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { ANALYTICS_QUESTION, PRIVACY_NOTICE_URL, } from '@/lib/analytics/analytics'
import { publishAnalyticsBarSpace } from '@/lib/analytics/barSpace'
import { showMode } from '@/stores/showMode'
import { Button } from '../Button/Button'
import ui from './AnalyticsBar.module.css'
import type { AnalyticsAnswer, AnalyticsStatus, } from '@/lib/analytics/analytics'

/** Input types a touch keyboard comes up for. */
const TYPED_INPUTS = new Set([
  '',
  'text',
  'search',
  'number',
  'email',
  'url',
  'tel',
  'password',
])

/** Whether focus on `el` brings up a touch keyboard. */
export function bringsUpKeyboard(el: Element | null): boolean {
  if (!el) return false
  if (el.tagName === 'TEXTAREA') return true
  if (el.closest('[contenteditable=""], [contenteditable="true"]')) return true
  if (el.tagName !== 'INPUT') return false
  return TYPED_INPUTS.has((el as HTMLInputElement).type)
}

/** Whether a touch keyboard is up: a text field has the focus on a device
 *  whose pointer is a finger. */
function createTouchTyping(): () => boolean {
  const [typing, setTyping] = createSignal(false)
  const coarse =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)')
      : undefined
  const update = () => {
    setTyping(
      coarse?.matches === true && bringsUpKeyboard(document.activeElement),
    )
  }
  onMount(() => {
    update()
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
  })
  onCleanup(() => {
    document.removeEventListener('focusin', update)
    document.removeEventListener('focusout', update)
  })
  return typing
}

/** What the question needs from lib/telemetry.ts, which opens it: handed in,
 *  so that neither imports the other. */
export type AnalyticsQuestionProps = {
  status: AnalyticsStatus
  onAnswer: (answer: AnalyticsAnswer) => void
}

export function AnalyticsBar(props: AnalyticsQuestionProps) {
  const open = () => props.status === 'asking'
  const typing = createTouchTyping()
  const takesRoom = () => open() && !showMode() && !typing()
  const [height, setHeight] = createSignal(0)
  const [announced, setAnnounced] = createSignal('')

  createEffect(() => {
    publishAnalyticsBarSpace(takesRoom() ? height() : 0)
  })
  onCleanup(() => {
    publishAnalyticsBarSpace(0)
  })

  /** Measures the question; its strip follows every change of its height. */
  const measure = (el: HTMLElement) => {
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => setHeight(el.offsetHeight))
    observer?.observe(el)
    queueMicrotask(() => setHeight(el.offsetHeight))
    onCleanup(() => observer?.disconnect())
  }

  // A live region announces a change, not what it held from the start: the
  // line fills a moment after the question is on the page.
  createEffect(() => {
    if (!open()) {
      setAnnounced('')
      return
    }
    const timer = setTimeout(() => setAnnounced(ANALYTICS_QUESTION), 250)
    onCleanup(() => {
      clearTimeout(timer)
    })
  })

  return (
    <Show when={open()}>
      <section
        ref={measure}
        class={ui.bar}
        classList={{ [ui.aside as string]: !takesRoom() }}
        aria-label="Analytics"
        data-testid="analytics-bar"
      >
        <p class={ui.question}>
          {ANALYTICS_QUESTION}{' '}
          <a
            class={ui.link}
            href={PRIVACY_NOTICE_URL}
            target="_blank"
            rel="noopener"
          >
            Privacy notice
          </a>
        </p>
        <div class={ui.answers}>
          {/* One class for both: equal size, weight and contrast. */}
          <Button
            type="button"
            class={ui.answer}
            onClick={() => {
              props.onAnswer('no')
            }}
          >
            No
          </Button>
          <Button
            type="button"
            class={ui.answer}
            onClick={() => {
              props.onAnswer('yes')
            }}
          >
            Yes
          </Button>
        </div>
        <p class="sr-only" role="status">
          {announced()}
        </p>
      </section>
    </Show>
  )
}
