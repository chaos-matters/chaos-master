#!/usr/bin/env node
// Before/after performance benchmark of the app (pnpm bench --help).
//
// Builds each side for production with the same environment (lib/build.mjs),
// serves each build on its own port (lib/serve.mjs, one child process per
// build, stopped by PID), and drives Chrome through the suites
// (lib/suites/), alternating A B, B A, ... with a fresh browser per run.
// Writes report.json, report.md and the captured WGSL to the output folder
// and prints the comparison table. Everything stops at --deadline-min
// (default 120 minutes): the browser, the servers and any build step.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { clearTimeout, setTimeout } from 'node:timers'
import { fileURLToPath } from 'node:url'
import { browserModeProblem, HELP, parseArgs, runSchedule, } from './lib/args.mjs'
import { adapterName, adapterProblems, driverShaderCache, launchOptions, measureRaf, newBenchContext, } from './lib/browser.mjs'
import { buildRef, dropSource, resolveSide } from './lib/build.mjs'
import { measureBundle } from './lib/bundle.mjs'
import { metricsFor } from './lib/metrics.mjs'
import { analyze, bundleRows, consoleTable, floorPlan, floorWarning, legacyNoiseApplies, markdownReport, MIN_RUNS_AT_RATE, noiseFromRows, noiseKey, RATE_TOLERANCE, splitByRate, } from './lib/report.mjs'
import { median } from './lib/stats.mjs'
import { BROWSER_SUITES } from './lib/suites/index.mjs'
import { formatTable } from './lib/table.mjs'
import { collectShaders, writeShaderReport } from './lib/wgslReport.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..', '..')

let options
try {
  options = parseArgs(process.argv.slice(2))
} catch (error) {
  console.error(`bench: ${error.message}`)
  process.exit(2)
}
if (options.help) {
  console.log(HELP)
  process.exit(0)
}
const modeProblem = options.suites.some((suite) => suite !== 'bundle')
  ? browserModeProblem(options, {
      stdinIsTTY: process.stdin.isTTY,
      env: process.env,
    })
  : undefined
if (modeProblem) {
  console.error(`bench: ${modeProblem}`)
  process.exit(2)
}

const startedAt = new Date()
const stamp = startedAt.toISOString().replace(/[:]/g, '-').replace(/\..*/, '')
const outDir = resolve(options.out ?? join(REPO_ROOT, 'bench-out', stamp))
const cacheDir = resolve(
  options.cacheDir ?? join(homedir(), '.cache', 'lumen-bench'),
)
mkdirSync(outDir, { recursive: true })
const logLines = []
const log = (line) => {
  logLines.push(line)
  console.log(line)
}

// Everything that must be stopped on any exit path.
const servers = []
let browser
let stopping = false

function portIsFree(port) {
  return new Promise((resolvePort) => {
    const socket = createConnection({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolvePort(false)
    })
    socket.once('error', () => {
      resolvePort(true)
    })
  })
}

async function startServer(dist, port) {
  if (!(await portIsFree(port))) {
    throw new Error(`port ${port} is in use; pick other ports with --port-base`)
  }
  const child = spawn(
    process.execPath,
    [join(HERE, 'lib', 'serve.mjs'), dist, String(port)],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )
  const server = { port, pid: child.pid, child, dist }
  servers.push(server)
  await new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => {
      rejectReady(new Error(`server on ${port} did not start`))
    }, 10_000)
    child.stdout.on('data', (data) => {
      if (String(data).includes(`READY ${port}`)) {
        clearTimeout(timer)
        resolveReady()
      }
    })
    child.stderr.on('data', (data) => {
      log(`  server ${port}: ${String(data).trim()}`)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      rejectReady(new Error(`server on ${port} exited with ${code}`))
    })
  })
  return `http://127.0.0.1:${port}`
}

async function stopServers() {
  for (const server of servers.splice(0)) {
    if (server.child.exitCode === null && server.child.signalCode === null) {
      process.kill(server.pid, 'SIGTERM')
      await new Promise((resolveExit) => {
        const timer = setTimeout(() => {
          if (server.child.exitCode === null)
            process.kill(server.pid, 'SIGKILL')
          resolveExit()
        }, 3000)
        server.child.once('exit', () => {
          clearTimeout(timer)
          resolveExit()
        })
      })
    }
    if (!(await portIsFree(server.port)))
      log(
        `  warning: port ${server.port} still answers after stopping PID ${server.pid}`,
      )
  }
}

async function shutdown(code, reason) {
  if (stopping) return
  stopping = true
  if (reason) log(`bench: stopping (${reason})`)
  try {
    await browser?.close()
  } catch {
    // The browser may already be gone.
  }
  await stopServers()
  process.exit(code)
}

process.on('SIGINT', () => void shutdown(130, 'interrupted'))
process.on('SIGTERM', () => void shutdown(143, 'terminated'))
const deadlineAt = Date.now() + options.deadlineMin * 60_000
const deadline = setTimeout(
  () => void shutdown(3, `deadline of ${options.deadlineMin} min reached`),
  deadlineAt - Date.now(),
)
deadline.unref()

async function loadPlaywright() {
  const module = await import('playwright')
  return module.chromium ?? module.default.chromium
}

/** The adapters of a run: those of the first suite whose page reported any. */
function adaptersOf(run) {
  for (const suite of BROWSER_SUITES) {
    const adapters = run[suite.name]?.bench?.adapters
    if (adapters) return adapters
  }
  return []
}

/** The rAF rate of a run: while the editor renders, else on a blank page. */
function rafOf(run) {
  return run.startup?.raf ?? run.raf
}

/** Problems with the machine or the window: adapter and frame rate. */
function environmentProblems(run) {
  const problems = adapterProblems(adaptersOf(run), options)
  const hz = rafOf(run)?.hz
  if (hz !== undefined && hz < options.minRafHz) {
    problems.push(
      `rAF at ${hz.toFixed(1)} Hz is below ${options.minRafHz} Hz (a throttled window or a slow display)`,
    )
  }
  return problems
}

/** Problems with what the suites measured. */
function suiteProblems(run) {
  const problems = []
  for (const { name } of BROWSER_SUITES) {
    const errors = run[name]?.bench?.errors ?? []
    for (const error of errors.filter((text) => /device lost/i.test(text)))
      problems.push(`${name}: ${error}`)
  }
  if (run.startup?.ok === false) problems.push('startup: no flame frame')
  if (run.compile?.ok === false)
    problems.push('compile: no Dawn pipeline events in the trace')
  if (run.lab?.ok === false) problems.push('lab: no results')
  for (const [suite, error] of Object.entries(run.errors))
    problems.push(`${suite} failed: ${error}`)
  return problems
}

function runProblems(run) {
  return [...environmentProblems(run), ...suiteProblems(run)]
}

async function measureOneRun(chromium, entry, side) {
  const run = {
    side: entry.side,
    phase: entry.phase,
    index: entry.index,
    errors: {},
  }
  browser = await chromium.launch(
    launchOptions(options.browser, { windowClass: options.windowClass }),
  )
  run.browserVersion = browser.version()
  const suites = new Set(options.suites)
  try {
    for (const suite of BROWSER_SUITES) {
      const origin = side.origins[suite.variant]
      if (!suite.wanted(suites) || !origin) continue
      try {
        run[suite.name] = await suite.run({
          browser,
          origin,
          log,
          protocol: options.labProtocol,
        })
      } catch (error) {
        run.errors[suite.name] = String(error.message ?? error).split('\n')[0]
      }
    }
    if (!run.startup?.raf) await addBlankPageRaf(run)
  } finally {
    await browser.close()
    browser = undefined
  }
  run.problems = runProblems(run)
  return run
}

/**
 * Every run records its rAF rate. The startup suite measures it while the
 * editor renders; without that suite, a blank page shows whether the window
 * is throttled.
 */
async function addBlankPageRaf(run) {
  const context = await newBenchContext(browser, {
    viewport: { width: 1280, height: 720 },
  })
  try {
    const page = await context.newPage()
    run.raf = await page.evaluate(measureRaf, 120)
  } catch (error) {
    run.errors.raf = String(error.message ?? error).split('\n')[0]
  } finally {
    await context.close()
  }
}

function shortRun(run) {
  const parts = []
  if (run.startup?.firstFrame)
    parts.push(
      `first frame ${run.startup.firstFrame.firstDoneMs.toFixed(0)} ms`,
    )
  if (rafOf(run)) parts.push(`rAF ${rafOf(run).hz.toFixed(1)} Hz`)
  if (run.compile?.ok)
    parts.push(`compile ${run.compile.totals.pipelines.ms.toFixed(0)} ms`)
  if (run.lab?.results?.length)
    parts.push(`lab ${run.lab.results.length} flames`)
  if (run.gpu) {
    for (const [size, sample] of Object.entries(run.gpu)) {
      const ifs = sample.panel
        ?.map((entry) => entry.ifsMs)
        .filter((value) => value > 0)
      if (ifs?.length)
        parts.push(`${size} panel IFS ${ifs.at(-1).toFixed(2)} ms`)
    }
  }
  return parts.join(', ')
}

function stripForJson(run) {
  const copy = JSON.parse(JSON.stringify(run))
  for (const suite of ['startup', 'lab', 'ui']) {
    if (copy[suite]?.shaders)
      copy[suite].shaders = {
        modules: Object.keys(copy[suite].shaders.codes).length,
      }
  }
  return copy
}

function buildSides(sides, variants, notes) {
  for (const [name, side] of Object.entries(sides)) {
    side.builds = {}
    if (side.kind === 'dist') {
      side.builds.prod = { dist: side.dist, key: 'given' }
      if (variants.includes('perf')) {
        notes.push(
          `Side ${name.toUpperCase()} is a ready build, so it has no perf build: GPU pass timings are skipped for it.`,
        )
      }
      continue
    }
    log(`bench: building ${name.toUpperCase()} ${side.spec} (${side.short})`)
    for (const variant of variants) {
      side.builds[variant] = buildRef({
        repoRoot: REPO_ROOT,
        cacheDir,
        side,
        variant,
        deadlineAt,
        log,
      })
    }
    if (!options.keepSource) dropSource(cacheDir, side.sha)
  }
}

async function serveSides(sides) {
  let port = options.portBase
  for (const side of Object.values(sides)) {
    side.origins = {}
    for (const variant of Object.keys(side.builds)) {
      side.origins[variant] = await startServer(side.builds[variant].dist, port)
      log(`bench: serving ${side.spec} ${variant} on ${side.origins[variant]}`)
      port += 1
    }
  }
}

async function measureAll(sides, browserSuites) {
  const chromium = await loadPlaywright()
  const onlyShaders = browserSuites.every((suite) => suite === 'wgsl')
  const schedule = runSchedule({
    runs: onlyShaders ? 1 : options.runs,
    warmup: onlyShaders ? 0 : options.warmup,
    twoSided: Boolean(sides.b),
  })
  log(
    `bench: ${schedule.length} runs (${options.browser} Chrome), suites ${browserSuites.join(', ')}`,
  )
  const runs = []
  for (const [position, entry] of schedule.entries()) {
    const started = Date.now()
    const run = await measureOneRun(chromium, entry, sides[entry.side])
    run.elapsedMs = Date.now() - started
    runs.push(run)
    const status =
      run.problems.length === 0
        ? shortRun(run)
        : `LEFT OUT: ${run.problems.join('; ')}`
    log(
      `  [${position + 1}/${schedule.length}] ${entry.side.toUpperCase()} ${entry.phase} ${entry.index + 1}: ${(run.elapsedMs / 1000).toFixed(0)} s, ${status}`,
    )
  }
  return runs
}

/** A stored noise floor (see saveNoise), or nothing when there is none. */
function loadNoise(file) {
  let loaded
  try {
    loaded = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
  // Files from before `sources` existed name only their last run, in `meta`.
  const sources = loaded.sources ?? [noiseRunText(loaded.meta ?? {})]
  return {
    meta: loaded.meta,
    noise: loaded.noise ?? {},
    sources,
    noiseSource: `A-versus-A runs ${sources.join('; ')}, from ${file}`,
  }
}

/**
 * Where the noise floor for this browser mode and frame rate is read from and
 * stored: noise/<mode>-<Hz>.json. Floors stored before they were keyed by rate
 * sit in noise/<mode>.json and are read while their runs' rate rounds to the
 * same and no keyed file exists yet; the next A-versus-A run moves them over.
 */
function noiseFiles(rateHz) {
  const key = noiseKey(options.browser, rateHz)
  if (!key) return {}
  const target = join(cacheDir, 'noise', `${key}.json`)
  const legacy = join(cacheDir, 'noise', `${options.browser}.json`)
  const useLegacy =
    !existsSync(target) &&
    existsSync(legacy) &&
    legacyNoiseApplies(loadNoise(legacy).meta, options.browser, rateHz)
  return { source: useLegacy ? legacy : target, target }
}

/** One A-versus-A run, as the noise floor's source lists it. */
function noiseRunText(meta) {
  const suites = meta.suites?.join(', ') ?? '?'
  return `of ${meta.sides?.a?.short ?? '?'} on ${meta.startedAt ?? '?'} (${meta.runs ?? '?'} runs a side, ${meta.mode ?? '?'}, suites ${suites})`
}

function describeSides(sides) {
  return Object.fromEntries(
    Object.entries(sides).map(([name, side]) => [
      name,
      {
        kind: side.kind,
        spec: side.spec,
        sha: side.sha,
        short: side.short,
        subject: side.subject,
        dist: side.dist,
        builds: Object.fromEntries(
          Object.entries(side.builds).map(([variant, build]) => [
            variant,
            { key: build.key, dist: build.dist },
          ]),
        ),
      },
    ]),
  )
}

function printSummary({
  rows,
  bundles,
  wgsl,
  invalidRuns,
  notes,
  twoSided,
  warning,
}) {
  console.log('')
  if (warning) console.log(`bench: ${warning}\n`)
  if (rows.length > 0) console.log(consoleTable(rows, { twoSided }))
  if (bundles) {
    console.log('')
    console.log(
      formatTable(
        twoSided ? ['Bundle', 'A', 'B', 'Delta'] : ['Bundle', 'A'],
        bundleRows(bundles.a, bundles.b),
      ),
    )
  }
  if (wgsl) {
    const s = wgsl.summary
    console.log('')
    console.log(
      twoSided
        ? `WGSL: ${s.match.unchanged} identical, ${s.match.changed.length} changed, ${s.match.removed.length} only in A, ${s.match.added.length} only in B; uniform layout violations A ${s.a.violations.length}, B ${s.b.violations.length}`
        : `WGSL: ${s.a.modules} unique modules; uniform layout violations ${s.a.violations.length}`,
    )
  }
  for (const run of invalidRuns) {
    console.log(
      `left out: ${run.side.toUpperCase()} ${run.phase} ${run.index + 1}: ${run.problems.join('; ')}`,
    )
  }
  for (const note of notes) console.log(`note: ${note}`)
  console.log('')
  console.log(`bench: report ${join(outDir, 'report.md')}`)
}

function sameBuildOf(sideA, sideB) {
  if (!sideB) return false
  if (sideA.sha) return sideA.sha === sideB.sha
  return sideA.dist === sideB.dist
}

function measureBundles(sides) {
  return Object.fromEntries(
    Object.entries(sides).map(([name, side]) => [
      name,
      measureBundle(side.builds.prod.dist),
    ]),
  )
}

/** Splits the runs, compares the sides and settles the noise floor. */
function analyzeRuns({ runs, twoSided, sameBuild }) {
  const measured = runs.filter((run) => run.phase === 'measured')
  const valid = measured.filter((run) => run.problems.length === 0)
  const runsA = valid.filter((run) => run.side === 'a')
  const runsB = twoSided ? valid.filter((run) => run.side === 'b') : undefined
  const split = splitByRate(valid, (run) => rafOf(run)?.hz)
  // The set's rate: the median of the runs at it.
  const rate = median(split.onRate.map((run) => rafOf(run)?.hz))
  const files = noiseFiles(rate)
  const noiseFile = options.noise ? resolve(options.noise) : files.source
  let { noise, noiseSource } =
    sameBuild || !noiseFile ? {} : loadNoise(noiseFile)
  const rows =
    runsA.length > 0
      ? analyze({
          metrics: metricsFor(measured),
          runsA,
          runsB,
          noise,
          offRate: new Set(split.offRate),
        })
      : []
  if (sameBuild) {
    noise = noiseFromRows(rows)
    noiseSource =
      'this run (A and B are the same build): its spread is the noise floor'
    // Any difference here is chance, so no row gets a better or worse.
    for (const row of rows) {
      row.noise = noise[row.id]
      row.verdict = { kind: 'same-build', text: 'same build' }
    }
  }
  return {
    rows,
    noise,
    noiseSource,
    noiseFrom: files.source,
    noiseTarget: files.target,
    rate,
    medianRate: split.rate,
    offRate: split.offRate,
    valid,
    runsA,
    runsB,
    invalidRuns: runs.filter((run) => run.problems.length > 0),
    refusedA: measured.length > 0 && runsA.length === 0,
    refusedB: twoSided && measured.length > 0 && runsB.length === 0,
  }
}

/** What each run was used for, for the report's frame rate table. */
function runUse(run, analysis) {
  if (run.phase !== 'measured') return 'warm-up'
  if (run.problems.length > 0) return 'left out'
  if (analysis.offRate.includes(run))
    return 'other rate: not in rAF-paced or main-thread rows'
  return 'yes'
}

/** Notes on runs at another frame rate, for stdout and the report. */
function rateNotes(analysis) {
  if (analysis.offRate.length === 0) return []
  const list = analysis.offRate
    .map(
      (run) =>
        `${run.side.toUpperCase()} ${run.phase} ${run.index + 1} at ${rafOf(run).hz.toFixed(1)} Hz`,
    )
    .join(', ')
  const notes = [
    `Runs at another frame rate, left out of the rAF-paced and main-thread rows: ${list} (median of the valid runs ${analysis.medianRate.toFixed(1)} Hz). A headed window runs at the display's rate only while it is visible.`,
  ]
  if (analysis.rows.some((row) => row.verdict?.kind === 'mixed-rate'))
    notes.push(
      `Fewer than 3 runs a side remain at ${analysis.rate === undefined ? 'one rate' : `${analysis.rate.toFixed(0)} Hz`}, so the rAF-paced and main-thread rows give no verdict.`,
    )
  return notes
}

function shadersOf(runs, twoSided) {
  const modulesA = collectShaders(runs.filter((run) => run.side === 'a'))
  const modulesB = twoSided
    ? collectShaders(runs.filter((run) => run.side === 'b'))
    : undefined
  return modulesA.length > 0
    ? writeShaderReport({ outDir, modulesA, modulesB })
    : undefined
}

/** The harness's own commit, so a report says which version measured it. */
function harnessRevision() {
  const git = (...args) =>
    spawnSync('git', ['-C', REPO_ROOT, ...args], { encoding: 'utf8' })
  const head = git('rev-parse', '--short=12', 'HEAD').stdout.trim()
  const dirty = git(
    'status',
    '--porcelain',
    '--',
    'scripts/bench',
  ).stdout.trim()
  return dirty ? `${head} (scripts/bench modified)` : head
}

function runMeta({ sides, sameBuild, runs, analysis }) {
  const first = analysis.valid[0]
  return {
    harness: harnessRevision(),
    startedAt: startedAt.toISOString(),
    elapsedMs: Date.now() - startedAt.getTime(),
    mode: options.browser,
    runs: options.runs,
    warmup: options.warmup,
    suites: options.suites,
    labProtocol: options.labProtocol,
    sides: describeSides(sides),
    sameBuild,
    browserVersion: runs[0]?.browserVersion ?? 'not run',
    adapter: adapterName(first ? adaptersOf(first) : undefined),
    rafHz: analysis.rate,
    rates: {
      median: analysis.rate,
      tolerance: RATE_TOLERANCE,
      runs: runs.map((run) => ({
        side: run.side,
        phase: run.phase,
        index: run.index,
        hz: rafOf(run)?.hz,
        use: runUse(run, analysis),
      })),
    },
    driverShaderCache: driverShaderCache(),
    noiseSource: analysis.noiseSource,
    outDir,
  }
}

function writeOutputs({ meta, analysis, bundles, wgsl, runs, notes }) {
  const { rows, invalidRuns } = analysis
  const report = {
    meta,
    options,
    rows,
    noise: meta.sameBuild ? analysis.noise : undefined,
    bundles,
    wgsl: wgsl?.summary,
    runs: runs.map(stripForJson),
    notes,
  }
  writeFileSync(
    join(outDir, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  )
  writeFileSync(
    join(outDir, 'report.md'),
    markdownReport({ meta, rows, bundles, wgsl, invalidRuns, notes }),
  )
  writeFileSync(join(outDir, 'bench.log'), `${logLines.join('\n')}\n`)
}

/**
 * Stores this A-versus-A run's noise floor for later comparisons in the same
 * browser mode at the same frame rate. When some runs were at another rate,
 * the floor is for the rate most runs kept, as long as each side kept
 * MIN_RUNS_AT_RATE valid runs at it (the minimum analyze uses for the rows
 * tied to the display). Metrics this run did not measure keep their earlier
 * floor.
 */
function saveNoise({ meta, analysis, notes }) {
  if (options.runs < MIN_RUNS_AT_RATE) {
    notes.push(
      `Noise floor not saved: it needs at least ${MIN_RUNS_AT_RATE} measured runs a side (--runs ${MIN_RUNS_AT_RATE}).`,
    )
    return
  }
  const plan = floorPlan({
    runsA: analysis.runsA,
    runsB: analysis.runsB,
    offRate: new Set(analysis.offRate),
  })
  const rateText =
    analysis.rate === undefined
      ? 'one frame rate'
      : `${analysis.rate.toFixed(0)} Hz`
  if (!plan.enough) {
    notes.push(
      `Noise floor not saved: it needs ${MIN_RUNS_AT_RATE} valid runs a side at one frame rate, and ${plan.kept.a} of A and ${plan.kept.b} of B ran at ${rateText} (see "Frame rate" and "Runs left out"). Measure it again with the window visible, or hidden, for the whole run.`,
    )
    return
  }
  if (!analysis.noiseTarget) {
    notes.push('Noise floor not saved: no run measured its frame rate.')
    return
  }
  if (Object.keys(analysis.noise ?? {}).length === 0) {
    notes.push('Noise floor not saved: no metric was measured on both sides.')
    return
  }
  // A run of some suites replaces only their metrics' floors.
  const earlier = loadNoise(analysis.noiseFrom)
  const stored = {
    meta,
    // The last five runs, newest last.
    sources: [...(earlier.sources ?? []), noiseRunText(meta)].slice(-5),
    noise: { ...earlier.noise, ...analysis.noise },
  }
  mkdirSync(dirname(analysis.noiseTarget), { recursive: true })
  writeFileSync(analysis.noiseTarget, `${JSON.stringify(stored, null, 2)}\n`)
  notes.push(
    `Noise floor saved to ${analysis.noiseTarget}; later comparisons in ${options.browser} mode at ${rateText} show it.`,
  )
  if (plan.mixedRates) {
    notes.push(
      `The floor's rAF-paced and main-thread rows come from the runs at ${rateText} (${plan.kept.a} of A, ${plan.kept.b} of B); the ${analysis.offRate.length} run${analysis.offRate.length === 1 ? '' : 's'} at another rate count only in its other rows.`,
    )
  }
}

async function main() {
  log(`bench: output ${outDir}`)
  const sideA = resolveSide(options.a, REPO_ROOT)
  const sideB = options.b ? resolveSide(options.b, REPO_ROOT) : undefined
  const twoSided = sideB !== undefined
  const sameBuild = sameBuildOf(sideA, sideB)
  const sides = twoSided ? { a: sideA, b: sideB } : { a: sideA }
  const notes = []
  const variants = options.suites.includes('gpu') ? ['prod', 'perf'] : ['prod']
  buildSides(sides, variants, notes)
  // Bundle sizes need no browser.
  const bundles = options.suites.includes('bundle')
    ? measureBundles(sides)
    : undefined

  const browserSuites = options.suites.filter((suite) => suite !== 'bundle')
  let runs = []
  if (browserSuites.length > 0) {
    await serveSides(sides)
    runs = await measureAll(sides, browserSuites)
    await stopServers()
  }

  const analysis = analyzeRuns({ runs, twoSided, sameBuild })
  const wgsl = shadersOf(runs, twoSided)
  const meta = runMeta({ sides, sameBuild, runs, analysis })
  notes.push(...rateNotes(analysis))
  if (analysis.refusedA)
    notes.push(
      'Every measured run of A was left out, so nothing is reported. See "Runs left out".',
    )
  if (analysis.refusedB)
    notes.push(
      'Every measured run of B was left out, so no comparison is reported.',
    )
  if (sameBuild) saveNoise({ meta, analysis, notes })
  writeOutputs({ meta, analysis, bundles, wgsl, runs, notes })
  printSummary({
    rows: analysis.rows,
    bundles,
    wgsl,
    invalidRuns: analysis.invalidRuns,
    notes,
    twoSided,
    warning: floorWarning(meta, analysis.rows),
  })
  return analysis.refusedA || analysis.refusedB ? 4 : 0
}

try {
  await shutdown(await main())
} catch (error) {
  if (error?.code === 'DEADLINE') {
    await shutdown(3, error.message)
  } else {
    console.error(
      `bench: ${error instanceof Error ? error.stack : String(error)}`,
    )
    await shutdown(1)
  }
}
