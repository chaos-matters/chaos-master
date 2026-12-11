// Command-line options of scripts/bench/run.mjs. Pure, so the parser and the
// help text are tested without starting anything.

export const SUITES = [
  'wgsl',
  'bundle',
  'startup',
  'compile',
  'lab',
  'gpu',
  'ui',
]

export const DEFAULTS = {
  a: 'HEAD',
  b: undefined,
  runs: 5,
  warmup: 1,
  suites: [...SUITES],
  out: undefined,
  cacheDir: undefined,
  browser: 'headed',
  windowClass: undefined,
  portBase: 5310,
  deadlineMin: 120,
  labProtocol: 'quick',
  noise: undefined,
  expectAdapter: undefined,
  minRafHz: 50,
  allowFallback: false,
  keepSource: false,
  help: false,
}

export const HELP = `Before/after performance benchmark of the Lumen Apeiron app.

Builds each side for production with the same environment, serves each on
its own port and drives regular Chrome through both, interleaved A B B A ...,
with a fresh browser for every run. Prints a table and writes report.json
and report.md.

Usage
  pnpm bench --a <side> [--b <side>] [options]
  node scripts/bench/run.mjs --a <side> [--b <side>] [options]

A side is a git ref (main, origin/main, HEAD~2, a SHA, a branch) or a folder
that holds a finished build (its index.html). Leave out --b for a one-sided
baseline. Give the same ref twice (--a main --b main) to measure the noise
floor; later comparisons in the same browser mode and at the same frame rate
show it next to each delta.

Suites (--suites, default all)
  wgsl     every shader module the app creates, A and B diffed, with struct
           layout changes and the uniform layout rules WebKit enforces
  bundle   JS and CSS bytes per chunk, raw and gzip, and the entry's first load
  startup  navigation to the first flame frame, WebGPU setup and pipelines,
           script and task time, long tasks, JS heap
  compile  time the GPU process spends creating shader modules and pipelines
           (Dawn's trace events on one more editor load)
  lab      Benchmark Lab throughput per flame (queue-fenced, not tied to the
           display rate)
  gpu      at 1440p and 4K: the editor's canvas redraw rate and rAF jank,
           and the debug panel's GPU time per pass (from a second build
           with VITE_TRACK_PERFORMANCE=true), shown as information only
  ui       a slider drag, the variation picker and browser, Home and back:
           input to next frame and time until each shows

Options
  --a <side>            baseline (default HEAD)
  --b <side>            candidate (default: none, one-sided run)
  --runs <n>            measured runs per side (default 5)
  --warmup <n>          unmeasured runs per side first (default 1)
  --suites <list>       comma list of ${SUITES.join(', ')}
  --lab-protocol <p>    Benchmark Lab protocol: quick or standard (default quick)
  --out <dir>           where reports go (default bench-out/<time> in the repo)
  --cache-dir <dir>     build cache (default ~/.cache/lumen-bench)
  --noise <file>        noise floor from an A-versus-A report.json, used as
                        given whatever its frame rate
  --port-base <port>    first of the four local ports (default 5310)
  --deadline-min <m>    stop everything, builds included, after m minutes
                        (default 120)
  --expect-adapter <s>  refuse runs whose GPU adapter does not contain s
  --min-raf-hz <hz>     refuse runs whose rAF rate is below this (default 50)
  --allow-fallback      measure even on a fallback or software adapter
  --keep-source         keep the exported source of each ref after building
  --headed              a Chrome window (the default from a terminal)
  --headless            headless Chrome, no window
  --window-class <name> a Chrome window whose window class (X11) and app id
                        (Wayland) are <name>, for a window manager rule (Linux)
  --help                this text

Without a terminal on standard input (a script, CI or another automated
session), or with CI set, the runner starts only when --headed, --headless or
--window-class says which browser to open: it does not open a window on a
desktop someone may be using unless asked to.

Every run records its requestAnimationFrame rate, and a run below --min-raf-hz
is left out. A headed window runs at the display's refresh rate only while it
is visible; hidden, it can drop to a lower rate, and headless Chrome runs at
60 Hz. A run more than 10% from the median rate of the valid runs is left out
of the rAF-paced and main-thread numbers, which move with the frame rate, and
kept for the rest. Noise floors are stored per mode and rate (headless-60,
headed-165, ...) and apply only at that rate.`

function positiveInteger(name, value, { allowZero = false } = {}) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < (allowZero ? 0 : 1)) {
    throw new Error(
      `--${name} needs a ${allowZero ? 'non-negative' : 'positive'} integer, got "${value}"`,
    )
  }
  return number
}

function windowClassName(name, value) {
  if (!/^[\w.-]+$/.test(value)) {
    throw new Error(
      `--${name} takes letters, digits, dots, dashes and underscores, got "${value}"`,
    )
  }
  return value
}

function suiteList(name, value) {
  const suites = value
    .split(',')
    .map((suite) => suite.trim())
    .filter(Boolean)
  const unknown = suites.filter((suite) => !SUITES.includes(suite))
  if (unknown.length > 0 || suites.length === 0) {
    throw new Error(
      `--${name} takes ${SUITES.join(',')}; unknown: ${unknown.join(',') || '(empty)'}`,
    )
  }
  return SUITES.filter((suite) => suites.includes(suite))
}

/**
 * Every option: the key it sets and how its value is read. A `flag` sets
 * `value` and takes no argument.
 */
const OPTIONS = {
  a: { key: 'a', read: (_, value) => value },
  b: { key: 'b', read: (_, value) => value },
  out: { key: 'out', read: (_, value) => value },
  noise: { key: 'noise', read: (_, value) => value },
  'cache-dir': { key: 'cacheDir', read: (_, value) => value },
  'expect-adapter': { key: 'expectAdapter', read: (_, value) => value },
  runs: { key: 'runs', read: (name, value) => positiveInteger(name, value) },
  warmup: {
    key: 'warmup',
    read: (name, value) => positiveInteger(name, value, { allowZero: true }),
  },
  'port-base': {
    key: 'portBase',
    read: (name, value) => {
      const port = positiveInteger(name, value)
      if (port + 3 > 65535) throw new Error('--port-base is too high')
      return port
    },
  },
  'deadline-min': {
    key: 'deadlineMin',
    read: (name, value) => {
      const minutes = positiveInteger(name, value)
      // A day is plenty, and well inside what setTimeout can wait.
      if (minutes > 1440) throw new Error('--deadline-min is at most 1440')
      return minutes
    },
  },
  'min-raf-hz': {
    key: 'minRafHz',
    read: (name, value) => positiveInteger(name, value, { allowZero: true }),
  },
  'lab-protocol': {
    key: 'labProtocol',
    read: (_, value) => {
      if (!['quick', 'standard'].includes(value)) {
        throw new Error(`--lab-protocol is quick or standard, got "${value}"`)
      }
      return value
    },
  },
  suites: { key: 'suites', read: suiteList },
  headless: { key: 'browser', flag: true, value: 'headless' },
  headed: { key: 'browser', flag: true, value: 'headed' },
  'window-class': { key: 'windowClass', read: windowClassName },
  'allow-fallback': { key: 'allowFallback', flag: true, value: true },
  'keep-source': { key: 'keepSource', flag: true, value: true },
  help: { key: 'help', flag: true, value: true },
  h: { key: 'help', flag: true, value: true },
}

/** Parses argv (without node and script) into options. Throws on misuse. */
export function parseArgs(argv) {
  const options = { ...DEFAULTS, suites: [...DEFAULTS.suites] }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--') continue
    if (!argument.startsWith('--')) {
      throw new Error(`unexpected argument "${argument}"`)
    }
    const [name, inline] = argument.slice(2).split(/=(.*)/s, 2)
    const spec = Object.hasOwn(OPTIONS, name) ? OPTIONS[name] : undefined
    if (!spec) throw new Error(`unknown option --${name} (see --help)`)
    if (spec.flag) {
      options[spec.key] = spec.value
      if (spec.key === 'browser') options.browserChosen = true
      continue
    }
    let value = inline
    if (value === undefined) {
      value = argv[index + 1]
      index += 1
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`--${name} needs a value`)
      }
    }
    options[spec.key] = spec.read(name, value)
  }
  if (options.windowClass !== undefined) {
    if (options.browser === 'headless') {
      throw new Error('--window-class names a window, so not with --headless')
    }
    options.browser = 'headed'
    options.browserChosen = true
  }
  return options
}

/**
 * The order the runs happen in: warm-ups first, then measured pairs that
 * alternate A B, B A, A B ..., so a slow drift (heat, background work) lands
 * on both sides equally. One-sided runs are just A, A, A.
 */
export function runSchedule({ runs, warmup, twoSided }) {
  const schedule = []
  const pair = (index) => (index % 2 === 0 ? ['a', 'b'] : ['b', 'a'])
  for (let index = 0; index < warmup; index += 1) {
    for (const side of twoSided ? pair(index) : ['a']) {
      schedule.push({ side, phase: 'warmup', index })
    }
  }
  for (let index = 0; index < runs; index += 1) {
    for (const side of twoSided ? pair(index) : ['a']) {
      schedule.push({ side, phase: 'measured', index })
    }
  }
  return schedule
}

/**
 * Without a terminal on standard input (a script, CI or another automated
 * session), the default window could open on a desktop someone is using, so
 * the runner starts only when the browser mode is given. Returns an error
 * message, or undefined when the mode is fine.
 */
export function browserModeProblem(
  options,
  { stdinIsTTY = false, env = {} } = {},
) {
  if (options.browserChosen) return undefined
  if (stdinIsTTY && !env.CI) return undefined
  return (
    'no terminal on standard input (or CI is set), so choose the browser: ' +
    'pass --headless, --headed or --window-class <name>'
  )
}
