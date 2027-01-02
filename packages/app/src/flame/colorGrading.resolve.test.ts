// The colour pass resolves to WGSL: the fragment grades each texel as it
// always has, and only while the frame brightness limit runs scales its light
// by the limit's factor, dithered so the canvas's 8 bits keep the mean; and
// the measure pass the limit builds from it grades each texel once, with the
// same function. The limit finds its factor on the texels it measured, and
// tells a canvas that has converged whether it still holds the light.
import { createRoot } from 'solid-js'
import { tgpu } from 'typegpu'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createColorGradingPipeline } from './colorGrading'
import { drawModeToImplFn } from './drawMode'
import { createFrameBrightnessPass, createFrameMeasure, } from './frameBrightnessPass'
import type { FrameBrightnessControl, FrameBrightnessDraw, } from '@/comfort/frameBrightnessControl'

type Captured = {
  fragment?: unknown
  compute?: unknown
  computes?: unknown[]
  /** The factor a read of the limit's buffer returns. */
  scale?: number
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mockRoot(captured: Captured): any {
  const fakeBuffer = {
    $usage: () => fakeBuffer,
    write: () => {},
    destroy: () => {},
    read: () => Promise.resolve({ scale: captured.scale ?? 1, light: 0 }),
    buffer: {},
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pipeline: any = {
    with: () => pipeline,
    draw: () => {},
    dispatchWorkgroups: () => {},
  }
  return {
    fakeBuffer,
    createBuffer: () => fakeBuffer,
    createBindGroup: () => ({}),
    createRenderPipeline: ({ fragment }: { fragment: unknown }) => {
      captured.fragment = fragment
      return pipeline
    },
    createComputePipeline: ({ compute }: { compute: unknown }) => {
      captured.compute = compute
      captured.computes?.push(compute)
      return pipeline
    },
  }
}

const INFO = { nowMs: 0, final: false, timelineFrame: undefined }

/** A canvas's control that asks for whatever the test last set. */
function scripted(draw: FrameBrightnessDraw) {
  const control = { next: draw, draw: () => control.next }
  return control satisfies FrameBrightnessControl
}

function build(withLimit: boolean): Captured {
  const captured: Captured = {}
  const root = mockRoot(captured)
  createRoot((dispose) => {
    const grading = createColorGradingPipeline(
      root,
      root.fakeBuffer,
      [256, 144],
      root.fakeBuffer,
      'bgra8unorm',
      drawModeToImplFn.light,
      undefined,
      withLimit ? root.fakeBuffer : undefined,
    )
    if (withLimit) {
      createFrameMeasure(root, grading, {
        texels: root.fakeBuffer,
        rows: root.fakeBuffer,
      })
    }
    dispose()
  })
  return captured
}

describe('the colour pass', () => {
  it("weighs the slopes of the 3D light by the picture's share of the canvas", () => {
    const wgsl = tgpu.resolve([build(false).fragment as never], {
      names: 'strict',
    })
    expect(wgsl).toMatch(/zScale = .*100.*lightDirection\.w/)
  })

  it('grades as it always has and scales the light only while the limit runs', () => {
    const wgsl = tgpu.resolve([build(false).fragment as never], {
      names: 'strict',
    })
    expect(wgsl).toContain('fn gradeTexel(pos2i: vec2i, uv: vec2f) -> vec4f')
    expect(wgsl).toMatch(
      /if \(\S*light < 0f\)+ \{\s*return colour;\s*\}\s*let shown = \(scaleLight\([^;]*dither\(/,
    )
  })

  it('builds no measure pass of its own', () => {
    expect(build(false).compute).toBeUndefined()
  })

  it('is measured with one grade of its own per texel', () => {
    const wgsl = tgpu.resolve([build(true).compute as never], {
      names: 'strict',
    })
    expect(wgsl).toContain('fn gradeTexel(')
    expect(wgsl.match(/gradeTexel\(vec2i\(x, y\)/g)).toHaveLength(1)
    expect(wgsl).toContain('srgbToLinear')
  })
})

describe('the frame brightness pass', () => {
  it('finds the factor on the texels it measured, and records the light the frame shows at it', () => {
    const captured: Captured = { computes: [] }
    const root = mockRoot(captured)
    createRoot((dispose) => {
      createFrameBrightnessPass(root, scripted('off'))
      dispose()
    })
    const [limit, solve] = captured.computes!
    const limitWgsl = tgpu.resolve([limit as never], { names: 'strict' })
    expect(limitWgsl).toContain('fn limitFrame(')
    const solveWgsl = tgpu.resolve([solve as never], { names: 'strict' })
    expect(solveWgsl).toContain('fn nearerScale(')
    expect(solveWgsl).toMatch(/var<storage, read> texels\w*: array<vec3f>/)
    expect(solveWgsl).toMatch(
      /var<storage, read_write> frameLight\w*: FrameLight/,
    )
  })
})

describe('a canvas that has converged', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const encoder = {
    beginComputePass: () => ({ end: () => {} }),
  } as unknown as GPUCommandEncoder
  const step = { mode: 0, seconds: 1 / 60, range: 0.04, window: 0.5 }

  /** Long enough for a frame to be read back. */
  const STANDS = 60

  /** A canvas's limit on a colour pass of its own, which counts its reads. */
  function limited(captured: Captured, control: FrameBrightnessControl) {
    const root = mockRoot(captured)
    const read = vi.spyOn(root.fakeBuffer, 'read')
    return createRoot((dispose) => {
      const grading = createColorGradingPipeline(
        root,
        root.fakeBuffer,
        [256, 144],
        root.fakeBuffer,
        'bgra8unorm',
        drawModeToImplFn.light,
        undefined,
        root.fakeBuffer,
      )
      const pass = createFrameBrightnessPass(root, control)
      const record = () => {
        pass.record(encoder, INFO, grading)
      }
      return { pass, record, read, dispose }
    })
  }

  it('is told the light is held until the factor read back after a frame is 1', async () => {
    const captured: Captured = { scale: 0.9 }
    const control = scripted(step)
    const { pass, record, dispose } = limited(captured, control)
    /** Records a frame and leaves it standing. */
    const show = async () => {
      record()
      await vi.advanceTimersByTimeAsync(STANDS)
    }
    expect(pass.holding()).toBe(false)
    await show()
    expect(pass.holding()).toBe(true)
    // A held frame shows at the factor it has: nothing to read.
    control.next = 'hold'
    await show()
    expect(pass.holding()).toBe(true)
    captured.scale = 1
    control.next = step
    await show()
    expect(pass.holding()).toBe(false)
    captured.scale = 0.8
    await show()
    expect(pass.holding()).toBe(true)
    // A paused track rebases: presenting again would not let it go.
    control.next = { ...step, mode: 1 }
    await show()
    expect(pass.holding()).toBe(false)
    control.next = step
    await show()
    expect(pass.holding()).toBe(true)
    // Off is factor 1 at once.
    control.next = 'off'
    record()
    expect(pass.holding()).toBe(false)
    dispose()
  })

  it('reads nothing back while the music moves the picture', async () => {
    const { pass, record, read, dispose } = limited(
      { scale: 0.9 },
      scripted(step),
    )
    // 30 frames a second, each up to a refresh of a 60 Hz screen late.
    for (let frame = 0; frame < 60; frame++) {
      record()
      await vi.advanceTimersByTimeAsync(frame % 2 ? 50 : 17)
      expect(pass.holding()).toBe(false)
    }
    expect(read).not.toHaveBeenCalled()
    // One frame that comes too late is read, and the ones after it are not.
    record()
    await vi.advanceTimersByTimeAsync(STANDS)
    expect(pass.holding()).toBe(true)
    for (let frame = 0; frame < 60; frame++) {
      record()
      expect(pass.holding()).toBe(false)
      await vi.advanceTimersByTimeAsync(33)
    }
    expect(read).toHaveBeenCalledTimes(1)
    dispose()
  })

  it.each([60, 120, 165, 240])(
    'shows a held picture again some 15 times a second on a %i Hz screen',
    async (hz) => {
      const { pass, record, dispose } = limited({ scale: 0.9 }, scripted(step))
      record()
      await vi.advanceTimersByTimeAsync(100)
      let repeats = 0
      for (let frame = 0; frame < hz * 2; frame++) {
        if (pass.holding()) {
          record()
          repeats++
        }
        await vi.advanceTimersByTimeAsync(1000 / hz)
      }
      expect(repeats / 2).toBeGreaterThanOrEqual(14)
      expect(repeats / 2).toBeLessThanOrEqual(18)
      dispose()
    },
  )

  it('reads nothing once it is gone', async () => {
    const { record, read, dispose } = limited({ scale: 0.9 }, scripted(step))
    record()
    dispose()
    await vi.advanceTimersByTimeAsync(STANDS)
    expect(read).not.toHaveBeenCalled()
  })

  it('hears nothing from a read a newer frame overtook', async () => {
    const { pass, record, read, dispose } = limited(
      { scale: 0.9 },
      scripted(step),
    )
    let answer = (_light: { scale: number; light: number }) => {}
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    record()
    await vi.advanceTimersByTimeAsync(STANDS)
    expect(read).toHaveBeenCalledTimes(1)
    record()
    answer({ scale: 0.9, light: 0 })
    await vi.advanceTimersByTimeAsync(1)
    expect(pass.holding()).toBe(false)
    dispose()
  })
})

describe('a resize', () => {
  it('builds no new measure: one per draw mode serves every colour pass', () => {
    const captured: Captured = { computes: [] }
    const root = mockRoot(captured)
    const encoder = {
      beginComputePass: () => ({ end: () => {} }),
    } as unknown as GPUCommandEncoder
    const step = { mode: 0, seconds: 1 / 60, range: 0.04, window: 0.5 }
    createRoot((dispose) => {
      const grading = (drawMode: (typeof drawModeToImplFn)['light']) =>
        createColorGradingPipeline(
          root,
          root.fakeBuffer,
          [256, 144],
          root.fakeBuffer,
          'bgra8unorm',
          drawMode,
          undefined,
          root.fakeBuffer,
        )
      const pass = createFrameBrightnessPass(root, scripted(step))
      const built = captured.computes!.length
      pass.record(encoder, INFO, grading(drawModeToImplFn.light))
      // The window took a new size: a new colour pass, the same draw mode.
      pass.record(encoder, INFO, grading(drawModeToImplFn.light))
      expect(captured.computes!.length).toBe(built + 1)
      pass.record(encoder, INFO, grading(drawModeToImplFn.paint))
      expect(captured.computes!.length).toBe(built + 2)
      dispose()
    })
  })
})
