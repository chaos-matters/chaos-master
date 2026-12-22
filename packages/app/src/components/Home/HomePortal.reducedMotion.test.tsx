/**
 * With `prefers-reduced-motion: reduce` the portal shows the finished flame at
 * once. The effect that sets the script up also runs every step of it, so it
 * must not subscribe to the flame those steps change: tied to its own writes it
 * ran until the stack was full, and Home stood still for seconds.
 */
import { cleanup, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setGpuStatus } from '@/lib/gpuStatus'
import { resetHomeConfigCache } from '@/lib/homeConfig'
import { example1CreationTour } from '@/tours/example1CreationTour'
import { HomePortal } from './HomePortal'
import type { ParentProps } from 'solid-js'
import type * as HomePlayback from './homePlayback'

// The stage is a WebGPU canvas, which jsdom cannot run.
vi.mock('@/lib/Root', () => ({
  Root: (props: ParentProps) => props.children,
}))
vi.mock('@/lib/AutoCanvas', () => ({
  AutoCanvas: () => <canvas data-testid="stage" />,
}))
// jsdom has no IntersectionObserver: the portal is on screen and still.
vi.mock('@/utils/useIntersectionObserver', () => ({
  createIntersectionMeasure: () => () => 1,
}))
vi.mock('@/utils/isScrolling', () => ({ useIsScrolling: () => () => false }))
const reducedMotion = vi.hoisted(() => vi.fn(() => true))
vi.mock('./homePlayback', async (importOriginal) => ({
  ...(await importOriginal<typeof HomePlayback>()),
  usePrefersReducedMotion: () => reducedMotion,
}))

beforeEach(() => {
  resetHomeConfigCache()
  setGpuStatus('ready')
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ config: {} })))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('builds the finished flame once and shows its last step', async () => {
  const [near] = createSignal(true)
  render(() => <HomePortal track={() => near} root={() => undefined} />)

  await screen.findByTestId('stage')
  const steps = example1CreationTour.steps
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe(
    `Step ${steps.length} of ${steps.length}: ${steps.at(-1)?.title}`,
  )
  // Read once by the effect that builds and once by the transport.
  expect(reducedMotion).toHaveBeenCalledTimes(2)
})
