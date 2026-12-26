/**
 * The Google Analytics row in Settings: one box that shows today's answer and
 * changes it, offered on every build with analytics, to visitors who were
 * asked and to those who were not, and absent where there is none.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as telemetry from '@/lib/telemetry'
import { AnalyticsSetting } from './AnalyticsSetting'
import type { Mock } from 'vitest'
import type { AnalyticsStatus } from '@/lib/analytics/analytics'

vi.mock('@/lib/telemetry', async () => {
  const { createSignal } = await import('solid-js')
  const [analyticsStatus, setAnalyticsStatus] =
    createSignal<AnalyticsStatus>('off')
  return { analyticsStatus, setAnalyticsStatus, answerAnalytics: vi.fn() }
})

const mocked = telemetry as unknown as {
  setAnalyticsStatus: (status: AnalyticsStatus) => void
  answerAnalytics: Mock
}

const LABEL = 'Google Analytics'

function box(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>('checkbox', { name: LABEL })
}

describe('the Google Analytics setting row', () => {
  afterEach(() => {
    cleanup()
    mocked.setAnalyticsStatus('off')
    mocked.answerAnalytics.mockReset()
  })

  it('is not there on a build or a host without analytics', () => {
    render(() => <AnalyticsSetting />)
    expect(screen.queryByRole('checkbox', { name: LABEL })).toBeNull()
  })

  it('shows visits counted without asking, and an untick is a no', () => {
    mocked.setAnalyticsStatus('counting')
    mocked.answerAnalytics.mockImplementation(() => {
      mocked.setAnalyticsStatus('declined')
    })
    render(() => <AnalyticsSetting />)
    expect(box().checked).toBe(true)

    fireEvent.click(box())
    expect(mocked.answerAnalytics.mock.calls).toEqual([['no']])
    expect(box().checked).toBe(false)
  })

  it('shows a no, and a tick is a yes', () => {
    mocked.setAnalyticsStatus('declined')
    mocked.answerAnalytics.mockImplementation(() => {
      mocked.setAnalyticsStatus('counting')
    })
    render(() => <AnalyticsSetting />)
    expect(box().checked).toBe(false)

    fireEvent.click(box())
    expect(mocked.answerAnalytics.mock.calls).toEqual([['yes']])
    expect(box().checked).toBe(true)
  })

  it('answers the open question too', () => {
    mocked.setAnalyticsStatus('asking')
    render(() => <AnalyticsSetting />)
    expect(box().checked).toBe(false)
    fireEvent.click(box())
    expect(mocked.answerAnalytics.mock.calls).toEqual([['yes']])
  })

  it('links the notice without touching the box', () => {
    mocked.setAnalyticsStatus('declined')
    render(() => <AnalyticsSetting />)
    const link = screen.getByRole('link', { name: 'Privacy notice' })
    expect(link.getAttribute('href')).toBe(
      'https://about.lumenapeiron.com/privacy/',
    )
    link.addEventListener('click', (event) => {
      event.preventDefault()
    })
    fireEvent.click(link)
    expect(mocked.answerAnalytics).not.toHaveBeenCalled()
    expect(box().checked).toBe(false)
  })
})
