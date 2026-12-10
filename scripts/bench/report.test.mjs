// Tests for the comparison in scripts/bench/lib/report.mjs and the noise
// floor in lib/stats.mjs. Run with `node --test scripts/bench/*.test.mjs`
// (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { analyze, markdownReport, noiseFromRows, tableRows, } from './lib/report.mjs'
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
