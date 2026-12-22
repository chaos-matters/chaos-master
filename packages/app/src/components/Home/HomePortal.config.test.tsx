/**
 * Home's portal asks for its settings once per page load, however often it is
 * mounted.
 *
 * Home is taken down when the user goes back to the editor and built again on
 * the next visit, and the portal mounts and unmounts as its section scrolls in
 * and out of view. A request owned by the component went out on every one of
 * those mounts; the cached `loadHomeConfig` holds the one answer for the page.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetHomeConfigCache } from '@/lib/homeConfig'
import { HomePortal } from './HomePortal'

// The stage is a WebGPU canvas, which jsdom cannot run.
vi.mock('@/lib/Root', () => ({ Root: () => null }))
vi.mock('@/lib/AutoCanvas', () => ({ AutoCanvas: () => null }))
// jsdom has no IntersectionObserver: the portal is on screen and still.
vi.mock('@/utils/useIntersectionObserver', () => ({
  createIntersectionMeasure: () => () => 1,
}))
vi.mock('@/utils/isScrolling', () => ({ useIsScrolling: () => () => false }))

const fetchMock = vi.fn(() =>
  Promise.resolve(
    new Response(JSON.stringify({ config: {} }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  ),
)

beforeEach(() => {
  resetHomeConfigCache()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function configRequests(): number {
  return fetchMock.mock.calls.filter(
    (call: unknown[]) => call[0] === '/api/gallery/config',
  ).length
}

function mountPortal() {
  const [near] = createSignal(true)
  return render(() => <HomePortal track={() => near} root={() => undefined} />)
}

describe('HomePortal settings', () => {
  it('asks once for a visit and two returns to Home', async () => {
    for (let visit = 0; visit < 3; visit += 1) {
      const view = mountPortal()
      await vi.waitFor(() => {
        expect(configRequests()).toBeGreaterThan(0)
      })
      view.unmount()
    }
    expect(configRequests()).toBe(1)
  })
})
