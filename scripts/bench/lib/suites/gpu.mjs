// GPU suite: per-pass GPU time from the app's own timestamp queries (the
// perf build, read off the debug panel) and the frame cadence, at 1440p and 4K.
/* global performance, requestAnimationFrame, setTimeout, setInterval, clearInterval -- used only inside functions that run in the page */
import { newBenchContext } from '../browser.mjs'
import { medianOf, metric, quantileOf, waitForMainFrame } from './common.mjs'

const GPU_SIZES = [
  { id: '1440p', width: 2560, height: 1440 },
  { id: '4k', width: 3840, height: 2160 },
]
const GPU_SAMPLE_WINDOW_MS = 6000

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
    try {
      await page.goto(`${origin}/`, { waitUntil: 'load', timeout: 60_000 })
      let frame
      try {
        frame = await waitForMainFrame(page, viewport, 45_000)
      } catch {
        log(`    gpu ${size.id}: no flame frame`)
        out[size.id] = { ok: false }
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
      out[size.id] = {
        ok: sample.panel.some((entry) => entry.ifsMs !== undefined),
        canvas: { width: frame.width, height: frame.height },
        ...sample,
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
      return medianOf(
        sample.panel
          .map((entry) => entry[key])
          .filter((value) => value !== undefined && value > 0),
      )
    }
    out.push(
      metric(
        `gpu.${size}.ifsMs`,
        `GPU IFS pass, ${size}`,
        'ms',
        'lower-is-better',
        'gpu',
        panelMedian('ifsMs'),
      ),
      metric(
        `gpu.${size}.blurMs`,
        `GPU blur pass, ${size}`,
        'ms',
        'lower-is-better',
        'gpu',
        panelMedian('blurMs'),
      ),
      metric(
        `gpu.${size}.gradingMs`,
        `GPU grading pass, ${size}`,
        'ms',
        'lower-is-better',
        'gpu',
        panelMedian('gradingMs'),
      ),
      metric(
        `gpu.${size}.itersPerSec`,
        `Editor iterations per second, ${size}`,
        'points/s',
        'higher-is-better',
        'raf',
        panelMedian('itersPerSec'),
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
          return sample ? quantileOf(sample.rafIntervals, 0.95) : undefined
        },
      ),
    )
  }
  return out
}
