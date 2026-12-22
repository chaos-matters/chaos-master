/**
 * The interactive driver under a page that covers its canvas.
 *
 * Home, the Arcade hub and a duel cover the workspace's canvas completely,
 * and the workspace parks it at render interval Infinity meanwhile. Infinity
 * alone still draws one tick for every `redraw()`, which is what a canvas
 * behind a dialog needs (the backdrop lets it show through, so a flame
 * changed from a dialog has to reach it), and what a preview parked by its
 * compute gate has always done. But music asks for a redraw on every tick of
 * the analysis, so a covered canvas went on drawing about 30 frames a second
 * that nobody could see. Covered, the driver draws nothing; when the page
 * goes, the first frame shows the flame as it is then.
 *
 * Frames are stepped by hand: requestAnimationFrame is a queue this test
 * runs, so every count is exact.
 */
import { batch, createRoot, createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInteractiveRenderDriver } from './createInteractiveRenderDriver'
import type { InteractiveRenderDriverOptions } from './renderDriverTypes'

let queue = new Map<number, FrameRequestCallback>()
let nextId = 1
let now = 0

beforeEach(() => {
  queue = new Map()
  nextId = 1
  now = 1000
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextId++
    queue.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Run `count` animation frames, 16 ms apart. */
async function frames(count: number) {
  for (let i = 0; i < count; i++) {
    now += 16
    const due = [...queue.values()]
    queue.clear()
    for (const cb of due) cb(now)
    // The hold (the queue fence) settles between frames.
    await Promise.resolve()
  }
}

function mount(initial: { interval: number; covered: boolean }) {
  const [interval, setInterval] = createSignal(initial.interval)
  const [covered, setCovered] = createSignal(initial.covered)
  const renderTick = vi.fn(() => ({
    iterations: 1,
    presented: true,
    hadWork: true,
  }))
  const onStallResumed = vi.fn()
  let dispose = () => {}
  const driver = createRoot((d) => {
    dispose = d
    const options: InteractiveRenderDriverOptions = {
      renderTick,
      renderInterval: interval,
      covered,
      continueRendering: () => true,
      latestQueueFence: () => Promise.resolve(),
      exportDriverActive: () => false,
      gpuReady: () => true,
      presentToCanvas: () => {},
      isAppleWebKit: () => false,
      onStallResumed: () => {
        onStallResumed()
        driver.redraw()
      },
    }
    return createInteractiveRenderDriver(options)
  })
  return {
    driver,
    renderTick,
    onStallResumed,
    setInterval,
    setCovered,
    dispose,
  }
}

describe('the interactive driver under a covering page', () => {
  it('draws nothing while covered, however often a change asks it to', async () => {
    const view = mount({ interval: Infinity, covered: true })
    // A music tick asks for a redraw on every frame.
    for (let i = 0; i < 10; i++) {
      view.driver.redraw()
      await frames(1)
    }
    expect(view.renderTick).toHaveBeenCalledTimes(0)
    view.dispose()
  })

  it('draws the flame as it is then on the first frame after the page goes', async () => {
    const view = mount({ interval: Infinity, covered: true })
    view.driver.redraw()
    await frames(3)
    expect(view.renderTick).toHaveBeenCalledTimes(0)

    // The workspace shows again: no longer covered, back to its rate, in one
    // update, as both follow the one tab signal in the app.
    batch(() => {
      view.setCovered(false)
      view.setInterval(16)
    })
    await frames(1)
    expect(view.onStallResumed).toHaveBeenCalledTimes(1)
    expect(view.renderTick).toHaveBeenCalledTimes(1)
    view.dispose()
  })

  it('draws once when the page goes while a dialog keeps the canvas parked', async () => {
    const view = mount({ interval: Infinity, covered: true })
    await frames(2)
    // Home closed over an open dialog: still Infinity, but on show again.
    view.setCovered(false)
    await frames(3)
    expect(view.onStallResumed).toHaveBeenCalledTimes(1)
    expect(view.renderTick).toHaveBeenCalledTimes(1)
    view.dispose()
  })

  it('still draws a change behind a dialog once, and then waits', async () => {
    const view = mount({ interval: Infinity, covered: false })
    await frames(2)
    const atMount = view.renderTick.mock.calls.length
    view.driver.redraw()
    await frames(3)
    expect(view.renderTick.mock.calls.length - atMount).toBe(1)
    view.dispose()
  })

  it('draws nothing for a canvas built while covered, until the page goes', async () => {
    // A resize or a device that came back builds the driver again under Home.
    const view = mount({ interval: Infinity, covered: true })
    await frames(3)
    expect(view.renderTick).toHaveBeenCalledTimes(0)
    batch(() => {
      view.setCovered(false)
      view.setInterval(16)
    })
    await frames(1)
    expect(view.renderTick).toHaveBeenCalledTimes(1)
    view.dispose()
  })
})
