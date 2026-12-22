/**
 * The 2D camera with a view zoom: the picture follows the zoom the music
 * makes of the flame's own, and every gesture writes the authored zoom. A
 * wheel step multiplies the authored zoom by exactly its own ratio, keeps the
 * point under the pointer where the picture shows it, and the view keeps the
 * music's factor on top.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createComputed, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { vec2f } from 'typegpu/data'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChangeHistoryContextProvider } from '@/contexts/ChangeHistoryContext'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createZoom, WheelZoomCamera2D } from './WheelZoomCamera2D'
import type { v2f } from 'typegpu/data'

const seen = vi.hoisted<{
  zoom?: () => number
  position?: () => v2f
  canvas?: HTMLCanvasElement
  /** How often the camera saw its zoom change. */
  zoomRuns: number
}>(() => ({ zoomRuns: 0 }))

// The camera as a probe: what it was given, and its projection without
// rotation, world = position + clip / zoom.
vi.mock('@/lib/Camera2D', () => ({
  Camera2D: (props: { zoom: number; position: v2f; children?: unknown }) => {
    seen.zoom = () => props.zoom
    seen.position = () => props.position
    createComputed(() => {
      void props.zoom
      seen.zoomRuns++
    })
    return props.children
  },
}))
vi.mock('@/lib/CameraContext', () => ({
  useCamera: () => ({
    js: {
      clipToWorld: (clip: v2f) => {
        const zoom = seen.zoom?.() ?? 1
        const at = seen.position?.() ?? vec2f(0, 0)
        return vec2f(at.x + clip.x / zoom, at.y + clip.y / zoom)
      },
    },
  }),
}))
vi.mock('@/lib/CanvasContext', () => ({
  useCanvas: () => ({ canvas: seen.canvas }),
}))

function mount(factor: () => number) {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
    }) as DOMRect
  document.body.append(canvas)
  seen.canvas = canvas
  const [, , history] = createStoreHistory(
    createStore(deepClone(examples.example1)),
  )
  const [zoom, setZoom] = createZoom(2, [0.01, 1000])
  const [position, setPosition] = createSignal(vec2f(0, 0))
  render(() => (
    <ChangeHistoryContextProvider value={history}>
      <WheelZoomCamera2D
        zoom={[zoom, setZoom]}
        position={[position, setPosition]}
        rotation={() => 0}
        viewZoom={() => zoom() * factor()}
      />
    </ChangeHistoryContextProvider>
  ))
  return { canvas, zoom, position }
}

/** A wheel step at a point; the DOM here takes no client position from the init. */
function wheelAt(deltaY: number, clientX: number, clientY: number): WheelEvent {
  const event = new WheelEvent('wheel', { deltaY, cancelable: true })
  Object.defineProperties(event, {
    clientX: { value: clientX },
    clientY: { value: clientY },
  })
  return event
}

afterEach(() => {
  seen.zoomRuns = 0
  cleanup()
  document.body.innerHTML = ''
})

describe('a 2D camera with a view zoom', () => {
  it('shows the view zoom and writes the authored zoom by exactly the wheel step', () => {
    const t = mount(() => 1.5)
    expect(seen.zoom?.()).toBe(3)
    t.canvas.dispatchEvent(wheelAt(-100, 150, 100))
    expect(t.zoom()).toBeCloseTo(2 * 1.1, 12)
    expect(seen.zoom?.()).toBeCloseTo(2 * 1.1 * 1.5, 12)
  })

  it('leaves the camera alone when a frame of music keeps the zoom where it was', () => {
    // A frame of music re-runs what the view zoom reads, with the same result.
    const [frame, setFrame] = createSignal(0)
    mount(() => {
      frame()
      return 1.5
    })
    const runs = seen.zoomRuns
    setFrame(1)
    setFrame(2)
    expect(seen.zoomRuns).toBe(runs)
  })

  it('keeps the point under the pointer where the picture shows it', () => {
    const t = mount(() => 1.5)
    // Clip x 0.5 under the pointer: world 0.5 / 3 on the picture.
    const before = 0.5 / 3
    t.canvas.dispatchEvent(wheelAt(-100, 150, 100))
    // After the step the same pointer shows world position + 0.5 / view zoom.
    const after = t.position().x + 0.5 / (seen.zoom?.() ?? 1)
    // Positions are f32 vectors.
    expect(after).toBeCloseTo(before, 6)
  })
})
