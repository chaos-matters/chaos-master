// Turns the raw runs into the comparison: per-metric summaries, deltas with
// their permutation p-values and noise floors, the console table and the
// Markdown summary.
import { PACING_NOTES } from './metrics.mjs'
import { minimumPValue, permutationTest, relativeDelta, sameBuildNoise, summarize, verdict, } from './stats.mjs'
import { formatDelta, formatP, formatSpread, formatTable, formatValue, markdownTable, } from './table.mjs'

/** One row per metric: values per side, summaries, delta, p, verdict. */
export function analyze({ metrics, runsA, runsB, noise }) {
  return metrics
    .map((definition) => {
      const valuesA = runsA
        .map((run) => definition.extract(run))
        .filter(Number.isFinite)
      const valuesB = runsB
        ? runsB.map((run) => definition.extract(run)).filter(Number.isFinite)
        : undefined
      if (valuesA.length === 0 && (!valuesB || valuesB.length === 0))
        return undefined
      const row = {
        id: definition.id,
        label: definition.label,
        unit: definition.unit,
        direction: definition.direction,
        pacing: definition.pacing,
        a: { values: valuesA, ...summarize(valuesA) },
        // A one-sided run shows the stored floor too: how far apart two
        // groups of runs of one build land.
        noise: noise?.[definition.id],
      }
      if (valuesB) {
        row.b = { values: valuesB, ...summarize(valuesB) }
        row.delta = relativeDelta(valuesA, valuesB)
        row.p = permutationTest(valuesA, valuesB)
        row.verdict = verdict({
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
  out.push(sideLine('A', meta.sides.a))
  if (twoSided) out.push(sideLine('B', meta.sides.b))
  out.push(
    `- Runs: ${meta.runs} measured per side after ${meta.warmup} warm-up, ${twoSided ? 'interleaved A B, B A, ...' : 'one side'}; a fresh Chrome per run`,
    `- Browser: ${meta.browserVersion}, ${meta.mode}; adapter ${meta.adapter}; rAF ${meta.rafHz ? `${meta.rafHz.toFixed(1)} Hz` : 'not measured'}`,
    `- Started ${meta.startedAt}, took ${(meta.elapsedMs / 60000).toFixed(1)} min; harness ${meta.harness ?? 'unknown'}; driver shader cache ${meta.driverShaderCache ?? 'unknown'}`,
    `- Noise floor: ${meta.noiseSource ?? 'none measured for this mode yet (run the same ref as A and B)'}`,
    '',
  )
  const { headers, rows: body } = tableRows(rows, { twoSided })
  out.push('## Metrics', '', markdownTable(headers, body), '')
  out.push(
    'Delta is (median B - median A) / median A. p is an exact rank-sum (Mann-Whitney)',
    'permutation test over the runs; with this many runs a side the smallest possible p is',
    `${formatP(minimumPValue(meta.runs, meta.runs))}. A delta counts only when p < 0.05 and it is larger than the noise`,
    'floor (the 95th percentile delta between two groups of runs of one build, from an',
    'A-versus-A run); otherwise the verdict says "inside the noise". With this many metrics,',
    `about ${Math.max(1, Math.round(rows.length / 20))} can reach p < 0.05 by chance in any comparison; the noise floor screens most`,
    'of them, and a lone verdict with p close to 0.05 is worth a rerun before acting on it.',
    '',
    'Paced by: rAF-paced numbers are produced in requestAnimationFrame callbacks, so they',
    'are quantized to the display frame and capped by its rate; compare them only between',
    'runs at the same rAF rate. GPU timestamps and queue-fenced throughput are not tied to',
    "the display. GPU process CPU is time on Chrome's GPU process main thread, from a trace.",
    '',
  )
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
