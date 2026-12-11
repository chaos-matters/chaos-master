// Helpers shared by the browser suites: finding the editor's first flame
// frame, reading what the probe recorded, and declaring metrics.

/** In the page: the largest canvas whose first frame the GPU finished. */
function mainCanvasFrame(minimumArea) {
  const canvases = globalThis.__bench?.canvases ?? []
  let best
  for (const canvas of canvases) {
    if (canvas.firstDoneMs === undefined) continue
    const area = canvas.width * canvas.height
    if (area >= minimumArea && (!best || area > best.width * best.height))
      best = canvas
  }
  return best ? { ...best } : undefined
}

export async function waitForMainFrame(page, viewport, timeoutMs) {
  const minimumArea = 0.25 * viewport.width * viewport.height
  const handle = await page.waitForFunction(mainCanvasFrame, minimumArea, {
    timeout: timeoutMs,
    polling: 50,
  })
  return handle.jsonValue()
}

export function cdpMetrics(raw) {
  return Object.fromEntries(raw.metrics.map(({ name, value }) => [name, value]))
}

/** Reads __bench without the WGSL sources (those are fetched separately). */
export function readBench() {
  const {
    codes: _codes,
    collectCompilationInfo: _collect,
    ...rest
  } = globalThis.__bench ?? {}
  return JSON.parse(JSON.stringify(rest))
}

export function readShaders(page) {
  return page.evaluate(async () => ({
    codes: globalThis.__bench?.codes ?? {},
    compilation: (await globalThis.__bench?.collectCompilationInfo?.()) ?? {},
  }))
}

// A metric is declared with its unit, the better direction and how far to
// trust it. `pacing` says what sets the number's floor:
//
// - gpu: GPU timestamp queries, not tied to the display.
// - queue: completion of submitted GPU work (Benchmark Lab); the Lab's
//   export driver awaits queue fences, not requestAnimationFrame.
// - raf: produced inside requestAnimationFrame callbacks, so quantized to
//   the display frame (16.7 ms at 60 Hz) and capped by its rate.
// - main: main-thread time; varies with CPU load and the CPU cap.
// - exact: counts and sizes that do not vary between runs of one build.
//
// A metric's `extract` takes one run's raw result and returns a number or
// undefined.

export function sum(values) {
  return values.reduce((total, value) => total + value, 0)
}

export function medianOf(values) {
  const xs = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
  if (xs.length === 0) return undefined
  const middle = (xs.length - 1) / 2
  return (xs[Math.floor(middle)] + xs[Math.ceil(middle)]) / 2
}

export function quantileOf(values, q) {
  const xs = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
  if (xs.length === 0) return undefined
  const position = (xs.length - 1) * q
  const low = Math.floor(position)
  return xs[low] + (xs[Math.ceil(position)] - xs[low]) * (position - low)
}

export function metric(id, label, unit, direction, pacing, extract, group) {
  return { id, label, unit, direction, pacing, extract, group }
}

/**
 * A metric shown for information only: the report gives its values, delta
 * and p but no verdict, and says `why` under "Information only".
 */
export function informationOnly(definition, why) {
  return { ...definition, info: why }
}
