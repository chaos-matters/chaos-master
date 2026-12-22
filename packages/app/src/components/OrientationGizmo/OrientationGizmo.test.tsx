/**
 * The orientation gizmo's axis snap: a click on an axis turns the camera to
 * look along it. Theta is an angle, so the snap takes the shorter way round
 * and ends on the axis value itself, not on the same angle a turn away.
 */
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrientationGizmo } from './OrientationGizmo'

let now = 0
let frames: FrameRequestCallback[] = []

beforeEach(() => {
  now = 0
  frames = []
  vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.push(cb)
    return frames.length
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Runs the snap animation to its end, one 16 ms frame at a time. */
function runFrames() {
  for (let i = 0; i < 100 && frames.length > 0; i++) {
    now += 16
    const due = frames
    frames = []
    for (const cb of due) cb(now)
  }
}

function snapFrom(startTheta: number, axis: 'X' | 'Z') {
  const theta = createSignal(startTheta)
  const phi = createSignal(Math.PI / 2)
  const written: number[] = []
  const setTheta = theta[1]
  const recordingTheta: typeof theta = [
    theta[0],
    ((value: number) => {
      written.push(value)
      return setTheta(value)
    }) as typeof setTheta,
  ]
  const { container } = render(() => (
    <OrientationGizmo theta={recordingTheta} phi={phi} />
  ))
  const label = [...container.querySelectorAll('text')].find(
    (t) => t.textContent === axis,
  )
  fireEvent.click(label!)
  runFrames()
  return { written, theta: theta[0]() }
}

describe('OrientationGizmo axis snap', () => {
  it('turns the short way from theta 5.63 to +Z and ends on 0', () => {
    const { written, theta } = snapFrom(5.63, 'Z')
    expect(theta).toBe(0)
    // The short way is 2*pi - 5.63 = 0.65 radians, upward through 2*pi.
    // Every frame but the last stays on that arc.
    for (const value of written.slice(0, -1)) {
      expect(value).toBeGreaterThanOrEqual(5.63)
      expect(value).toBeLessThanOrEqual(2 * Math.PI + 1e-9)
    }
  })

  it('keeps the direct way when it is already the short one', () => {
    const { written, theta } = snapFrom(0.5, 'X')
    expect(theta).toBe(Math.PI / 2)
    for (const value of written) {
      expect(value).toBeGreaterThanOrEqual(0.5)
      expect(value).toBeLessThanOrEqual(Math.PI / 2)
    }
  })

  it('takes the short way after several turns of orbiting', () => {
    // 4 pi + 0.2 is the same direction as 0.2.
    const { written, theta } = snapFrom(4 * Math.PI + 0.2, 'Z')
    expect(theta).toBe(0)
    for (const value of written.slice(0, -1)) {
      expect(Math.abs(value - (4 * Math.PI + 0.2))).toBeLessThanOrEqual(
        0.2 + 1e-9,
      )
    }
  })
})
