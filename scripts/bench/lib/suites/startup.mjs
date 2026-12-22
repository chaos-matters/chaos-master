// Startup suite: navigation to the editor's first flame frame, the WebGPU
// setup that led to it, and the main-thread and heap cost of the first seconds.
/* global performance -- used only inside functions that run in the page */
import { measureRaf, newBenchContext } from '../browser.mjs'
import { cdpMetrics, informationOnly, metric, readBench, readShaders, sum, waitForMainFrame, } from './common.mjs'

const STARTUP_VIEWPORT = { width: 1920, height: 1080 }
/** How long after the first flame frame the startup window closes. */
const STARTUP_WINDOW_AFTER_FIRST_FRAME_MS = 3000

/**
 * Startup: navigation to the editor's first flame frame, the WebGPU setup
 * that led to it, and the main-thread and heap cost of the first seconds.
 */
export async function run({ browser, origin, log }) {
  const context = await newBenchContext(browser, { viewport: STARTUP_VIEWPORT })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)))
  try {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
    await page.goto(`${origin}/`, { waitUntil: 'load', timeout: 60_000 })
    let firstFrame
    try {
      firstFrame = await waitForMainFrame(page, STARTUP_VIEWPORT, 45_000)
    } catch {
      firstFrame = undefined
      log('    startup: no flame frame within 45 s')
    }
    const atFirstFrame = cdpMetrics(await cdp.send('Performance.getMetrics'))
    const windowEnd =
      (firstFrame?.firstDoneMs ?? 0) + STARTUP_WINDOW_AFTER_FIRST_FRAME_MS
    await page.waitForFunction((end) => performance.now() >= end, windowEnd, {
      timeout: 60_000,
      polling: 100,
    })
    const atWindowEnd = cdpMetrics(await cdp.send('Performance.getMetrics'))
    const raf = await page.evaluate(measureRaf, 120)
    const navigation = await page.evaluate(() => {
      const entry = performance.getEntriesByType('navigation')[0]
      return entry
        ? {
            responseEndMs: entry.responseEnd,
            domContentLoadedMs: entry.domContentLoadedEventEnd,
            loadMs: entry.loadEventEnd,
            transferBytes: entry.transferSize,
          }
        : {}
    })
    const resources = await page.evaluate(() =>
      performance.getEntriesByType('resource').reduce(
        (total, entry) => ({
          count: total.count + 1,
          bytes: total.bytes + (entry.encodedBodySize || 0),
        }),
        { count: 0, bytes: 0 },
      ),
    )
    const bench = await page.evaluate(readBench)
    const shaders = await readShaders(page)
    return {
      ok: firstFrame !== undefined,
      firstFrame,
      windowEndMs: windowEnd,
      navigation,
      resources,
      cdp: { atFirstFrame, atWindowEnd },
      raf: { hz: raf.hz, intervals: raf.intervals },
      bench,
      shaders,
      pageErrors,
    }
  } finally {
    await context.close()
  }
}

const startup = (run) => (run.startup?.ok ? run.startup : undefined)

/** Why the long-task rows get no verdict. */
const LONG_TASK_NOTE =
  'the Long Tasks API reports only tasks over 50 ms, so a task of 49 ms counts as nothing and one of 51 ms as 51 ms: one task crossing the line moves the count by one and the total by 50 ms or more. "Main-thread task time to first frame" has no such threshold.'

/** The first pipeline labelled IFS: the editor's flame pass. */
const ifsPipeline = (run) =>
  startup(run)?.bench?.pipelines?.find((pipeline) =>
    pipeline.label?.startsWith('IFS'),
  )

/** When any canvas but the editor's main one first submitted a frame. */
const firstOtherCanvasFrameMs = (run) => {
  const s = startup(run)
  if (!s?.firstFrame) return undefined
  const times = (s.bench?.canvases ?? [])
    .filter(
      (canvas) =>
        canvas.id !== s.firstFrame.id && canvas.firstSubmitMs !== undefined,
    )
    .map((canvas) => canvas.firstSubmitMs)
  return times.length > 0 ? Math.min(...times) : undefined
}

/** The long tasks that started before the startup window closed. */
const longTasksInWindow = (run) => {
  const s = startup(run)
  return s
    ? s.bench.longTasks.filter((task) => task.startMs <= s.windowEndMs)
    : undefined
}

const STARTUP_METRICS = [
  metric(
    'startup.firstFrame',
    'Navigation to first flame frame done on GPU',
    'ms',
    'lower-is-better',
    'raf',
    (run) => startup(run)?.firstFrame?.firstDoneMs,
  ),
  metric(
    'startup.firstSubmit',
    'Navigation to first flame frame submitted',
    'ms',
    'lower-is-better',
    'raf',
    (run) => startup(run)?.firstFrame?.firstSubmitMs,
  ),
  metric(
    'startup.firstFrameGpuWait',
    'First frame: submitted to done on GPU (includes compiling)',
    'ms',
    'lower-is-better',
    'queue',
    (run) => {
      const frame = startup(run)?.firstFrame
      return frame ? frame.firstDoneMs - frame.firstSubmitMs : undefined
    },
  ),
  // The editor creates its IFS pipeline once its canvas has a size; the
  // smaller canvases on the page draw before that. The gap is how long the
  // editor waited for its size.
  metric(
    'startup.ifsPipelineAt',
    'Navigation to first IFS pipeline created',
    'ms',
    'lower-is-better',
    'raf',
    (run) => ifsPipeline(run)?.atMs,
  ),
  metric(
    'startup.smallFrameToIfsPipeline',
    'First smaller canvas frame to first IFS pipeline',
    'ms',
    'lower-is-better',
    'raf',
    (run) => {
      const created = ifsPipeline(run)?.atMs
      const other = firstOtherCanvasFrameMs(run)
      return created === undefined || other === undefined
        ? undefined
        : created - other
    },
  ),
  metric(
    'startup.fcp',
    'First contentful paint',
    'ms',
    'lower-is-better',
    'raf',
    (run) => startup(run)?.bench?.paints?.['first-contentful-paint'],
  ),
  metric(
    'startup.domContentLoaded',
    'DOMContentLoaded',
    'ms',
    'lower-is-better',
    'main',
    (run) => startup(run)?.navigation?.domContentLoadedMs,
  ),
  metric(
    'startup.firstDevice',
    'Navigation to GPU adapter',
    'ms',
    'lower-is-better',
    'main',
    (run) => startup(run)?.bench?.adapters?.[0]?.atMs,
  ),
  metric(
    'startup.shaderModules',
    'Shader modules created',
    'count',
    'lower-is-better',
    'exact',
    (run) => startup(run)?.bench?.modules?.length,
  ),
  metric(
    'startup.pipelines',
    'Pipelines created',
    'count',
    'lower-is-better',
    'exact',
    (run) => startup(run)?.bench?.pipelines?.length,
  ),
  metric(
    'startup.shaderModuleCallMs',
    'createShaderModule JS time',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const modules = startup(run)?.bench?.modules
      return modules ? sum(modules.map((module) => module.ms)) : undefined
    },
  ),
  metric(
    'startup.pipelineCallMs',
    'create*Pipeline JS time (sync)',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const pipelines = startup(run)?.bench?.pipelines
      return pipelines
        ? sum(
            pipelines
              .filter((pipeline) => !pipeline.async)
              .map((pipeline) => pipeline.ms),
          )
        : undefined
    },
  ),
  metric(
    'startup.asyncPipelineMs',
    'create*PipelineAsync time to resolve',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const pipelines = startup(run)?.bench?.pipelines?.filter(
        (pipeline) => pipeline.async,
      )
      if (!pipelines || pipelines.length === 0) return undefined
      return sum(pipelines.map((pipeline) => pipeline.ms ?? 0))
    },
  ),
  metric(
    'startup.scriptToFirstFrameMs',
    'Script time to first frame',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const value = startup(run)?.cdp?.atFirstFrame?.ScriptDuration
      return value === undefined ? undefined : value * 1000
    },
  ),
  metric(
    'startup.taskToFirstFrameMs',
    'Main-thread task time to first frame',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const value = startup(run)?.cdp?.atFirstFrame?.TaskDuration
      return value === undefined ? undefined : value * 1000
    },
  ),
  metric(
    'startup.scriptMs',
    'Script time, nav to first frame + 3 s',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const value = startup(run)?.cdp?.atWindowEnd?.ScriptDuration
      return value === undefined ? undefined : value * 1000
    },
  ),
  metric(
    'startup.taskMs',
    'Main-thread task time, same window',
    'ms',
    'lower-is-better',
    'main',
    (run) => {
      const value = startup(run)?.cdp?.atWindowEnd?.TaskDuration
      return value === undefined ? undefined : value * 1000
    },
  ),
  informationOnly(
    metric(
      'startup.longTaskMs',
      'Long tasks (>50 ms), total',
      'ms',
      'lower-is-better',
      'main',
      (run) => {
        const tasks = longTasksInWindow(run)
        return tasks ? sum(tasks.map((task) => task.ms)) : undefined
      },
    ),
    LONG_TASK_NOTE,
  ),
  informationOnly(
    metric(
      'startup.longTasks',
      'Long tasks (>50 ms), count',
      'count',
      'lower-is-better',
      'main',
      (run) => longTasksInWindow(run)?.length,
    ),
    LONG_TASK_NOTE,
  ),
  metric(
    'startup.heapUsed',
    'JS heap used at window end',
    'bytes',
    'lower-is-better',
    'main',
    (run) => startup(run)?.cdp?.atWindowEnd?.JSHeapUsedSize,
  ),
  metric(
    'startup.rafHz',
    'rAF rate while rendering',
    'Hz',
    'neutral',
    'raf',
    (run) => startup(run)?.raf?.hz,
  ),
]

export function metrics() {
  return STARTUP_METRICS
}
