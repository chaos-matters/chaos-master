/**
 * Exercise local orbit input and GPU scheduling without emulating a GPU.
 * Camera and renderer boundaries are spied; selection, DOM listeners and
 * the real ComputeGate still run through Solid's mount/disposal lifecycle.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Flam3 } from '@/flame/Flam3'
import { AutoCanvas } from '@/lib/AutoCanvas'
import { Camera3D } from '@/lib/Camera3D'
import { FlameOrb } from './FlameOrb'
import { getOrbPreset } from './orbPresets'
import type { ComponentProps, ParentProps } from 'solid-js'

vi.mock('@/lib/Root', () => ({
  Root: (props: ParentProps) => props.children,
}))
vi.mock('@/lib/Camera3D', () => ({
  Camera3D: vi.fn((props: ComponentProps<typeof Camera3D>) => props.children),
}))
vi.mock('@/flame/Flam3', () => ({ Flam3: vi.fn(() => null) }))
vi.mock('@/lib/AutoCanvas', () => ({
  AutoCanvas: vi.fn((props: ComponentProps<typeof AutoCanvas>) => (
    <>
      <canvas ref={props.ref} aria-label={props.ariaLabel} />
      {props.children}
    </>
  )),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

const camera = () => vi.mocked(Camera3D).mock.lastCall![0]
const renderer = () => vi.mocked(Flam3).mock.lastCall![0]
const surface = () => document.querySelector('canvas')!
const distance = () => Math.hypot(...camera().position)

function key(target: EventTarget, value: string) {
  const event = new KeyboardEvent('keydown', {
    key: value,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event
}

function scroll(value: number) {
  const event = new WheelEvent('wheel', { deltaY: value, cancelable: true })
  surface().dispatchEvent(event)
  return event
}

/** Two fingers this far apart, moving over `target`. */
function fingers(target: EventTarget, apart: number) {
  const event = new Event('touchmove', { bubbles: true })
  Object.defineProperty(event, 'touches', {
    value: [
      { clientX: 100, clientY: 100 },
      { clientX: 100 + apart, clientY: 100 },
    ],
  })
  target.dispatchEvent(event)
}

const lift = () => document.dispatchEvent(new Event('touchend'))

describe('flame atlas live flame', () => {
  it('orbits only from its own canvas and resets without mutating the preset', () => {
    const preset = getOrbPreset('verdant')
    const saved = JSON.stringify(preset.flame)
    const [reset, setReset] = createSignal(0)
    render(() => <FlameOrb preset={preset} resetKey={reset()} />)
    const initial = [...camera().position]

    expect(key(document.body, 'ArrowLeft').defaultPrevented).toBe(false)
    expect([...camera().position]).toEqual(initial)
    expect(key(surface(), 'ArrowLeft').defaultPrevented).toBe(true)
    expect([...camera().position]).not.toEqual(initial)
    const radius = distance()
    key(surface(), '+')
    expect(distance()).toBeLessThan(radius)

    setReset(1)
    expect([...camera().position]).toEqual(initial)
    expect(JSON.stringify(preset.flame)).toBe(saved)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('bounds wheel zoom, and pauses sampling plus input without losing the view', () => {
    const [paused, setPaused] = createSignal(false)
    render(() => <FlameOrb preset={getOrbPreset('sol')} paused={paused()} />)
    expect(renderer().renderInterval).toBe(0)
    expect(scroll(-1_000_000).defaultPrevented).toBe(true)
    expect(distance()).toBeCloseTo(1.5)
    scroll(1_000_000)
    expect(distance()).toBeCloseTo(6.5)
    const position = [...camera().position]

    setPaused(true)
    expect(renderer().renderInterval).toBe(Infinity)
    expect(scroll(-200).defaultPrevented).toBe(false)
    expect(key(surface(), 'ArrowLeft').defaultPrevented).toBe(false)
    expect([...camera().position]).toEqual(position)
    setPaused(false)
    expect(renderer().renderInterval).toBe(0)
  })

  it('comes closer as two fingers spread, within the same bounds as the wheel', () => {
    const [paused, setPaused] = createSignal(false)
    render(() => <FlameOrb preset={getOrbPreset('sol')} paused={paused()} />)
    const start = distance()
    fingers(surface(), 100)
    expect(distance()).toBe(start)
    fingers(surface(), 125)
    expect(distance()).toBeCloseTo(start / 1.25)
    fingers(surface(), 100)
    expect(distance()).toBeCloseTo(start)
    fingers(surface(), 10_000)
    expect(distance()).toBeCloseTo(1.5)
    // Turning back answers at once: no dead travel past the bound.
    fingers(surface(), 5_000)
    expect(distance()).toBeCloseTo(3)
    lift()

    setPaused(true)
    fingers(surface(), 100)
    fingers(surface(), 200)
    expect(distance()).toBeCloseTo(3)
  })

  it('turns by dragging, until a second finger lands', () => {
    render(() => <FlameOrb preset={getOrbPreset('sol')} />)
    const drag = (type: string, clientX: number, target: EventTarget) =>
      target.dispatchEvent(
        new PointerEvent(type, { clientX, pointerId: 1, bubbles: true }),
      )
    const start = [...camera().position]
    drag('pointerdown', 0, surface())
    drag('pointermove', 40, document)
    const turned = [...camera().position]
    expect(turned).not.toEqual(start)

    const second = new Event('touchstart')
    Object.defineProperty(second, 'touches', { value: [{}, {}] })
    document.dispatchEvent(second)
    drag('pointermove', 90, document)
    expect([...camera().position]).toEqual(turned)
  })

  it('shows the live picture from the first batch once it is steered', () => {
    const onReady = vi.fn()
    render(() => <FlameOrb preset={getOrbPreset('sol')} onReady={onReady} />)
    renderer().onCompletedPointCount?.({ count: 2_000_000, completedAtMs: 10 })
    expect(onReady).not.toHaveBeenCalled()
    fingers(surface(), 100)
    fingers(surface(), 120)
    renderer().onCompletedPointCount?.({ count: 2_000_000, completedAtMs: 20 })
    expect(onReady).toHaveBeenCalledOnce()
    lift()
  })

  it('takes the keyboard on arrival only when nothing else has it', () => {
    const elsewhere = document.createElement('button')
    document.body.append(elsewhere)
    onTestFinished(() => {
      elsewhere.remove()
    })
    const first = render(() => (
      <FlameOrb preset={getOrbPreset('sol')} takeFocus />
    ))
    expect(document.activeElement).toBe(surface())
    first.unmount()

    elsewhere.focus()
    render(() => <FlameOrb preset={getOrbPreset('sol')} takeFocus />)
    expect(document.activeElement).toBe(elsewhere)
  })

  it('takes the pinch from the whole surface it is given, until it goes', () => {
    const sky = document.createElement('div')
    document.body.append(sky)
    onTestFinished(() => {
      sky.remove()
    })
    const { unmount } = render(() => (
      <FlameOrb preset={getOrbPreset('sol')} pinchSurface={sky} />
    ))
    const start = distance()
    fingers(sky, 100)
    fingers(sky, 200)
    expect(distance()).toBeCloseTo(start / 2)
    lift()

    const removed = vi.spyOn(sky, 'removeEventListener')
    unmount()
    expect(removed).toHaveBeenCalledWith('touchmove', expect.any(Function))
  })

  it('releases sampling when hidden and reacquires it when visible', () => {
    render(() => <FlameOrb preset={getOrbPreset('tide')} />)
    const visibility = vi.spyOn(document, 'hidden', 'get')
    visibility.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(renderer().renderInterval).toBe(Infinity)
    visibility.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(renderer().renderInterval).toBe(0)

    vi.mocked(AutoCanvas).mock.lastCall![0].onVisibilityChange?.(false)
    expect(renderer().renderInterval).toBe(Infinity)
  })

  it('applies zoom button commands to the current view without replaying them on selection', () => {
    const [zoomStep, setZoomStep] = createSignal(0)
    const [preset, setPreset] = createSignal(getOrbPreset('sol'))
    const [paused, setPaused] = createSignal(false)
    render(() => (
      <FlameOrb preset={preset()} zoomStep={zoomStep()} paused={paused()} />
    ))
    scroll(-100)
    const afterWheel = distance()
    setZoomStep(1)
    expect(distance()).toBeCloseTo(afterWheel * Math.exp(-0.12))
    setPaused(true)
    const held = distance()
    setZoomStep(2)
    expect(distance()).toBe(held)
    setPaused(false)
    expect(distance()).toBe(held)
    setPreset(getOrbPreset('tide'))
    expect(distance()).toBeCloseTo(
      preset().flame.renderSettings.camera3D.radius,
    )
    setZoomStep(1)
    expect(distance()).toBeCloseTo(
      preset().flame.renderSettings.camera3D.radius * Math.exp(0.12),
    )
  })

  it('reports a detailed first frame once and ignores work from a replaced world', () => {
    const [preset, setPreset] = createSignal(getOrbPreset('verdant'))
    const onReady = vi.fn()
    render(() => <FlameOrb preset={preset()} onReady={onReady} />)
    const previous = renderer().onCompletedPointCount!
    previous({ count: 2_000_000, completedAtMs: 10 })
    expect(onReady).not.toHaveBeenCalled()
    setPreset(getOrbPreset('ember'))
    previous({ count: 16_000_000, completedAtMs: 20 })
    expect(onReady).not.toHaveBeenCalled()
    renderer().onCompletedPointCount?.({ count: 8_000_000, completedAtMs: 30 })
    renderer().onCompletedPointCount?.({ count: 16_000_000, completedAtMs: 40 })
    expect(onReady).toHaveBeenCalledOnce()
    expect(document.querySelectorAll('canvas')).toHaveLength(1)
    expect(renderer().flameDescriptor).toBe(preset().flame)
  })
})
