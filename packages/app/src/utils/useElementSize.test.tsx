/**
 * When useElementSize.ts commits a size. The first size with an area lands
 * on the next task (a 0 ms timer), never inside the ResizeObserver callback,
 * so a canvas is sized and drawn without waiting out the resize debounce at
 * startup, and its box does not change during its own delivery. Every later
 * change waits for CANVAS_RESIZE_DEBOUNCE_MS of quiet and lands once, so a
 * drag reallocates the canvas's buffers once, when it stops. A notification
 * at the size already committed commits nothing (the iOS modal flicker).
 */
import { render } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CANVAS_RESIZE_DEBOUNCE_MS } from '@/defaults'
import { useElementSize } from './useElementSize'
import type { ElementSize } from './useElementSize'

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []

  readonly observe = vi.fn()
  readonly disconnect = vi.fn()

  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this)
  }

  /** What the browser reports when the observed box is laid out at a size. */
  resize(width: number, height: number, dpr = 2) {
    const entry = {
      contentBoxSize: [{ inlineSize: width, blockSize: height }],
      devicePixelContentBoxSize: [
        { inlineSize: width * dpr, blockSize: height * dpr },
      ],
    } as unknown as ResizeObserverEntry
    this.callback([entry], this as unknown as ResizeObserver)
  }
}

function mount() {
  const element = document.createElement('div')
  document.body.append(element)
  const onChange = vi.fn<(size: ElementSize) => void>()
  let size: (() => ElementSize | undefined) | undefined

  function Probe() {
    size = useElementSize(() => element, onChange)
    return null
  }
  const view = render(() => <Probe />)
  const observer = FakeResizeObserver.instances.at(-1)!
  expect(observer.observe).toHaveBeenCalledWith(element)
  return { ...view, element, onChange, size: size!, observer }
}

/** The first size with an area, and the task it lands on. */
function firstSize(
  observer: FakeResizeObserver,
  width: number,
  height: number,
) {
  observer.resize(width, height)
  vi.advanceTimersByTime(0)
}

const sized = (width: number, height: number): ElementSize => ({
  width,
  height,
  widthPX: width * 2,
  heightPX: height * 2,
})

beforeEach(() => {
  vi.useFakeTimers()
  FakeResizeObserver.instances = []
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('useElementSize', () => {
  it('commits the first size with an area on the next task, not inside the observer callback', () => {
    const { observer, onChange, size, unmount } = mount()
    expect(size()).toBeUndefined()

    observer.resize(800, 450)
    // Nothing yet: the canvas must not be resized while its box is being
    // delivered.
    expect(size()).toBeUndefined()
    expect(onChange).not.toHaveBeenCalled()

    vi.advanceTimersByTime(0)
    expect(size()).toEqual(sized(800, 450))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(sized(800, 450))

    // Nothing is left waiting to land a second time.
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS * 2)
    expect(onChange).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('lands the latest of two first sizes that arrive before the next task', () => {
    const { observer, onChange, size, unmount } = mount()
    observer.resize(385, 192.5)
    observer.resize(385, 192)
    vi.advanceTimersByTime(0)
    expect(size()).toEqual(sized(385, 192))
    expect(onChange).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('waits out the debounce for a change after the first size', () => {
    const { observer, onChange, size, unmount } = mount()
    firstSize(observer, 800, 450)

    observer.resize(820, 450)
    expect(size()).toEqual(sized(800, 450))
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS - 1)
    expect(size()).toEqual(sized(800, 450))
    expect(onChange).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    expect(size()).toEqual(sized(820, 450))
    expect(onChange).toHaveBeenCalledTimes(2)
    unmount()
  })

  it('lands a drag once, with its last size, when the drag stops', () => {
    const { observer, onChange, size, unmount } = mount()
    firstSize(observer, 800, 450)

    // A window edge dragged for half a second, one notification a frame.
    for (let frame = 1; frame <= 30; frame++) {
      observer.resize(800 - frame * 4, 450)
      vi.advanceTimersByTime(16)
    }
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(size()).toEqual(sized(800, 450))

    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS - 16)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(size()).toEqual(sized(680, 450))

    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS * 2)
    expect(onChange).toHaveBeenCalledTimes(2)
    unmount()
  })

  it('commits nothing for a notification at the size already committed', () => {
    const { observer, onChange, size, unmount } = mount()
    firstSize(observer, 800, 450)
    const first = size()

    // An iOS reflow (safe area, URL bar) at the same box.
    observer.resize(800, 450)
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(onChange).toHaveBeenCalledTimes(1)
    // The same object, so no subscriber is told about a change.
    expect(size()).toBe(first)

    // A drag that ends where it started commits nothing either.
    observer.resize(700, 450)
    vi.advanceTimersByTime(16)
    observer.resize(800, 450)
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(size()).toBe(first)
    unmount()
  })

  it('debounces a first size with no area, as before', () => {
    const { observer, onChange, size, unmount } = mount()

    // A hidden or not yet laid out box: nothing to draw into, so nothing is
    // gained by committing it early.
    observer.resize(0, 0)
    vi.advanceTimersByTime(0)
    expect(size()).toBeUndefined()
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(size()).toEqual(sized(0, 0))
    expect(onChange).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('lands the first size with an area on the next task, over an empty one still waiting', () => {
    const { observer, onChange, size, unmount } = mount()
    observer.resize(800, 0)

    firstSize(observer, 800, 450)
    expect(size()).toEqual(sized(800, 450))
    expect(onChange).toHaveBeenCalledTimes(1)

    // The empty size that was waiting never lands over the real one.
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS * 2)
    expect(size()).toEqual(sized(800, 450))
    expect(onChange).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('lands on the next task when a box that was committed empty gets an area', () => {
    const { observer, onChange, size, unmount } = mount()
    observer.resize(0, 0)
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(size()).toEqual(sized(0, 0))

    observer.resize(390, 600)
    expect(size()).toEqual(sized(0, 0))
    vi.advanceTimersByTime(0)
    expect(size()).toEqual(sized(390, 600))
    expect(onChange).toHaveBeenCalledTimes(2)

    // The next change is a resize like any other.
    observer.resize(600, 390)
    vi.advanceTimersByTime(0)
    expect(size()).toEqual(sized(390, 600))
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(size()).toEqual(sized(600, 390))
    expect(onChange).toHaveBeenCalledTimes(3)
    unmount()
  })

  it('drops a size still waiting when it unmounts', () => {
    const { observer, onChange, size, unmount } = mount()
    firstSize(observer, 800, 450)
    observer.resize(400, 450)

    unmount()
    expect(observer.disconnect).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS * 2)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(size()).toEqual(sized(800, 450))
  })

  it('drops a first size that has not landed yet when it unmounts', () => {
    const { observer, onChange, size, unmount } = mount()
    observer.resize(800, 450)

    unmount()
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(onChange).not.toHaveBeenCalled()
    expect(size()).toBeUndefined()
  })

  it('ignores a notification for a box that has left the document', () => {
    const { element, observer, onChange, size, unmount } = mount()
    element.remove()
    observer.resize(800, 450)
    vi.advanceTimersByTime(CANVAS_RESIZE_DEBOUNCE_MS)
    expect(size()).toBeUndefined()
    expect(onChange).not.toHaveBeenCalled()
    unmount()
  })
})
