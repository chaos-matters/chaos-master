import { createEffect, on, untrack } from 'solid-js'
import { viewTransitionsSettled as defaultViewTransitionsSettled } from '@/lib/viewTransition'
import { createAnimationFrame } from '@/utils/createAnimationFrame'
import { isAppleWebKit as defaultIsAppleWebKit } from '@/utils/platform'
import type { InteractiveRenderDriver, InteractiveRenderDriverOptions, } from './renderDriverTypes'

/**
 * Interactive render driver driven by requestAnimationFrame (rAF).
 *
 * Owns:
 * - The primary convergence loop throttled by props.renderInterval.
 * - The Apple WebKit present pump (re-presenting canvas to avoid stale swapchain buffers).
 * - Automatic redraw request when the render interval drops from Infinity back to finite.
 * - One present after each view transition ends.
 * - Nothing at all while a page covers the canvas (`covered`).
 *
 * Render interval Infinity parks the loop, but each `redraw()` still draws one
 * tick: a canvas behind a dialog shows through its backdrop, so a change made
 * from the dialog has to reach it, and a preview parked by its compute gate
 * draws its change the same way. A covered canvas shows nothing, so there the
 * loop stops entirely, and the first frame after the page goes is drawn from
 * the flame as it is then.
 */
export function createInteractiveRenderDriver(
  options: InteractiveRenderDriverOptions,
): InteractiveRenderDriver {
  const isWebKit = options.isAppleWebKit ?? defaultIsAppleWebKit
  const covered = () => options.covered?.() ?? false
  const transitionsSettled =
    options.viewTransitionsSettled ?? defaultViewTransitionsSettled

  // Set when a view transition ends; the next tick presents if it did not.
  let presentAfterTransition = false

  const rafLoop = createAnimationFrame(
    (frameId) => {
      const tick = options.renderTick(frameId)
      if (!presentAfterTransition) return
      presentAfterTransition = false
      if (tick.presented) return
      if (options.hasAccumulatedPoints && !options.hasAccumulatedPoints()) {
        return
      }
      options.presentToCanvas()
    },
    () => (options.continueRendering() ? options.renderInterval() : Infinity),
    () => options.latestQueueFence?.() ?? Promise.resolve(),
    // Tear the rAF loop down entirely when an export takes over OR when the
    // device is lost. The `!gpuReady()` read is reactive, so a device loss
    // disposes every preview's loop on the spot (no more requestAnimationFrame,
    // no more onSubmittedWorkDone holds against a dead queue).
    () => options.exportDriverActive() || !options.gpuReady() || covered(),
  )

  // Present pump (Apple WebKit only): a WebGPU canvas that isn't drawn every
  // frame shows stale swapchain buffers. The interactive loop above only
  // presents when an IFS batch completes — on a slow GPU that can be
  // 100-200ms apart during a load, long enough for WebKit to flash the
  // previous flame between presents. Re-present the current image every frame
  // while the flame is still accumulating so no gap is ever visible.
  createAnimationFrame(
    () => {
      if (!options.gpuReady() || options.exportDriverActive()) return
      // Skip the pre-first-present window (no accumulation yet - avoid black flash)
      // and stop once quality is reached.
      if (
        (options.hasAccumulatedPoints && !options.hasAccumulatedPoints()) ||
        !options.continueRendering()
      ) {
        return
      }
      options.presentToCanvas()
    },
    0,
    undefined,
    () =>
      !isWebKit() ||
      covered() ||
      options.exportDriverActive() ||
      !options.gpuReady() ||
      !Number.isFinite(options.renderInterval()) ||
      !(options.isExportRenderer?.() ?? false),
  )

  // A view transition on Apple WebKit snapshots the page on every frame, and
  // each snapshot presents this canvas's swap chain without choosing what it
  // displays (GPUCanvasContextCocoa::surfaceBufferToImageBuffer, Safari 26 and
  // iOS 26), which left an idle canvas on an old buffer: the previous flame.
  // lib/viewTransition runs none there. Should one run anyway, on an engine
  // that presents that way without being recognised as Apple WebKit, present
  // the current image once on the tick after it ends. Elsewhere that shows
  // the same image again.
  createEffect(
    on(
      transitionsSettled,
      () => {
        presentAfterTransition = true
        rafLoop.redraw()
      },
      { defer: true },
    ),
  )

  // When the render interval drops from Infinity (modal closed) back to a
  // finite rate, force an immediate redraw so the first frame appears without
  // waiting for the next rAF delta-time check. A page that stops covering the
  // canvas resumes it the same way, at Infinity too: Home closed over an open
  // dialog leaves the canvas parked but on show again, with whatever changed
  // under Home still to draw.
  let renderIntervalWasFinite = untrack(() =>
    Number.isFinite(options.renderInterval()),
  )
  let wasCovered = untrack(covered)
  createEffect(() => {
    const finite = Number.isFinite(options.renderInterval())
    const nowCovered = covered()
    const resumedFromStall =
      (finite && !renderIntervalWasFinite) || (wasCovered && !nowCovered)
    renderIntervalWasFinite = finite
    wasCovered = nowCovered
    if (resumedFromStall) {
      options.onStallResumed?.()
      rafLoop.redraw()
    }
  })

  return {
    redraw: () => {
      rafLoop.redraw()
    },
  }
}
