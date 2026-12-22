// Turns the raw runs into the comparison: per-metric summaries, deltas with
// their permutation p-values and noise floors, the console table and the
// Markdown summary.
import { PACING_NOTES } from './metrics.mjs'
import { median, minimumPValue, permutationTest, relativeDelta, sameBuildNoise, summarize, verdict, } from './stats.mjs'
import { errorsOf } from './suites/index.mjs'
import { formatDelta, formatP, formatSpread, formatTable, formatValue, markdownTable, } from './table.mjs'

/** A run this far (relative) from the median frame rate is at another rate. */
export const RATE_TOLERANCE = 0.1

/**
 * Runs a side needs at one frame rate before the rows tied to the display
 * give a verdict, and before an A-versus-A run stores its noise floor.
 */
export const MIN_RUNS_AT_RATE = 3

/**
 * Pacing classes whose numbers move with the frame rate: rAF-paced ones, and
 * main-thread time, which is measured over windows in which the editor
 * renders one batch per frame. Lab throughput, GPU pass times, compile time
 * and exact counts are not tied to the display.
 */
export const DISPLAY_PACED = new Set(['raf', 'main'])

/**
 * Splits runs by frame rate. A headed window runs at the display's rate only
 * while it is visible (hidden, it can run at a lower rate), so one set of
 * runs can mix two rates. `rate` is the
 * median of all the runs' rates; a run further than `tolerance` from it is
 * off-rate. A run without a measured rate stays in.
 */
export function splitByRate(runs, rateOf, tolerance = RATE_TOLERANCE) {
  const rate = median(runs.map(rateOf))
  const onRate = []
  const offRate = []
  for (const run of runs) {
    const hz = rateOf(run)
    const off =
      rate > 0 && Number.isFinite(hz) && Math.abs(hz - rate) / rate > tolerance
    if (off) offRate.push(run)
    else onRate.push(run)
  }
  return { rate, onRate, offRate }
}

/** The name a noise floor is stored under: browser mode and rounded rate. */
export function noiseKey(mode, hz) {
  return Number.isFinite(hz) && hz > 0 ? `${mode}-${Math.round(hz)}` : undefined
}

/**
 * One row per metric: values per side, summaries, delta, p, verdict. Runs in
 * `offRate` (a Set) are left out of the metrics tied to the display; when
 * that leaves a side with fewer than 3 runs, those metrics get no verdict.
 */
export function analyze({ metrics, runsA, runsB, noise, offRate }) {
  const leftOut = (offRate?.size ?? 0) > 0
  const atRate = (runs) =>
    leftOut && runs ? runs.filter((run) => !offRate.has(run)) : runs
  const display = { a: atRate(runsA), b: atRate(runsB) }
  const tooFew =
    leftOut &&
    (display.a.length < MIN_RUNS_AT_RATE ||
      (display.b !== undefined && display.b.length < MIN_RUNS_AT_RATE))
  return metrics
    .map((definition) => {
      const tied = DISPLAY_PACED.has(definition.pacing)
      const sideA = tied ? display.a : runsA
      const sideB = tied ? display.b : runsB
      const valuesA = sideA
        .map((run) => definition.extract(run))
        .filter(Number.isFinite)
      const valuesB = sideB
        ? sideB.map((run) => definition.extract(run)).filter(Number.isFinite)
        : undefined
      if (valuesA.length === 0 && (!valuesB || valuesB.length === 0))
        return undefined
      const row = {
        id: definition.id,
        label: definition.label,
        unit: definition.unit,
        direction: definition.direction,
        pacing: definition.pacing,
        info: definition.info,
        a: { values: valuesA, ...summarize(valuesA) },
        // A one-sided run shows the stored floor too: how far apart two
        // groups of runs of one build land.
        noise: noise?.[definition.id],
      }
      if (valuesB) {
        row.b = { values: valuesB, ...summarize(valuesB) }
        row.delta = relativeDelta(valuesA, valuesB)
        row.p = permutationTest(valuesA, valuesB)
        row.verdict = definition.info
          ? { kind: 'info', text: 'information only' }
          : tied && tooFew
            ? { kind: 'mixed-rate', text: 'too few runs at one rate' }
            : verdict({
                delta: row.delta,
                p: row.p,
                noise: row.noise,
                direction: definition.direction,
              })
      }
      return row
    })
    .filter(Boolean)
}

/**
 * Whether an A-versus-A run has enough runs to store its noise floor. Runs at
 * another frame rate are left out of the rows tied to the display (see
 * analyze), so the floor is for the rate most runs kept, and each side needs
 * MIN_RUNS_AT_RATE valid runs at it. `kept` counts them per side.
 */
export function floorPlan({ runsA, runsB, offRate }) {
  const atRate = (runs) => runs.filter((run) => !offRate.has(run)).length
  const kept = { a: atRate(runsA), b: atRate(runsB) }
  return {
    kept,
    enough: kept.a >= MIN_RUNS_AT_RATE && kept.b >= MIN_RUNS_AT_RATE,
    mixedRates: offRate.size > 0,
  }
}

/**
 * The noise floor a same-build (A versus A) run implies, per metric: the 95th
 * percentile of the delta between two groups of its runs (see sameBuildNoise).
 */
export function noiseFromRows(rows) {
  const noise = {}
  for (const row of rows) {
    if (!row.a?.values || !row.b?.values) continue
    const floor = sameBuildNoise(row.a.values, row.b.values)
    if (floor !== undefined && Number.isFinite(floor)) noise[row.id] = floor
  }
  return noise
}

function noiseText(row) {
  if (row.noise === undefined) return '-'
  return `±${(row.noise * 100).toFixed(1)}%`
}

export function tableRows(rows, { twoSided }) {
  if (!twoSided) {
    return {
      headers: [
        'Metric',
        'Median (min-max)',
        'Spread',
        'n',
        'Noise floor',
        'Paced by',
      ],
      rows: rows.map((row) => [
        row.label,
        formatSpread(row.a, row.unit),
        row.a.relativeMad === undefined
          ? '-'
          : `±${(row.a.relativeMad * 100).toFixed(1)}%`,
        row.a.n,
        noiseText(row),
        PACING_NOTES[row.pacing],
      ]),
    }
  }
  return {
    headers: [
      'Metric',
      'A median (min-max)',
      'B median (min-max)',
      'Delta',
      'p',
      'Noise',
      'Verdict',
      'Paced by',
    ],
    rows: rows.map((row) => [
      row.label,
      formatSpread(row.a, row.unit),
      formatSpread(row.b, row.unit),
      formatDelta(row.delta),
      formatP(row.p),
      noiseText(row),
      row.verdict?.text ?? '-',
      PACING_NOTES[row.pacing],
    ]),
  }
}

export function consoleTable(rows, options) {
  const { headers, rows: body } = tableRows(rows, options)
  return formatTable(headers, body)
}

export function bundleRows(bundleA, bundleB) {
  const line = (label, pick) => {
    const a = pick(bundleA)
    const b = bundleB ? pick(bundleB) : undefined
    return bundleB
      ? [
          label,
          formatValue(a, 'bytes'),
          formatValue(b, 'bytes'),
          formatDelta(a ? (b - a) / a : undefined),
        ]
      : [label, formatValue(a, 'bytes')]
  }
  return [
    line('JS raw', (bundle) => bundle.total.js.raw),
    line('JS gzip', (bundle) => bundle.total.js.gzip),
    line('CSS raw', (bundle) => bundle.total.css.raw),
    line('CSS gzip', (bundle) => bundle.total.css.gzip),
    line('index.html entry + preloads, raw', (bundle) => bundle.initial.raw),
    line('index.html entry + preloads, gzip', (bundle) => bundle.initial.gzip),
  ]
}

/** Chunks whose gzip size moved, biggest change first. */
export function chunkChanges(bundleA, bundleB, limit = 25) {
  const names = new Set([
    ...Object.keys(bundleA.chunks),
    ...Object.keys(bundleB.chunks),
  ])
  const changes = []
  for (const name of names) {
    const a = bundleA.chunks[name]
    const b = bundleB.chunks[name]
    const delta = (b?.gzip ?? 0) - (a?.gzip ?? 0)
    if (delta !== 0 || !a || !b) changes.push({ name, a, b, delta })
  }
  changes.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
  return changes.slice(0, limit)
}

/** Errors listed before the rest is left to report.json. */
const MAX_ERROR_NOTES = 10

/**
 * A note per error the measured pages raised, with how many of the side's runs
 * had it. The runs still count, but a side that fails can look fast.
 */
export function errorNotes(runs) {
  const seen = new Map()
  for (const run of runs) {
    const inRun = new Set(
      errorsOf(run).map(({ suite, text }) => `${suite}: ${text}`),
    )
    for (const error of inRun) {
      const key = `${run.side} ${error}`
      const entry = seen.get(key) ?? { side: run.side, error, runs: 0 }
      entry.runs += 1
      seen.set(key, entry)
    }
  }
  const notes = [...seen.values()].map(({ side, error, runs: withError }) => {
    const ofSide = runs.filter((run) => run.side === side).length
    return `Error on side ${side.toUpperCase()} in ${withError} of ${ofSide} runs, ${error}`
  })
  const rest = notes.length - MAX_ERROR_NOTES
  if (rest <= 0) return notes
  return [
    ...notes.slice(0, MAX_ERROR_NOTES),
    `${rest} more error${rest === 1 ? ' is' : 's are'} in report.json.`,
  ]
}

/** The frame rate of every run, per side, and the runs at another rate. */
function rateLines(rates) {
  if (!rates?.runs?.length) return []
  const out = ['## Frame rate', '']
  out.push(
    `Median of the runs used: ${rates.median === undefined ? 'not measured' : `${rates.median.toFixed(1)} Hz`}. A run more than ${Math.round(rates.tolerance * 100)}% from the median of all valid runs is at another frame rate: it is left out of the rAF-paced and main-thread rows and kept in the rest.`,
    '',
  )
  out.push(
    markdownTable(
      ['Run', 'rAF', 'Used'],
      rates.runs.map((run) => [
        `${run.side.toUpperCase()} ${run.phase} ${run.index + 1}`,
        run.hz === undefined ? '-' : `${run.hz.toFixed(1)} Hz`,
        run.use,
      ]),
    ),
    '',
  )
  return out
}

/**
 * What a comparison has to say first when it has no noise floor to judge its
 * rows by, as plain text, or undefined when there is nothing to say. Without
 * a floor, no row can be better or worse (see verdict in stats.mjs).
 */
export function floorWarning(meta, rows) {
  if (!meta.sides.b || meta.sameBuild) return undefined
  const rate = meta.rafHz ? `${meta.rafHz.toFixed(0)} Hz` : 'this frame rate'
  if (!meta.noiseSource) {
    return `No noise floor is stored for ${meta.mode} mode at ${rate}, so no row here can be better or worse: a difference with p < 0.05 reads "unconfirmed (no floor)". Measure the floor first by giving the same ref as A and B in this mode, then compare again.`
  }
  const unfloored = rows.filter(
    (row) => row.b && !row.info && row.noise === undefined,
  )
  if (unfloored.length === 0) return undefined
  return `${unfloored.length} row${unfloored.length === 1 ? ' has' : 's have'} no stored noise floor (metrics added after the floor was measured), so a difference there with p < 0.05 reads "unconfirmed (no floor)". An A-versus-A run in this mode adds them.`
}

/** The rows shown without a verdict, grouped by the reason they have none. */
function informationLines(rows) {
  const reasons = new Map()
  for (const row of rows.filter((candidate) => candidate.info)) {
    const labels = reasons.get(row.info) ?? []
    labels.push(row.label)
    reasons.set(row.info, labels)
  }
  if (reasons.size === 0) return []
  const out = ['## Information only', '']
  out.push('These rows have no verdict.', '')
  for (const [why, labels] of reasons)
    out.push(`- ${labels.join('; ')}: ${why}`)
  out.push('')
  return out
}

function sideLine(label, side) {
  if (side.kind === 'dist') return `- ${label}: built folder ${side.dist}`
  return `- ${label}: \`${side.spec}\` = ${side.short} "${side.subject}"`
}

export function markdownReport({
  meta,
  rows,
  bundles,
  wgsl,
  invalidRuns,
  notes,
}) {
  const twoSided = Boolean(meta.sides.b)
  const out = []
  out.push(`# Benchmark ${twoSided ? 'comparison' : 'baseline'}`, '')
  const warning = floorWarning(meta, rows)
  if (warning) out.push(`> ${warning}`, '')
  out.push(sideLine('A', meta.sides.a))
  if (twoSided) out.push(sideLine('B', meta.sides.b))
  out.push(
    `- Runs: ${meta.runs} measured per side after ${meta.warmup} warm-up, ${twoSided ? 'interleaved A B, B A, ...' : 'one side'}; a fresh Chrome per run`,
    `- Browser: ${meta.browserVersion}, ${meta.mode}; adapter ${meta.adapter}; rAF ${meta.rafHz ? `${meta.rafHz.toFixed(1)} Hz` : 'not measured'}`,
    `- Started ${meta.startedAt}, took ${(meta.elapsedMs / 60000).toFixed(1)} min; harness ${meta.harness ?? 'unknown'}; driver shader cache ${meta.driverShaderCache ?? 'unknown'}`,
    `- Noise floor: ${meta.noiseSource ?? 'none stored for this mode and frame rate yet (run the same ref as A and B)'}`,
    '',
  )
  const { headers, rows: body } = tableRows(rows, { twoSided })
  out.push('## Metrics', '', markdownTable(headers, body), '')
  out.push(
    'Delta is (median B - median A) / median A. p is an exact rank-sum (Mann-Whitney)',
    'permutation test over the runs; with this many runs a side the smallest possible p is',
    `${formatP(minimumPValue(meta.runs, meta.runs))}. The noise floor is the 95th percentile delta between two groups of runs`,
    'of one build, from an A-versus-A run. A row is better or worse only when p < 0.05 and',
    'the delta is larger than the floor; otherwise it is "inside the noise", and with',
    'p < 0.05 but no floor it is "unconfirmed (no floor)". p alone is not enough: two groups',
    'of runs of one build can differ with p < 0.05 (in one A-versus-A run the JS heap',
    'differed by 0.2% with p = 0.016), so p says that the groups differ, not that the',
    `change made them differ. With this many metrics, about ${Math.max(1, Math.round(rows.length / 20))} can reach p < 0.05 by chance in`,
    'any comparison; the noise floor screens most of them, and a lone verdict with p close',
    'to 0.05 is worth a rerun before acting on it.',
    '',
    'Paced by: rAF-paced numbers are produced in requestAnimationFrame callbacks, so they',
    'are quantized to the display frame and capped by its rate; compare them only between',
    'runs at the same rAF rate (see "Frame rate"). GPU timestamps and queue-fenced throughput are not tied to',
    "the display. GPU process CPU is time on Chrome's GPU process main thread, from a trace.",
    '',
  )
  out.push(...informationLines(rows))
  if (bundles) {
    out.push('## Bundle', '')
    out.push(
      markdownTable(
        twoSided ? ['', 'A', 'B', 'Delta'] : ['', 'A'],
        bundleRows(bundles.a, bundles.b),
      ),
      '',
    )
    if (bundles.b) {
      const changes = chunkChanges(bundles.a, bundles.b)
      if (changes.length > 0) {
        out.push(
          'Chunks whose gzip size changed (hash stripped from the name):',
          '',
        )
        out.push(
          markdownTable(
            ['Chunk', 'A gzip', 'B gzip', 'Change'],
            changes.map((change) => [
              change.name,
              change.a ? formatValue(change.a.gzip, 'bytes') : 'absent',
              change.b ? formatValue(change.b.gzip, 'bytes') : 'absent',
              `${change.delta > 0 ? '+' : ''}${formatValue(change.delta, 'bytes')}`,
            ]),
          ),
          '',
        )
      }
    }
  }
  out.push(...rateLines(meta.rates))
  if (wgsl) out.push(...wgsl.markdown, '')
  if (invalidRuns.length > 0) {
    out.push('## Runs left out', '')
    for (const run of invalidRuns)
      out.push(
        `- ${run.side.toUpperCase()} ${run.phase} ${run.index + 1}: ${run.problems.join('; ')}`,
      )
    out.push('')
  }
  if (notes.length > 0)
    out.push('## Notes', '', ...notes.map((note) => `- ${note}`), '')
  return out.join('\n')
}
