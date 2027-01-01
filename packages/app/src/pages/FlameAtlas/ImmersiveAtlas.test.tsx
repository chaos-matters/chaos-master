/** Demand-rendered scene lifecycle: pause, reduced motion, disposal and stale GPU work. */
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FlameOrb } from './FlameOrb'
import { ImmersiveAtlas } from './ImmersiveAtlas'
import { getOrbPreset, ORB_PRESETS } from './orbPresets'

vi.mock('./FlameOrb', () => ({
  FlameOrb: vi.fn(() => <canvas data-live-orb />),
}))

let nextFrame = 0
let frames = new Map<number, FrameRequestCallback>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] })
  frames = new Map()
  nextFrame = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id)
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1600,
    height: 1000,
    top: 0,
    left: 0,
    right: 1600,
    bottom: 1000,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function setHidden(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  document.dispatchEvent(new Event('visibilitychange'))
}

function mount() {
  const [preset, setPreset] = createSignal(getOrbPreset('verdant'))
  const [reduced, setReduced] = createSignal(false)
  const [reset, setReset] = createSignal(0)
  const [ready, setReady] = createSignal(false)
  const onReady = vi.fn()
  const onError = vi.fn()
  const onTravel = vi.fn()
  const result = render(() => (
    <ImmersiveAtlas
      preset={preset()}
      posters={{}}
      reducedMotion={reduced()}
      isolated={false}
      resetKey={reset()}
      zoomStep={0}
      ready={ready()}
      onSelect={setPreset}
      onReady={onReady}
      onError={onError}
      onTravelChange={onTravel}
    />
  ))
  const step = (milliseconds: number) => {
    vi.advanceTimersByTime(milliseconds)
    const pending = [...frames.entries()]
    frames.clear()
    for (const [, callback] of pending) callback(window.performance.now())
  }
  const position = () =>
    result.container.querySelector<HTMLElement>('[role="group"]')!.style
      .transform
  return {
    ...result,
    setPreset,
    setReduced,
    setReset,
    setReady,
    onReady,
    onError,
    onTravel,
    step,
    position,
  }
}

function expectSettled(position: string) {
  const coordinates = position.match(/translate3d\(([-\d.]+)px, ([-\d.]+)px/)
  expect(Number(coordinates?.[1])).toBeCloseTo(928)
  expect(Number(coordinates?.[2])).toBeCloseTo(450)
}

describe('immersive atlas scheduling', () => {
  it('is idle at rest, freezes a flight while hidden, and resumes only its remaining time', () => {
    const scene = mount()
    expect(frames.size).toBe(0)
    scene.setPreset(getOrbPreset('sol'))
    expect(frames.size).toBe(1)
    scene.step(400)
    const held = scene.position()
    setHidden(true)
    expect(frames.size).toBe(0)
    scene.step(5000)
    expect(scene.position()).toBe(held)
    setHidden(false)
    scene.step(400)
    expect(scene.position()).not.toBe(held)
    expect(frames.size).toBe(1)
    scene.step(800)
    expect(frames.size).toBe(0)
    expect(scene.onTravel).toHaveBeenLastCalledWith(false)
  })

  it('snaps hidden/reduced-motion selections without requesting animation frames', () => {
    const scene = mount()
    setHidden(true)
    scene.setPreset(getOrbPreset('tide'))
    expect(frames.size).toBe(0)
    expectSettled(scene.position())
    expect(scene.container.querySelectorAll('[data-live-orb]')).toHaveLength(0)
    setHidden(false)
    expect(scene.container.querySelectorAll('[data-live-orb]')).toHaveLength(1)
    scene.setReduced(true)
    scene.setPreset(getOrbPreset('ember'))
    expect(frames.size).toBe(0)
    expectSettled(scene.position())
  })

  it('resets an interrupted camera flight to its destination without another animation', () => {
    const scene = mount()
    scene.setPreset(getOrbPreset('irchiinnuss'))
    scene.step(400)
    expect(frames.size).toBe(1)
    scene.setReset(1)
    expect(frames.size).toBe(0)
    expectSettled(scene.position())
  })

  it.each([false, true])(
    'preserves ready renderer ownership across reset/resize when hidden=%s',
    (hidden) => {
      const scene = mount()
      const poster = () =>
        scene.container.querySelector<HTMLImageElement>('[role="group"] img')!
      const liveCanvas = scene.container.querySelector('[data-live-orb]')
      const initialMounts = vi.mocked(FlameOrb).mock.calls.length
      vi.mocked(FlameOrb).mock.lastCall![0].onReady?.()
      scene.setReady(true)
      expect(poster().style.visibility).toBe('hidden')
      setHidden(hidden)
      scene.setReset(1)
      expect(scene.container.querySelector('[data-live-orb]')).toBe(liveCanvas)
      expect(poster().style.visibility).toBe('hidden')
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 1500,
        height: 1000,
        top: 0,
        left: 0,
        right: 1500,
        bottom: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      })
      window.dispatchEvent(new Event('resize'))
      expect(scene.container.querySelectorAll('[data-live-orb]')).toHaveLength(
        1,
      )
      expect(scene.container.querySelector('[data-live-orb]')).toBe(liveCanvas)
      expect(poster().style.visibility).toBe('hidden')
      setHidden(false)
      expect(FlameOrb).toHaveBeenCalledTimes(initialMounts)
      expect(poster().style.visibility).toBe('hidden')
      expect(scene.onReady).toHaveBeenCalledOnce()
    },
  )

  it('stops scheduling while hidden and cancels all frames on disposal', () => {
    const scene = mount()
    scene.setPreset(getOrbPreset('sol'))
    setHidden(true)
    expect(frames.size).toBe(0)
    setHidden(false)
    expect(frames.size).toBe(1)
    scene.unmount()
    expect(frames.size).toBe(0)
  })

  it('hands the keyboard on when a world is picked with it in the scene', () => {
    const scene = mount()
    const live = () => vi.mocked(FlameOrb).mock.lastCall![0]
    expect(live().takeFocus).toBe(false)
    scene.setReduced(true)
    const sol = scene.getByLabelText('Inspect Sol')
    sol.focus()
    sol.click()
    expect(live().preset.id).toBe('sol')
    expect(live().takeFocus).toBe(true)
    // Free for the canvas at once: with reduced motion it mounts straight away.
    expect(document.activeElement).toBe(document.body)

    // Another way to another world, and back: nobody picked this one here.
    scene.setPreset(getOrbPreset('tide'))
    expect(live().takeFocus).toBe(false)
    scene.setPreset(getOrbPreset('sol'))
    expect(live().preset.id).toBe('sol')
    expect(live().takeFocus).toBe(false)
  })

  it('leaves the focus alone when a pointer picks the world', () => {
    const scene = mount()
    scene.setReduced(true)
    fireEvent.click(scene.getByLabelText('Inspect Sol'), { detail: 1 })
    const live = vi.mocked(FlameOrb).mock.lastCall![0]
    expect(live.preset.id).toBe('sol')
    expect(live.takeFocus).toBe(false)
  })

  // The live canvas is half again as wide as the flame drawn in it, and on a
  // phone it reaches both edges. It took the taps meant for the small worlds.
  it('keeps every small world in reach of a finger on a phone', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 393,
      height: 659,
    } as DOMRect)
    const atlas = mount()
    atlas.setReduced(true)
    const layer = (element: HTMLElement) => Number(element.style.zIndex)
    let seen = 0
    for (const orb of ORB_PRESETS) {
      atlas.setPreset(orb)
      const flame = layer(
        atlas.container.querySelector<HTMLElement>('[role="group"]')!,
      )
      for (const button of atlas.container.querySelectorAll(
        'button[aria-label^="Inspect"]',
      )) {
        const world = button.parentElement!
        if (world.style.visibility !== 'visible') continue
        seen++
        expect(layer(world)).toBeGreaterThan(flame)
      }
    }
    expect(seen).toBeGreaterThan(5)
  })

  // "Irchiinnuss" ended past the edge of a phone, with Tide on show.
  it('keeps every name inside the scene', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 390,
      height: 844,
    } as DOMRect)
    const atlas = mount()
    atlas.setReduced(true)
    atlas.setPreset(getOrbPreset('tide'))
    const button = atlas.getByLabelText('Inspect Irchiinnuss')
    const at = Number(
      /translate3d\(([\d.-]+)px/.exec(
        button.parentElement!.style.transform,
      )![1],
    )
    const [, left, right] =
      /clamp\(([\d.-]+)px, -50%, ([\d.-]+)px - 100%\)/.exec(
        (button.nextElementSibling as HTMLElement).style.transform,
      )!
    expect(at + Number(left)).toBeCloseTo(8)
    expect(at + Number(right)).toBeCloseTo(390 - 8)

    // Ember's world is off screen there, and its name goes with it.
    const label = (name: string) =>
      atlas.getByLabelText(`Inspect ${name}`).nextElementSibling as HTMLElement
    expect(label('Ember').style.visibility).toBe('hidden')
    expect(label('Irchiinnuss').style.visibility).toBe('')
  })

  it('gives the live world the whole scene to pinch on', () => {
    const scene = mount()
    expect(vi.mocked(FlameOrb).mock.lastCall![0].pinchSurface).toBe(
      scene.container.firstElementChild,
    )
  })

  it('defers GPU construction until arrival and rejects callbacks from a replaced world', () => {
    const scene = mount()
    const old = vi.mocked(FlameOrb).mock.lastCall![0]
    const initialMounts = vi.mocked(FlameOrb).mock.calls.length
    scene.setPreset(getOrbPreset('sol'))
    scene.setPreset(getOrbPreset('verdant'))
    expect(scene.container.querySelectorAll('[data-live-orb]')).toHaveLength(0)
    expect(FlameOrb).toHaveBeenCalledTimes(initialMounts)
    old.onReady?.()
    old.onError?.('late GPU failure')
    expect(scene.onReady).not.toHaveBeenCalled()
    expect(scene.onError).not.toHaveBeenCalled()
    scene.step(800)
    expect(FlameOrb).toHaveBeenCalledTimes(initialMounts)
    scene.step(800)
    expect(FlameOrb).toHaveBeenCalledTimes(initialMounts + 1)
    expect(scene.container.querySelectorAll('[data-live-orb]')).toHaveLength(1)
    old.onReady?.()
    expect(scene.onReady).not.toHaveBeenCalled()
    vi.mocked(FlameOrb).mock.lastCall![0].onReady?.()
    expect(scene.onReady).toHaveBeenCalledOnce()
  })
})
