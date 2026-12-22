// Compile suite: the time the GPU process spends creating the editor's shader
// modules and pipelines. WebGPU's JavaScript calls return at once; Dawn does
// the work in the GPU process and records it in the gpu.dawn trace category,
// so this suite loads the editor once more with a Chrome trace running. It
// runs after the startup suite, in the same browser but a new page: Dawn
// compiles again for every page (measured: the same events and times on a
// second load), so the trace never slows the startup numbers.
import { newBenchContext } from '../browser.mjs'
import { metric, readBench, waitForMainFrame } from './common.mjs'

const VIEWPORT = { width: 1920, height: 1080 }
/** How long the trace keeps running after the first flame frame. */
const SETTLE_MS = 1000

/**
 * Dawn's trace events, by what they measure. The `calls` are counted; the time
 * is what the calls and their `work` cover on each thread, so an event nested
 * in another (an async pipeline compiled inside its API call) counts once.
 */
const DAWN_EVENTS = {
  shaderModules: { calls: /^DeviceBase::APICreateShaderModule$/ },
  pipelines: {
    calls: /^DeviceBase::APICreate(Render|Compute)Pipeline(Async)?$/,
    // An async pipeline may compile later, on a worker thread.
    work: /^Create(Render|Compute)PipelineAsyncTask::Run$/,
  },
  tint: { calls: /^tint::spirv::writer::Generate\(\)$/ },
}

/** Total length of the union of [start, end] intervals. */
export function coveredTime(intervals) {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  let total = 0
  let end = -Infinity
  for (const [start, stop] of sorted) {
    if (stop <= end) continue
    total += stop - Math.max(start, end)
    end = stop
  }
  return total
}

/** The matching calls of one kind, and their intervals per thread. */
function spansOf(events, kind) {
  let count = 0
  const threads = new Map()
  for (const event of events) {
    if (event.ph !== 'X') continue
    const isCall = kind.calls.test(event.name)
    if (!isCall && !kind.work?.test(event.name)) continue
    if (isCall) count += 1
    const thread = `${event.pid}:${event.tid}`
    if (!threads.has(thread)) threads.set(thread, [])
    threads.get(thread).push([event.ts, event.ts + (event.dur ?? 0)])
  }
  return { count, threads }
}

/** Count and time (ms) per kind of Dawn event in a Chrome trace. */
export function dawnTotals(trace) {
  const events = Array.isArray(trace) ? trace : (trace.traceEvents ?? [])
  const totals = {}
  for (const [key, kind] of Object.entries(DAWN_EVENTS)) {
    const { count, threads } = spansOf(events, kind)
    let micros = 0
    for (const intervals of threads.values()) micros += coveredTime(intervals)
    totals[key] = { count, ms: micros / 1000 }
  }
  return totals
}

export async function run({ browser, origin }) {
  const context = await newBenchContext(browser, { viewport: VIEWPORT })
  const page = await context.newPage()
  try {
    await browser.startTracing(page, { categories: ['gpu.dawn'] })
    let traceText
    let bench
    try {
      await page.goto(`${origin}/`, { waitUntil: 'load', timeout: 60_000 })
      await waitForMainFrame(page, VIEWPORT, 45_000)
      await page.waitForTimeout(SETTLE_MS)
      bench = await page.evaluate(readBench)
    } finally {
      traceText = (await browser.stopTracing()).toString()
    }
    const totals = dawnTotals(JSON.parse(traceText))
    // Only what the run checks need: the adapter and device errors.
    return {
      ok: totals.pipelines.count > 0,
      totals,
      bench: { adapters: bench.adapters, errors: bench.errors },
    }
  } finally {
    await context.close()
  }
}

export function metrics(runs) {
  if (!runs.some((run) => run.compile)) return []
  const total = (key, field) => (run) =>
    run.compile?.ok ? run.compile.totals[key][field] : undefined
  return [
    metric(
      'compile.pipelineMs',
      'Pipeline creation in the GPU process (Dawn)',
      'ms',
      'lower-is-better',
      'gpu-process',
      total('pipelines', 'ms'),
    ),
    metric(
      'compile.tintMs',
      'of which Tint SPIR-V generation',
      'ms',
      'lower-is-better',
      'gpu-process',
      total('tint', 'ms'),
    ),
    metric(
      'compile.shaderModuleMs',
      'Shader module creation in the GPU process (Dawn)',
      'ms',
      'lower-is-better',
      'gpu-process',
      total('shaderModules', 'ms'),
    ),
    metric(
      'compile.pipelines',
      'Pipeline creations in the Dawn trace',
      'count',
      'neutral',
      'exact',
      total('pipelines', 'count'),
    ),
  ]
}
