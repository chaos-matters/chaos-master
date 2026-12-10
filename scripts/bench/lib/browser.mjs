// Chrome for the benchmark: launch flags per mode, and the checks that decide
// whether a run may be reported at all (real GPU adapter, unthrottled rAF).
/* global requestAnimationFrame, setTimeout -- used only inside functions that run in the page */
import { installProbes } from './inject.mjs'

const WEBGPU_ARGS = [
  '--enable-unsafe-webgpu',
  '--ignore-gpu-blocklist',
  // Full-precision timestamp queries for the per-pass GPU timings.
  '--enable-webgpu-developer-features',
  // Every host but the local servers fails to resolve: no fonts, analytics
  // or API calls from the network add noise the code under test did not.
  // (Request interception would do the same but sends every request through
  // the runner, which slows exactly the startup being measured.)
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1, EXCLUDE localhost',
]

/**
 * Linux only: Chrome's WebGPU needs Vulkan turned on there, with ANGLE on
 * Vulkan too. Chrome keeps only the last --enable-features, so this one has
 * to carry Playwright's CDPScreenshotNewSurface as well. Without Vulkan,
 * headless WebGPU falls back to SwiftShader. Other platforms keep Chrome's
 * default backend (Metal, D3D12); the harness has been tested on Linux only.
 */
const LINUX_ARGS = [
  '--use-angle=vulkan',
  '--enable-features=Vulkan,CDPScreenshotNewSurface',
]

/**
 * Mesa, the usual Linux GPU driver, keeps compiled shaders on disk across
 * browser launches, so only the first run would pay the driver's compile.
 * Turned off, every run compiles its pipelines the way a first visit does
 * (Chrome's own GPU cache lives in the profile, which is new for every run).
 * Other drivers keep caches the harness cannot turn off.
 */
const MESA_ENV = { MESA_SHADER_CACHE_DISABLE: 'true' }

/** What the report says about the driver's shader cache on this platform. */
export function driverShaderCache(platform = process.platform) {
  return platform === 'linux'
    ? 'off for Mesa drivers (MESA_SHADER_CACHE_DISABLE=true)'
    : 'left on (only a Mesa cache can be turned off)'
}

/**
 * Launch options for one browser.
 * - headed: a normal Chrome window (the default). It runs at the display's
 *   refresh rate only while its workspace is on screen; hidden, it can drop
 *   to a lower rate (60 Hz in testing), which the runner detects per run.
 * - headless: no window, 60 Hz (agents).
 * - agent-window: headed, with a window class that a window rule can send to
 *   a hidden workspace (agents).
 * Playwright gives every launch its own temporary --user-data-dir, so no run
 * sees another run's caches or the user's own profile.
 */
export function launchOptions(mode, { platform = process.platform } = {}) {
  const linux = platform === 'linux'
  const args = [...WEBGPU_ARGS, ...(linux ? LINUX_ARGS : [])]
  const env = { ...process.env, ...(linux ? MESA_ENV : {}) }
  if (mode === 'agent-window') {
    // The class is what a window rule that matches this class acts on; the
    // desktop name is its second net (it sets the Wayland app id).
    args.push('--class=agent-browser')
    env.CHROME_DESKTOP = 'agent-browser.desktop'
  }
  return { channel: 'chrome', headless: mode === 'headless', args, env }
}

export async function newBenchContext(browser, { viewport }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    // A service worker would precache every asset in the background while
    // the startup is being timed.
    serviceWorkers: 'block',
  })
  await context.addInitScript(installProbes, {})
  return context
}

const SOFTWARE_ADAPTER =
  /swiftshader|llvmpipe|lavapipe|software|basic render|microsoft basic/i

/** Reasons the adapter disqualifies a run (empty when it is fine). */
export function adapterProblems(adapters, { allowFallback, expectAdapter }) {
  const problems = []
  const adapter = adapters?.find((candidate) => !candidate.none)
  if (!adapter) return ['no WebGPU adapter']
  const text = `${adapter.vendor} ${adapter.architecture} ${adapter.device} ${adapter.description}`
  if (!allowFallback && adapter.isFallbackAdapter)
    problems.push(`fallback adapter (${text.trim()})`)
  if (!allowFallback && SOFTWARE_ADAPTER.test(text))
    problems.push(`software adapter (${text.trim()})`)
  if (
    expectAdapter &&
    !text.toLowerCase().includes(expectAdapter.toLowerCase())
  ) {
    problems.push(
      `adapter "${text.trim()}" does not contain "${expectAdapter}"`,
    )
  }
  return problems
}

export function adapterName(adapters) {
  const adapter = adapters?.find((candidate) => !candidate.none)
  if (!adapter) return 'none'
  return [
    adapter.vendor,
    adapter.architecture,
    adapter.description || adapter.device,
  ]
    .filter(Boolean)
    .join(' / ')
}

/**
 * Measures the page's requestAnimationFrame rate over `frames` frames.
 * Runs in the page.
 */
export function measureRaf(frames) {
  return new Promise((resolve) => {
    const stamps = []
    const step = (timestamp) => {
      stamps.push(timestamp)
      if (stamps.length > frames) {
        const intervals = stamps
          .slice(1)
          .map((value, index) => value - stamps[index])
        const span = stamps.at(-1) - stamps[0]
        resolve({ hz: (intervals.length / span) * 1000, intervals })
        return
      }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    setTimeout(() => {
      const intervals = stamps
        .slice(1)
        .map((value, index) => value - stamps[index])
      const span = stamps.length > 1 ? stamps.at(-1) - stamps[0] : Infinity
      resolve({
        hz: intervals.length > 0 ? (intervals.length / span) * 1000 : 0,
        intervals,
        timedOut: true,
      })
    }, 5000)
  })
}
