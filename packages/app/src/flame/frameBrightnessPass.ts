// The frame brightness limit on the GPU, all in the frame it limits, nothing
// read back to limit it: the pass that measures a frame on a grid with the
// colour pass's own grading (flame/colorGrading.ts), the one that asks the
// window of frames shown what light this one must show, and the one that
// finds the factor on the light that shows it, which the colour pass then
// scales by. Only that factor is read back, and only from a frame the music
// left standing: a picture that stands still is shown again until its light
// is let go. The limit's own rules are comfort/frameBrightness.ts.
import { srgbToLinear } from '@typegpu/color'
import { onCleanup } from 'solid-js'
import { tgpu } from 'typegpu'
import { arrayOf, atomic, builtin, f32, i32, u32, vec2f, vec2i, vec3f, } from 'typegpu/data'
import { atomicAdd, atomicLoad, atomicStore, div, min, mul, saturate, select, workgroupBarrier, } from 'typegpu/std'
import { emptyFrameHistory, FRAME_GRID, FRAME_STEP, FrameHistory, FrameLight, FrameStep, limitFrame, luminance, nearerScale, SCALE_STEPS, UNLIMITED, } from '@/comfort/frameBrightness'
import { colorGradingLayout } from './colorGrading'
import type { TgpuRoot } from 'typegpu'
import type { createColorGradingPipeline, FrameLightBuffer, } from './colorGrading'
import type { FrameBrightnessControl, FrameDrawInfo, } from '@/comfort/frameBrightnessControl'

type ColorGradingPipeline = ReturnType<typeof createColorGradingPipeline>

const SAMPLES = FRAME_GRID.columns * FRAME_GRID.rows

/**
 * How long a frame stands before its factor is read back. The music moves the
 * picture 30 times a second (utils/useAudioReactive.ts): its next frame comes
 * first, one refresh of a 60 Hz screen late or not, so only a skipped one
 * leaves a frame to read. A held picture is shown again after each read, some
 * 15 times a second and not at the screen's rate, as each time blurs, measures
 * and grades the whole canvas.
 */
const STANDS_MS = 58

/** Sums over a workgroup's threads, in fixed point: the whole grid at full light fits 32 bits. */
const FIXED_POINT = 65536
const sums = tgpu.workgroupVar(arrayOf(atomic(u32), 2))

const measureLayout = tgpu.bindGroupLayout({
  /** Each grid texel's linear light. */
  texels: { storage: arrayOf(vec3f), access: 'mutable' },
  /** Each grid row's sum of luminance. */
  rows: { storage: arrayOf(f32), access: 'mutable' },
})

function createMeasureBuffers(root: TgpuRoot) {
  return {
    texels: root.createBuffer(arrayOf(vec3f, SAMPLES)).$usage('storage'),
    rows: root.createBuffer(arrayOf(f32, FRAME_GRID.rows)).$usage('storage'),
  }
}
type MeasureBuffers = ReturnType<typeof createMeasureBuffers>

/*
 * The measure pass of one colour pass: one workgroup per row of a fixed grid,
 * one thread per column, so its cost does not grow with the canvas. Each
 * thread grades its texel once, with the colour pass's own function, and
 * decodes it to linear light.
 */
export function createFrameMeasure(
  root: TgpuRoot,
  grading: ColorGradingPipeline,
  buffers: MeasureBuffers,
) {
  const gradeTexel = grading.gradeTexel
  const measure = tgpu.computeFn({
    workgroupSize: [FRAME_GRID.columns],
    in: {
      column: builtin.localInvocationIndex,
      row: builtin.workgroupId,
    },
  })(({ column, row }) => {
    'use gpu'
    const size = colorGradingLayout.$.textureSize
    const x = i32(((f32(column) + 0.5) * f32(size.x)) / FRAME_GRID.columns)
    const y = i32(((f32(row.x) + 0.5) * f32(size.y)) / FRAME_GRID.rows)
    const uv = vec2f(
      ((f32(x) + 0.5) / f32(size.x)) * 2 - 1,
      1 - ((f32(y) + 0.5) / f32(size.y)) * 2,
    )
    const light = srgbToLinear(saturate(gradeTexel(vec2i(x, y), uv).xyz))
    measureLayout.$.texels[row.x * FRAME_GRID.columns + column] = vec3f(light)
    atomicAdd(sums.$[0]!, u32(luminance(light) * FIXED_POINT))
    workgroupBarrier()
    if (column === u32(0)) {
      measureLayout.$.rows[row.x] = f32(atomicLoad(sums.$[0]!)) / FIXED_POINT
    }
  })
  return root
    .createComputePipeline({ compute: measure })
    .with(root.createBindGroup(measureLayout, buffers))
}

const limitLayout = tgpu.bindGroupLayout({
  rows: { storage: arrayOf(f32), access: 'readonly' },
  history: { storage: FrameHistory, access: 'mutable' },
  step: { uniform: FrameStep },
  frameLight: { storage: FrameLight, access: 'readonly' },
})

/** Asks the window what light the measured frame must show, the frame shown last joining it. */
const limitEntry = tgpu.computeFn({ workgroupSize: [1] })(() => {
  'use gpu'
  let light = f32(0)
  for (let row = 0; row < FRAME_GRID.rows; row++) {
    light += limitLayout.$.rows[row]!
  }
  limitLayout.$.history = FrameHistory(
    limitFrame(
      limitLayout.$.history,
      limitLayout.$.frameLight,
      light / SAMPLES,
      limitLayout.$.step,
    ),
  )
})

const solveLayout = tgpu.bindGroupLayout({
  texels: { storage: arrayOf(vec3f), access: 'readonly' },
  history: { storage: FrameHistory, access: 'readonly' },
  frameLight: { storage: FrameLight, access: 'mutable' },
})

/**
 * The grid's mean luminance at factor `scale`, clipped at white, and how fast
 * the factor moves it there. Every thread sums its column and gets the whole
 * grid's.
 */
const readGrid = tgpu.fn(
  [u32, f32],
  vec2f,
)((column, scale) => {
  'use gpu'
  let light = f32(0)
  let slope = f32(0)
  for (let row = u32(0); row < FRAME_GRID.rows; row++) {
    const texel = solveLayout.$.texels[row * FRAME_GRID.columns + column]!
    const scaled = mul(texel, scale)
    const moving = vec3f(
      select(f32(0), texel.x, scaled.x < 1),
      select(f32(0), texel.y, scaled.y < 1),
      select(f32(0), texel.z, scaled.z < 1),
    )
    light += luminance(min(scaled, vec3f(1)))
    slope += luminance(moving)
  }
  atomicAdd(sums.$[0]!, u32(light * FIXED_POINT))
  atomicAdd(sums.$[1]!, u32(slope * FIXED_POINT))
  workgroupBarrier()
  const whole = vec2f(f32(atomicLoad(sums.$[0]!)), f32(atomicLoad(sums.$[1]!)))
  workgroupBarrier()
  if (column === u32(0)) {
    atomicStore(sums.$[0]!, 0)
    atomicStore(sums.$[1]!, 0)
  }
  workgroupBarrier()
  return div(whole, FIXED_POINT * SAMPLES)
})

/**
 * Finds the factor that shows the light the window asked for, and writes it
 * with the light the frame shows at it: one workgroup, a thread per column of
 * the grid. The threads read the same light at every step, so they all take
 * the same one.
 */
const solveEntry = tgpu.computeFn({
  workgroupSize: [FRAME_GRID.columns],
  in: { column: builtin.localInvocationIndex },
})(({ column }) => {
  'use gpu'
  const aim = solveLayout.$.history.aim
  let scale = solveLayout.$.history.scale
  for (let i = 0; i < SCALE_STEPS; i++) {
    const at = readGrid(column, scale)
    scale = nearerScale(aim, scale, at.x, at.y)
  }
  const shown = readGrid(column, scale)
  if (column === u32(0)) {
    solveLayout.$.frameLight = FrameLight({ scale, light: shown.x })
  }
})

export type FrameBrightnessPass = {
  /** What the colour pass shows the frame at. */
  frameLight: FrameLightBuffer
  /**
   * Records what the canvas's control wants of this frame before the colour
   * pass that shows it, measured with `grading`'s own colours. Off records
   * nothing and takes the limit off the colour pass, once.
   */
  record(
    encoder: GPUCommandEncoder,
    info: FrameDrawInfo,
    grading: ColorGradingPipeline,
    timestampWrites?: GPUComputePassTimestampWrites,
  ): void
  /** Has the limit run since it was last off? */
  running(): boolean
  /**
   * Is the light held on a frame the music left standing, where showing it
   * again lets it go: was the factor read back from it anything but 1? A
   * canvas that has converged presents again each time it is, so a still
   * picture lets the light go. A rebase keeps the factor, so a paused track
   * is not held.
   */
  holding(): boolean
}

/** The limit of one canvas, which `control` steps: its window is that canvas's own frames. */
export function createFrameBrightnessPass(
  root: TgpuRoot,
  control: FrameBrightnessControl,
): FrameBrightnessPass {
  const history = root
    .createBuffer(FrameHistory, emptyFrameHistory())
    .$usage('storage')
  const frameLight = root.createBuffer(FrameLight, UNLIMITED).$usage('storage')
  const buffers = createMeasureBuffers(root)
  const step = root.createBuffer(FrameStep).$usage('uniform')
  const limit = root.createComputePipeline({ compute: limitEntry }).with(
    root.createBindGroup(limitLayout, {
      rows: buffers.rows,
      history,
      step,
      frameLight,
    }),
  )
  const solve = root.createComputePipeline({ compute: solveEntry }).with(
    root.createBindGroup(solveLayout, {
      texels: buffers.texels,
      history,
      frameLight,
    }),
  )
  // One measure per draw mode, built on its first frame: a canvas the music
  // never drives compiles none, and a resize, which builds a new colour pass,
  // builds no new measure. The grading reads all it reads through the colour
  // pass's layout, so it measures any colour pass of its mode, given that
  // pass's bind group.
  const measures = new Map<
    ColorGradingPipeline['drawMode'],
    ReturnType<typeof createFrameMeasure>
  >()
  onCleanup(() => {
    history.destroy()
    frameLight.destroy()
    buffers.texels.destroy()
    buffers.rows.destroy()
    step.destroy()
  })

  let running = false
  let held = false
  let standing: ReturnType<typeof setTimeout> | undefined
  // Counts the frames shown, so a read that a newer frame overtook says nothing.
  let frame = 0
  const readBack = () => {
    const read = frame
    void frameLight
      .read()
      .then(({ scale }) => {
        if (read === frame) held = scale !== 1
      })
      .catch(() => {})
  }
  onCleanup(() => {
    clearTimeout(standing)
  })
  return {
    frameLight,
    running: () => running,
    holding: () => held,
    record(encoder, info, grading, timestampWrites) {
      const draw = control.draw(info)
      if (draw === 'hold') return
      clearTimeout(standing)
      held = false
      frame++
      if (draw === 'off') {
        if (running) frameLight.write(UNLIMITED)
        running = false
        return
      }
      running = true
      step.write(draw)
      let measure = measures.get(grading.drawMode)
      if (!measure) {
        measure = createFrameMeasure(root, grading, buffers)
        measures.set(grading.drawMode, measure)
      }
      const pass = encoder.beginComputePass(
        timestampWrites ? { timestampWrites } : {},
      )
      measure
        .with(grading.bindGroup)
        .with(pass)
        .dispatchWorkgroups(FRAME_GRID.rows)
      limit.with(pass).dispatchWorkgroups(1)
      solve.with(pass).dispatchWorkgroups(1)
      pass.end()
      if (draw.mode === FRAME_STEP.limit) {
        standing = setTimeout(readBack, STANDS_MS)
      }
    },
  }
}
