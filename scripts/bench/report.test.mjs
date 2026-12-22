// Tests for the comparison in scripts/bench/lib/report.mjs and the noise
// floor in lib/stats.mjs. Run with `node --test scripts/bench/*.test.mjs`
// (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { analyze, errorNotes, floorPlan, floorWarning, markdownReport, MIN_RUNS_AT_RATE, noiseFromRows, noiseKey, splitByRate, tableRows, } from './lib/report.mjs'
import { sameBuildNoise } from './lib/stats.mjs'

const throughput = {
  id: 'lab.x',
  label: 'Lab throughput: X',
  unit: 'points/s',
  direction: 'higher-is-better',
  pacing: 'queue',
  extract: (run) => run.value,
}
const runsOf = (values) => values.map((value) => ({ value }))

await describe('sameBuildNoise', async () => {
  await it('is zero when every run measured the same', () => {
    assert.equal(sameBuildNoise([5, 5, 5], [5, 5, 5]), 0)
  })

  await it('grows with the spread of the runs and is repeatable', () => {
    const tight = sameBuildNoise(
      [100, 101, 99, 100, 102],
      [101, 100, 99, 100, 101],
    )
    const loose = sameBuildNoise(
      [100, 120, 85, 105, 95],
      [110, 90, 100, 115, 92],
    )
    assert.ok(tight > 0 && tight < 0.03, `tight ${tight}`)
    assert.ok(loose > 3 * tight, `loose ${loose}`)
    assert.equal(
      sameBuildNoise([100, 120, 85, 105, 95], [110, 90, 100, 115, 92]),
      loose,
    )
  })

  await it('needs two runs a side', () => {
    assert.equal(sameBuildNoise([1], [1, 2]), undefined)
  })
})

await describe('analyze', async () => {
  const a = runsOf([100, 101, 99, 100, 102])
  const b = runsOf([110, 111, 109, 112, 110])

  await it('calls a clear, separated gain better', () => {
    const [row] = analyze({
      metrics: [throughput],
      runsA: a,
      runsB: b,
      noise: { 'lab.x': 0.02 },
    })
    assert.ok(Math.abs(row.delta - 0.1) < 1e-9)
    assert.ok(row.p < 0.01)
    assert.equal(row.verdict.kind, 'better')
  })

  await it('says inside the noise when the delta is below the floor', () => {
    const [row] = analyze({
      metrics: [throughput],
      runsA: a,
      runsB: b,
      noise: { 'lab.x': 0.15 },
    })
    assert.equal(row.verdict.kind, 'noise')
  })

  await it('reports one side alone without a verdict', () => {
    const [row] = analyze({ metrics: [throughput], runsA: a })
    assert.equal(row.a.median, 100)
    assert.equal(row.verdict, undefined)
  })

  await it('shows the stored noise floor next to a one-sided result', () => {
    const rows = analyze({
      metrics: [throughput],
      runsA: a,
      noise: { 'lab.x': 0.02 },
    })
    assert.equal(rows[0].noise, 0.02)
    assert.equal(rows[0].verdict, undefined)
    const table = tableRows(rows, { twoSided: false })
    assert.ok(table.headers.includes('Noise floor'))
    assert.ok(table.rows[0].includes('±2.0%'))
  })

  await it('skips a metric no run produced', () => {
    assert.deepEqual(
      analyze({ metrics: [throughput], runsA: runsOf([undefined]) }),
      [],
    )
  })

  await it('derives the noise floor of a same-build run from its rows', () => {
    const rows = analyze({
      metrics: [throughput],
      runsA: a,
      runsB: runsOf([101, 100, 99, 100, 101]),
    })
    const noise = noiseFromRows(rows)
    assert.ok(noise['lab.x'] > 0 && noise['lab.x'] < 0.03)
  })
})

await describe('markdownReport', async () => {
  await it('labels the pacing and the noise source of every row', () => {
    const rows = analyze({
      metrics: [throughput],
      runsA: runsOf([100, 101, 99, 100, 102]),
      runsB: runsOf([110, 111, 109, 112, 110]),
      noise: { 'lab.x': 0.02 },
    })
    const text = markdownReport({
      meta: {
        startedAt: '2026-12-10T00:00:00.000Z',
        elapsedMs: 1000,
        mode: 'headless',
        runs: 5,
        warmup: 1,
        suites: ['lab'],
        sides: {
          a: { kind: 'ref', spec: 'main', short: 'aaaa', subject: 'A' },
          b: { kind: 'ref', spec: 'b', short: 'bbbb', subject: 'B' },
        },
        browserVersion: '1',
        adapter: 'test adapter',
        rafHz: 60,
        noiseSource: 'a test',
      },
      rows,
      invalidRuns: [],
      notes: [],
    })
    assert.match(text, /queue-fenced/)
    assert.match(text, /better/)
    assert.match(text, /a test/)
  })
})

await describe('a comparison without a noise floor', async () => {
  const meta = {
    startedAt: '2026-12-10T00:00:00.000Z',
    elapsedMs: 1000,
    mode: 'headed',
    runs: 5,
    warmup: 1,
    suites: ['lab'],
    sides: {
      a: { kind: 'ref', spec: 'main', short: 'aaaa', subject: 'A' },
      b: { kind: 'ref', spec: 'b', short: 'bbbb', subject: 'B' },
    },
    browserVersion: '1',
    adapter: 'test adapter',
    rafHz: 165.08,
  }
  const rows = analyze({
    metrics: [throughput],
    runsA: runsOf([100, 101, 99, 100, 102]),
    runsB: runsOf([110, 111, 109, 112, 110]),
  })

  await it('reads a clear difference as unconfirmed, not better', () => {
    assert.equal(rows[0].verdict.kind, 'unconfirmed')
  })

  await it('says so at the top of the report', () => {
    const text = markdownReport({ meta, rows, invalidRuns: [], notes: [] })
    const lines = text.split('\n')
    assert.equal(lines[0], '# Benchmark comparison')
    assert.match(
      lines[2],
      /^> No noise floor is stored for headed mode at 165 Hz/,
    )
    assert.match(text, /unconfirmed \(no floor\)/)
    assert.doesNotMatch(text, /\| better \|/)
  })

  await it('names the rows a stored floor does not cover', () => {
    const withFloor = { ...meta, noiseSource: 'a test' }
    assert.match(
      floorWarning(withFloor, rows),
      /^1 row has no stored noise floor/,
    )
    const covered = rows.map((row) => ({ ...row, noise: 0.02 }))
    assert.equal(floorWarning(withFloor, covered), undefined)
  })

  await it('has nothing to say in an A-versus-A run or a one-sided one', () => {
    assert.equal(floorWarning({ ...meta, sameBuild: true }, rows), undefined)
    const oneSided = { ...meta, sides: { a: meta.sides.a } }
    assert.equal(floorWarning(oneSided, rows), undefined)
  })
})

await describe('information-only rows', async () => {
  const panel = {
    ...throughput,
    id: 'gpu.4k.ifsMs',
    label: 'Debug panel: IFS pass, 4k',
    direction: 'lower-is-better',
    pacing: 'gpu',
    info: 'the panel holds one stale value',
  }
  const rows = analyze({
    metrics: [panel, throughput],
    runsA: runsOf([100, 101, 99, 100, 102]),
    runsB: runsOf([110, 111, 109, 112, 110]),
    noise: { 'gpu.4k.ifsMs': 0.01, 'lab.x': 0.02 },
  })

  await it('keeps the numbers but gives no verdict', () => {
    const row = rows.find((candidate) => candidate.id === 'gpu.4k.ifsMs')
    assert.ok(row.p < 0.05 && row.delta > 0.01)
    assert.equal(row.verdict.kind, 'info')
    assert.equal(row.verdict.text, 'information only')
  })

  await it('says why in the report', () => {
    const text = markdownReport({
      meta: {
        startedAt: '2026-12-10T00:00:00.000Z',
        elapsedMs: 1000,
        mode: 'headless',
        runs: 5,
        warmup: 1,
        sides: {
          a: { kind: 'ref', spec: 'main', short: 'aaaa', subject: 'A' },
          b: { kind: 'ref', spec: 'b', short: 'bbbb', subject: 'B' },
        },
        rafHz: 60,
        noiseSource: 'a test',
      },
      rows,
      invalidRuns: [],
      notes: [],
    })
    assert.match(text, /## Information only/)
    assert.match(
      text,
      /- Debug panel: IFS pass, 4k: the panel holds one stale value/,
    )
  })
})

await describe('splitByRate', async () => {
  const rateOf = (run) => run.hz
  const runsAt = (...rates) => rates.map((hz) => ({ hz }))

  await it('keeps every run of a steady set', () => {
    const { rate, offRate } = splitByRate(runsAt(60, 60.1, 59.9), rateOf)
    assert.equal(rate, 60)
    assert.deepEqual(offRate, [])
  })

  await it('finds the runs a hidden window made at a lower rate', () => {
    const runs = runsAt(165.1, 165, 60, 165.1, 164.9, 165, 60.1)
    const { rate, onRate, offRate } = splitByRate(runs, rateOf)
    assert.equal(rate, 165)
    assert.deepEqual(offRate.map(rateOf), [60, 60.1])
    assert.equal(onRate.length, 5)
  })

  await it('leaves every run out of an even split between two rates', () => {
    const { offRate } = splitByRate(runsAt(165, 165, 60, 60), rateOf)
    assert.equal(offRate.length, 4)
  })

  await it('keeps a run whose rate was not measured', () => {
    const { offRate } = splitByRate(runsAt(60, undefined, 60), rateOf)
    assert.deepEqual(offRate, [])
  })
})

await describe('noise floor keys', async () => {
  await it('names a floor after the browser mode and the rounded rate', () => {
    assert.equal(noiseKey('headed', 165.08), 'headed-165')
    assert.equal(noiseKey('headed', 60.2), 'headed-60')
    assert.equal(noiseKey('headless', 59.94), 'headless-60')
    assert.equal(noiseKey('headless', undefined), undefined)
  })
})

await describe('errorNotes', async () => {
  const run = (side, startup, gpu) => ({ side, startup, gpu })
  const threw = 'TypeError: x is undefined'
  const invalid = 'uncaptured: Binding size is too small'

  await it('says nothing when no page failed', () => {
    const clean = { pageErrors: [], bench: { errors: [] } }
    assert.deepEqual(errorNotes([run('a', clean), run('b', clean)]), [])
    assert.deepEqual(errorNotes([{ side: 'a' }]), [])
  })

  await it('names each error once per side, with the runs that had it', () => {
    const bad = { pageErrors: [threw, threw], bench: { errors: [] } }
    const at4k = { '4k': { pageErrors: [], bench: { errors: [invalid] } } }
    assert.deepEqual(
      errorNotes([run('a'), run('b', bad), run('b', bad, at4k), run('a')]),
      [
        `Error on side B in 2 of 2 runs, startup: ${threw}`,
        `Error on side B in 1 of 2 runs, gpu: ${invalid}`,
      ],
    )
  })

  await it('keeps the list short', () => {
    const many = Array.from({ length: 14 }, (_, index) => `error ${index}`)
    const notes = errorNotes([run('a', { pageErrors: many })])
    assert.equal(notes.length, 11)
    assert.equal(notes.at(-1), '4 more errors are in report.json.')
  })
})

await describe('analyze with runs at another frame rate', async () => {
  const paced = { ...throughput, id: 'ui.x', label: 'UI X', pacing: 'raf' }
  const at = (hz, value) => ({ hz, value })

  await it('leaves them out of rAF-paced rows and keeps them elsewhere', () => {
    const runsA = [at(165, 10), at(165, 10), at(165, 10), at(60, 40)]
    const runsB = [at(165, 10), at(165, 10), at(165, 10), at(60, 40)]
    const offRate = new Set([runsA[3], runsB[3]])
    const rows = analyze({
      metrics: [paced, throughput],
      runsA,
      runsB,
      offRate,
    })
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
    assert.equal(byId['ui.x'].a.n, 3)
    assert.equal(byId['ui.x'].a.max, 10)
    assert.equal(byId['lab.x'].a.n, 4)
  })

  await it('gives rAF-paced rows no verdict with fewer than 3 runs a side', () => {
    const runsA = [at(165, 10), at(165, 11), at(60, 30), at(60, 31)]
    const runsB = [at(165, 20), at(165, 21), at(60, 40), at(60, 41)]
    const offRate = new Set([runsA[2], runsA[3], runsB[2], runsB[3]])
    const [pacedRow, labRow] = analyze({
      metrics: [paced, throughput],
      runsA,
      runsB,
      offRate,
    })
    assert.equal(pacedRow.verdict.kind, 'mixed-rate')
    assert.notEqual(labRow.verdict.kind, 'mixed-rate')
  })
})

await describe('floorPlan', async () => {
  const runs = (count) =>
    Array.from({ length: count }, (_, index) => ({ index }))

  await it('stores the floor when every run is at one rate', () => {
    const plan = floorPlan({
      runsA: runs(5),
      runsB: runs(5),
      offRate: new Set(),
    })
    assert.deepEqual(plan.kept, { a: 5, b: 5 })
    assert.equal(plan.enough, true)
    assert.equal(plan.mixedRates, false)
  })

  await it('stores it for the rate most runs kept when each side has enough', () => {
    const runsA = runs(5)
    const runsB = runs(5)
    const plan = floorPlan({ runsA, runsB, offRate: new Set([runsB[3]]) })
    assert.deepEqual(plan.kept, { a: 5, b: 4 })
    assert.equal(plan.enough, true)
    assert.equal(plan.mixedRates, true)
  })

  await it('refuses when a side has too few runs left at that rate', () => {
    const runsA = runs(5)
    const runsB = runs(5)
    const offRate = new Set([runsA[0], runsA[1], runsA[2]])
    const plan = floorPlan({ runsA, runsB, offRate })
    assert.deepEqual(plan.kept, { a: 2, b: 5 })
    assert.ok(plan.kept.a < MIN_RUNS_AT_RATE)
    assert.equal(plan.enough, false)
  })
})
