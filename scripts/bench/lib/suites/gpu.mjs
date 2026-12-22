// GPU suite, at 1440p and 4K: the editor's canvas redraw rate and rAF jank,
// and the debug panel's per-pass GPU times and points per second (from the
// perf build), which are shown for information only (see PANEL_NOTE).
/* global performance, requestAnimationFrame, setTimeout, setInterval, clearInterval -- used only inside functions that run in the page */
import { newBenchContext } from '../browser.mjs'
import { median, quantile } from '../stats.mjs'
import { informationOnly, metric, readBench, waitForMainFrame, } from './common.mjs'

const GPU_SIZES = [
  { id: '1440p', width: 2560, height: 1440 },
  { id: '4k', width: 3840, height: 2160 },
]
const GPU_SAMPLE_WINDOW_MS = 6000

/**
 * What the debug panel's numbers are (packages/app/src/utils/
 * createTimestampQuery.ts, flame/renderStats.ts) and why they get no verdict.
 */
const PANEL_NOTE =
  "the editor's debug panel shows the mean GPU time of the last 5 timed frames, and the editor stops accumulating once the flame reaches its quality limit, so the panel soon holds one value for the rest of the sampling window (in testing it changed at most once, after the first sample) and reads 0, left out here, until 5 frames were timed. The IFS time covers the whole pass, whose iteration count the editor changes from frame to frame, so it is not the cost of a fixed amount of work. Points per second is the panel's rate over its last 100 updates, held the same way and shown to two significant digits."

/** In the page: the debug panel's numbers (ms IFS / Blur / Grading, Iters / sec). */
function readDebugPanel() {
  const text = document.body.innerText
  const number = (pattern) => {
    const match = pattern.exec(text)
    return match ? Number(match[1]) : undefined
  }
  const compact = /([\d.]+)\s*([KMBT]?)\s*Iters\s*\/\s*sec/.exec(text)
  const scale = { '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }
  return {
    ifsMs: number(/([\d.]+)\s*ms IFS/),
    blurMs: number(/([\d.]+)\s*ms Blur/),
    gradingMs: number(/([\d.]+)\s*ms Grading/),
    itersPerSec: compact ? Number(compact[1]) * scale[compact[2]] : undefined,
  }
}

/** In the page: rAF intervals and flame frames over a window. */
function sampleWindow({ windowMs, mainId }) {
  return new Promise((resolve) => {
    const panel = []
    const stamps = []
    const canvas = () =>
      globalThis.__bench.canvases.find((record) => record.id === mainId)
    const framesAtStart = canvas()?.frames ?? 0
    const startedAt = performance.now()
    const step = (timestamp) => {
      stamps.push(timestamp)
      if (performance.now() - startedAt < windowMs) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    const read = globalThis.__benchReadPanel
    const timer = setInterval(() => panel.push(read()), 250)
    setTimeout(() => {
      clearInterval(timer)
      const elapsed = performance.now() - startedAt
      resolve({
        panel,
        rafIntervals: stamps
          .slice(1)
          .map((value, index) => value - stamps[index]),
        flameFrames: (canvas()?.frames ?? 0) - framesAtStart,
        elapsedMs: elapsed,
      })
    }, windowMs + 50)
  })
}

/**
 * Per-pass GPU time from the app's own timestamp queries (the perf build),
 * read off the debug panel, plus the frame cadence, at 1440p and 4K.
 */
export async function run({ browser, origin, log }) {
  const out = {}
  for (const size of GPU_SIZES) {
    const viewport = { width: size.width, height: size.height }
    const context = await newBenchContext(browser, { viewport })
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', (error) =>
      pageErrors.push(String(error).slice(0, 300)),
    )
    try {
      await page.goto(`${origin}/`, { waitUntil: 'load', timeout: 60_000 })
      let frame
      try {
        frame = await waitForMainFrame(page, viewport, 45_000)
      } catch {
        log(`    gpu ${size.id}: no flame frame`)
        out[size.id] = { ok: false, pageErrors }
        continue
      }
      // The debug panel is hidden in production builds; Ctrl+M shows it.
      await page.keyboard.press('Control+KeyM')
      await page.evaluate(
        `globalThis.__benchReadPanel = ${readDebugPanel.toString()}`,
      )
      await page
        .waitForFunction(
          () => globalThis.__benchReadPanel().ifsMs !== undefined,
          null,
          { timeout: 5000 },
        )
        .catch(() => {})
      const sample = await page.evaluate(sampleWindow, {
        windowMs: GPU_SAMPLE_WINDOW_MS,
        mainId: frame.id,
      })
      const { errors } = await page.evaluate(readBench)
      out[size.id] = {
        ok: sample.panel.some((entry) => entry.ifsMs !== undefined),
        canvas: { width: frame.width, height: frame.height },
        ...sample,
        bench: { errors },
        pageErrors,
      }
    } finally {
      await context.close()
    }
  }
  return out
}

export function metrics(runs) {
  const sizes = new Set()
  for (const run of runs)
    for (const size of Object.keys(run.gpu ?? {})) sizes.add(size)
  const out = []
  for (const size of [...sizes]) {
    const ok = (run) => (run.gpu?.[size]?.ok ? run.gpu[size] : undefined)
    const panelMedian = (key) => (run) => {
      const sample = ok(run)
      if (!sample) return undefined
      return median(
        sample.panel
          .map((entry) => entry[key])
          .filter((value) => value !== undefined && value > 0),
      )
    }
    const panelMetric = (key, label, unit, direction, pacing) =>
      informationOnly(
        metric(
          `gpu.${size}.${key}`,
          `Debug panel: ${label}, ${size}`,
          unit,
          direction,
          pacing,
          panelMedian(key),
        ),
        PANEL_NOTE,
      )
    out.push(
      panelMetric(
        'ifsMs',
        'IFS pass, mean of last 5 frames',
        'ms',
        'lower-is-better',
        'gpu',
      ),
      panelMetric(
        'blurMs',
        'blur pass, mean of last 5 frames',
        'ms',
        'lower-is-better',
        'gpu',
      ),
      panelMetric(
        'gradingMs',
        'grading pass, mean of last 5 frames',
        'ms',
        'lower-is-better',
        'gpu',
      ),
      panelMetric(
        'itersPerSec',
        'points per second before it stopped',
        'points/s',
        'higher-is-better',
        'raf',
      ),
      // How often the editor redrew its canvas. It redraws on its own
      // schedule, not every display frame, so this describes the app's
      // pacing rather than a frame rate to maximise.
      metric(
        `gpu.${size}.canvasRedraws`,
        `Main canvas redraws per second, ${size}`,
        'count',
        'neutral',
        'raf',
        (run) => {
          const sample = ok(run)
          return sample
            ? sample.flameFrames / (sample.elapsedMs / 1000)
            : undefined
        },
      ),
      metric(
        `gpu.${size}.frameP95`,
        `rAF interval p95 (main-thread jank), ${size}`,
        'ms',
        'lower-is-better',
        'raf',
        (run) => {
          const sample = ok(run)
          return sample ? quantile(sample.rafIntervals, 0.95) : undefined
        },
      ),
    )
  }
  return out
}
