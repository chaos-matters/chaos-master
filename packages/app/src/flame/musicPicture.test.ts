// Pins what each part of the renderer is told when a canvas goes small to the
// music and comes back: the size of the points, the filter and the colours,
// each from the frame that starts it anew, and what the canvas shows meanwhile.
import { createRoot } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMusicPicture } from './musicPicture'

const calls = vi.hoisted<string[]>(() => [])

vi.mock('./smallPicture', () => ({
  createSmallPicture: (_device: unknown, _format: unknown, size: number[]) => {
    calls.push(`small picture ${size.join('x')}`)
    return {
      view: 'small',
      show: (_encoder: unknown, view: string, alpha: number) =>
        calls.push(`small over ${view} at ${alpha.toFixed(1)}`),
      destroy: () => calls.push('small picture gone'),
    }
  },
}))

const FULL = 3 * 4096 * 4
let now = 0
let canvas: ReturnType<typeof createMusicPicture>
let dispose: () => void

const gradingPass = (name: string) => ({
  setSize: (size: readonly number[]) => calls.push(`${name} ${size.join('x')}`),
  draw: (_encoder: unknown, view: unknown) =>
    calls.push(`${name} into ${String(view)}`),
})
const parts = {
  points: {
    setOutputSize: (size: readonly number[]) =>
      calls.push(`points ${size.join('x')}`),
  },
  filter: {
    setSize: (size: readonly number[], reach: number) =>
      calls.push(`filter ${size.join('x')} reach ${reach}`),
  },
  grading: gradingPass('colours'),
}

/** One frame that takes the GPU `gpuMs`; the music starts its picture over, or nothing does. */
function frame(
  gpuMs: number,
  { music = true, allowed = true, grading = parts.grading } = {},
) {
  if (music) canvas.restarted(true)
  const turn = canvas.follow(
    {
      allowed,
      fresh: music,
      complete: false,
      parked: false,
      awaited: false,
    },
    { ...parts, grading },
  )
  const gpuDone = canvas.submitted(1)
  now += gpuMs
  gpuDone()
  return turn
}
const frames = (count: number, ...args: Parameters<typeof frame>) => {
  for (let i = 0; i < count; i++) frame(...args)
}
const draw = () => {
  calls.length = 0
  canvas.draw('encoder' as never, 'canvas' as never, parts.grading)
  return [...calls]
}

describe('the picture of a canvas to the music', () => {
  beforeEach(() => {
    now = 1000
    calls.length = 0
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now)
    createRoot((end) => {
      dispose = end
      const device = { queue: { onSubmittedWorkDone: () => Promise.resolve() } }
      canvas = createMusicPicture(device as never, 'rgba8unorm', [800, 401])
    })
    frame(1, { music: false })
    calls.length = 0
  })
  afterEach(() => {
    dispose()
    vi.restoreAllMocks()
  })

  it('sizes what outlives the points at its first frame, whatever size it had', () => {
    createRoot((end) => {
      const device = { queue: { onSubmittedWorkDone: () => Promise.resolve() } }
      canvas = createMusicPicture(device as never, 'rgba8unorm', [800, 401])
      expect(frame(1)).toEqual({ restart: false, redraw: false })
      expect(calls).toEqual(['filter 800x401 reach 1', 'colours 800x401'])
      end()
    })
  })

  it('leaves every part alone on a GPU that keeps up', () => {
    frames(60, 20)
    expect(calls).toEqual([])
    expect(canvas.batch(FULL)).toBe(FULL)
    expect(canvas.side()).toBe(1)
    expect(draw()).toEqual(['colours into canvas'])
  })

  it('leaves every part alone where it may not go small, however slow the GPU', () => {
    frames(60, 120, { allowed: false })
    expect(calls).toEqual([])
    expect(canvas.changing()).toBe(false)
  })

  it('draws every part at half the size when the GPU is too slow', () => {
    frames(4, 120)
    expect(calls).toEqual([])
    expect(frame(30)).toEqual({ restart: true, redraw: true })
    expect(calls).toEqual([
      'small picture 400x200',
      'points 400x200',
      'filter 400x200 reach 0.5',
      'colours 400x200',
    ])
    expect(canvas.batch(FULL)).toBe(FULL / 4)
    expect(canvas.side()).toBeCloseTo(0.5, 2)
    expect(draw()).toEqual(['colours into small', 'small over canvas at 1.0'])
    expect(frame(30)).toEqual({ restart: false, redraw: false })
  })

  it('sizes a colour pass built anew while the picture is small', () => {
    frames(6, 120)
    calls.length = 0
    frame(30, { grading: gradingPass('new colours') })
    expect(calls).toContain('new colours 400x200')
  })

  it('draws the full picture unseen after the music, then fades it in', () => {
    frames(5, 120)
    frames(20, 30)
    now += 500
    calls.length = 0
    expect(frame(120, { music: false })).toEqual({
      restart: true,
      redraw: false,
    })
    expect(calls).toEqual(['points 800x401'])
    expect(canvas.unseen()).toBe(true)
    frames(3, 120, { music: false })
    calls.length = 0
    expect(frame(125, { music: false }).redraw).toBe(true)
    expect(calls).toEqual(['filter 800x401 reach 1', 'colours 800x401'])
    expect(draw()).toEqual(['colours into canvas', 'small over canvas at 0.5'])
    now += 125
    expect(frame(120, { music: false }).redraw).toBe(true)
    expect(canvas.changing()).toBe(false)
    expect(draw()).toEqual(['colours into canvas'])
  })

  it('works out from the small ones that the GPU would keep up, and goes back', () => {
    frames(5, 120)
    frames(8, 25)
    expect(canvas.batch(FULL)).toBe(FULL / 4)
    frames(8, 5)
    expect(canvas.batch(FULL)).toBe(FULL)
    expect(canvas.changing()).toBe(false)
  })
})
