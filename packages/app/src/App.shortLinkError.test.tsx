/**
 * Opening a `?s=` link whose Worker answer is 410 shows "This short link has
 * expired."; a 404 keeps the existing message.
 */
import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./MainWorkspace', () => ({
  MainWorkspace: () => null,
}))

const { Wrappers } = await import('./App')

function stubShortenResponse(status: number, body: Record<string, string>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      if (url === '/api/shorten/Ab3dE6gH') {
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }
      return Promise.resolve(new Response(null, { status: 404 }))
    }),
  )
}

describe('App short-link error messages', () => {
  beforeEach(() => {
    // Constructing the app logs what happy-dom lacks (WebGPU, IndexedDB) and
    // the expected non-OK fetch error; App.integration.test.tsx explains why.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    window.history.replaceState(null, '', '/?s=Ab3dE6gH')
  })

  afterEach(() => {
    cleanup()
    window.history.replaceState(null, '', '/')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('says "This short link has expired." when /api/shorten/:id answers 410', async () => {
    stubShortenResponse(410, { error: 'expired' })
    render(() => <Wrappers />)
    expect(await screen.findByText('This short link has expired.')).toBeTruthy()
  })

  it('keeps the existing message when /api/shorten/:id answers 404', async () => {
    stubShortenResponse(404, { error: 'Not found' })
    render(() => <Wrappers />)
    expect(
      await screen.findByText(
        'The shared link could not be found or has expired.',
      ),
    ).toBeTruthy()
  })
})
