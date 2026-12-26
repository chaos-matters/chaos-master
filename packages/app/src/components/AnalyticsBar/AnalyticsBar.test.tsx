/**
 * The analytics question: two equal answers, a strip of its own published
 * for the page, out of the way in show mode and while a touch keyboard is up,
 * and read out once without taking the focus. The decision and the tag are
 * lib/analytics/analytics.test.ts; here the status is a signal the test sets.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANALYTICS_QUESTION as QUESTION } from '@/lib/analytics/analytics'
import { analyticsBarSpace } from '@/lib/analytics/barSpace'
import * as telemetry from '@/lib/telemetry'
import { enterShowMode, exitShowMode } from '@/stores/showMode'
import { AnalyticsBar, bringsUpKeyboard } from './AnalyticsBar'
import type { Mock } from 'vitest'
import type { AnalyticsStatus } from '@/lib/analytics/analytics'

vi.mock('@/lib/telemetry', async () => {
  const { createSignal } = await import('solid-js')
  const [analyticsStatus, setAnalyticsStatus] =
    createSignal<AnalyticsStatus>('asking')
  return { analyticsStatus, setAnalyticsStatus, answerAnalytics: vi.fn() }
})

const mocked = telemetry as unknown as {
  setAnalyticsStatus: (status: AnalyticsStatus) => void
  answerAnalytics: Mock
}

const HEIGHT = 64
const root = document.documentElement

/** A touch screen, or not. */
function pointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query === '(pointer: coarse)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

/** happy-dom lays nothing out: the question is given a height. */
const offsetHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'offsetHeight',
)

/** The ref measures after a microtask. */
const measured = () =>
  new Promise((resolve) => {
    queueMicrotask(() => {
      resolve(0)
    })
  })

describe('the analytics question', () => {
  beforeEach(() => {
    mocked.setAnalyticsStatus('asking')
    mocked.answerAnalytics.mockClear()
    pointer(false)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get: () => HEIGHT,
    })
  })

  afterEach(() => {
    cleanup()
    exitShowMode()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    if (offsetHeight) {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight)
    }
  })

  it('asks with a link to the notice and two equal answers', () => {
    render(() => <AnalyticsBar />)
    const bar = screen.getByRole('region', { name: 'Analytics' })
    expect(bar.textContent).toContain(QUESTION)
    const link = screen.getByRole('link', { name: 'Privacy notice' })
    expect(link.getAttribute('href')).toBe(
      'https://about.lumenapeiron.com/privacy/',
    )
    const no = screen.getByRole('button', { name: 'No' })
    const yes = screen.getByRole('button', { name: 'Yes' })
    expect(no.className).toBe(yes.className)
    // Nothing is chosen for the visitor, and nothing closes it unanswered.
    expect(document.activeElement).toBe(document.body)
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('passes each answer on', () => {
    render(() => <AnalyticsBar />)
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    expect(mocked.answerAnalytics.mock.calls).toEqual([['no'], ['yes']])
  })

  it('shows only while the visitor is asked', () => {
    mocked.setAnalyticsStatus('deciding')
    render(() => <AnalyticsBar />)
    expect(screen.queryByRole('region', { name: 'Analytics' })).toBeNull()
    mocked.setAnalyticsStatus('asking')
    expect(screen.getByRole('region', { name: 'Analytics' })).toBeTruthy()
    mocked.setAnalyticsStatus('declined')
    expect(screen.queryByRole('region', { name: 'Analytics' })).toBeNull()
  })

  it('takes a strip of its own while it is open, and gives it back', async () => {
    render(() => <AnalyticsBar />)
    await measured()
    expect(analyticsBarSpace()).toBe(HEIGHT)
    expect(root.hasAttribute('data-analytics-bar')).toBe(true)
    expect(root.style.getPropertyValue('--la-analytics-bar')).toBe(
      `${HEIGHT}px`,
    )

    mocked.setAnalyticsStatus('counting')
    expect(analyticsBarSpace()).toBe(0)
    expect(root.hasAttribute('data-analytics-bar')).toBe(false)
    expect(root.style.getPropertyValue('--la-analytics-bar')).toBe('')
  })

  it('steps out of the way in show mode and comes back after it', async () => {
    render(() => <AnalyticsBar />)
    await measured()
    const bar = screen.getByRole('region', { name: 'Analytics' })

    expect(enterShowMode()).toBe(true)
    expect(analyticsBarSpace()).toBe(0)
    expect(root.hasAttribute('data-analytics-bar')).toBe(false)
    expect(bar.classList.contains('aside')).toBe(true)

    exitShowMode()
    expect(analyticsBarSpace()).toBe(HEIGHT)
    expect(bar.classList.contains('aside')).toBe(false)
  })

  it('steps out of the way while a touch keyboard is up', async () => {
    pointer(true)
    const field = document.createElement('input')
    document.body.append(field)
    render(() => <AnalyticsBar />)
    await measured()
    expect(analyticsBarSpace()).toBe(HEIGHT)

    field.focus()
    expect(analyticsBarSpace()).toBe(0)
    field.blur()
    expect(analyticsBarSpace()).toBe(HEIGHT)
    field.remove()
  })

  it('keeps its strip for a text field under a mouse', async () => {
    const field = document.createElement('input')
    document.body.append(field)
    render(() => <AnalyticsBar />)
    await measured()
    field.focus()
    expect(analyticsBarSpace()).toBe(HEIGHT)
    field.remove()
  })

  it('reads the question out once, a moment after it is shown', () => {
    vi.useFakeTimers()
    render(() => <AnalyticsBar />)
    const status = screen.getByRole('status')
    expect(status.textContent).toBe('')
    vi.advanceTimersByTime(300)
    expect(status.textContent).toBe(QUESTION)
  })
})

describe('bringsUpKeyboard', () => {
  it('is true for the fields a touch keyboard serves', () => {
    const text = document.createElement('input')
    const search = document.createElement('input')
    search.type = 'search'
    const area = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    for (const el of [text, search, area, editable]) {
      expect(bringsUpKeyboard(el), el.outerHTML).toBe(true)
    }
  })

  it('is false for the rest', () => {
    const box = document.createElement('input')
    box.type = 'checkbox'
    const range = document.createElement('input')
    range.type = 'range'
    const button = document.createElement('button')
    for (const el of [box, range, button, null]) {
      expect(bringsUpKeyboard(el)).toBe(false)
    }
  })
})
