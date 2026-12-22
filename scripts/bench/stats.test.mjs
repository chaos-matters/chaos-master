// Tests for scripts/bench/lib/stats.mjs and lib/table.mjs, the statistics and
// tables of the benchmark report. Run with
// `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mad, median, minimumPValue, permutationTest, quantile, relativeDelta, summarize, verdict, } from './lib/stats.mjs'
import { formatDelta, formatP, formatSpread, formatTable, formatValue, markdownTable, } from './lib/table.mjs'

await describe('summaries', async () => {
  await it('takes the median of odd and even counts', () => {
    assert.equal(median([3, 1, 2]), 2)
    assert.equal(median([4, 1, 3, 2]), 2.5)
    assert.equal(median([]), undefined)
  })

  await it('interpolates quantiles the way numpy does by default', () => {
    assert.equal(quantile([1, 2, 3, 4, 5], 0.25), 2)
    assert.equal(quantile([1, 2, 3, 4], 0.9), 3.7)
  })

  await it('ignores values that are not finite numbers', () => {
    assert.equal(median([1, Number.NaN, 3, undefined, Infinity]), 2)
  })

  await it('reports the spread robustly', () => {
    const s = summarize([10, 11, 12, 13, 100])
    assert.equal(s.median, 12)
    assert.equal(s.min, 10)
    assert.equal(s.max, 100)
    assert.equal(mad([10, 11, 12, 13, 100]), 1)
    assert.equal(s.relativeMad, 1 / 12)
  })

  await it('gives the relative delta of medians', () => {
    assert.equal(relativeDelta([100, 100, 100], [110, 110, 110]), 0.1)
    assert.equal(relativeDelta([], [1]), undefined)
  })
})

await describe('permutationTest', async () => {
  await it('is exact for five runs a side', () => {
    // Fully separated samples: only the observed labelling and its mirror
    // are as extreme, out of C(10,5) = 252.
    const p = permutationTest([1, 2, 3, 4, 5], [11, 12, 13, 14, 15])
    assert.equal(p, 2 / 252)
    assert.equal(minimumPValue(5, 5), 2 / 252)
  })

  await it('finds nothing in identical samples', () => {
    assert.equal(permutationTest([5, 5, 5], [5, 5, 5]), 1)
  })

  await it('finds nothing in interleaved samples', () => {
    const p = permutationTest([1, 3, 5, 7, 9], [2, 4, 6, 8, 10])
    assert.ok(p > 0.5, `p = ${p}`)
  })

  await it('needs two runs a side', () => {
    assert.equal(permutationTest([1], [2, 3]), undefined)
  })

  await it('is reproducible in Monte Carlo mode', () => {
    const a = Array.from({ length: 30 }, (_, index) => index)
    const b = Array.from({ length: 30 }, (_, index) => index + 3)
    const first = permutationTest(a, b, { exactLimit: 10 })
    assert.equal(permutationTest(a, b, { exactLimit: 10 }), first)
    assert.ok(first > 0 && first <= 1)
  })
})

await describe('verdict', async () => {
  await it('calls a significant drop in time better', () => {
    assert.equal(
      verdict({
        delta: -0.2,
        p: 0.008,
        noise: 0.05,
        direction: 'lower-is-better',
      }).kind,
      'better',
    )
    assert.equal(
      verdict({
        delta: -0.2,
        p: 0.008,
        noise: 0.05,
        direction: 'higher-is-better',
      }).kind,
      'worse',
    )
  })

  await it('reads a difference that rests on p alone as unconfirmed', () => {
    // Two groups of runs of one build differed in JS heap by 0.2% with
    // p = 0.016: p says the groups differ, not that the code made them.
    for (const direction of [
      'lower-is-better',
      'higher-is-better',
      'neutral',
    ]) {
      const result = verdict({ delta: -0.002, p: 0.016, direction })
      assert.equal(result.kind, 'unconfirmed', direction)
      assert.equal(result.text, 'unconfirmed (no floor)')
    }
  })

  await it('keeps a delta inside the noise floor inside the noise', () => {
    const result = verdict({
      delta: 0.03,
      p: 0.008,
      noise: 0.05,
      direction: 'lower-is-better',
    })
    assert.equal(result.kind, 'noise')
    assert.equal(result.text, 'inside the noise')
  })

  await it('keeps a delta with a high p inside the noise', () => {
    assert.equal(
      verdict({ delta: 0.5, p: 0.3, direction: 'lower-is-better' }).kind,
      'noise',
    )
  })

  await it('says when it cannot tell', () => {
    assert.equal(verdict({ delta: undefined }).kind, 'no-data')
    assert.equal(verdict({ delta: 0, p: 1 }).kind, 'same')
    assert.equal(verdict({ delta: 0.1, p: undefined }).kind, 'unknown')
  })
})

await describe('tables', async () => {
  await it('aligns text left and numbers right', () => {
    const text = formatTable(
      ['Metric', 'n'],
      [
        ['first frame', '5'],
        ['fcp', '12'],
      ],
    )
    assert.equal(
      text,
      [
        'Metric        n',
        '-----------  --',
        'first frame   5',
        'fcp          12',
      ].join('\n'),
    )
  })

  await it('escapes pipes in Markdown cells', () => {
    assert.equal(markdownTable(['a'], [['x|y']]), '| a |\n| --- |\n| x\\|y |')
  })

  await it('formats values in their units', () => {
    assert.equal(formatValue(12.345, 'ms'), '12.3 ms')
    assert.equal(formatValue(1234.5, 'ms'), '1235 ms')
    assert.equal(formatValue(2048, 'bytes'), '2.0 KiB')
    assert.equal(formatValue(3 * 1024 * 1024, 'bytes'), '3.00 MiB')
    assert.equal(formatValue(2.5e9, 'points/s'), '2.500 G/s')
    assert.equal(formatValue(undefined, 'ms'), '-')
  })

  await it('signs deltas and drops a negative zero', () => {
    assert.equal(formatDelta(0.034), '+3.4%')
    assert.equal(formatDelta(-0.25), '-25%')
    assert.equal(formatDelta(-0.00001), '0.0%')
    assert.equal(formatDelta(undefined), '-')
  })

  await it('shows the median with its range', () => {
    assert.equal(
      formatSpread(summarize([10, 12, 11]), 'ms'),
      '11.0 ms (10.0 ms-12.0 ms)',
    )
    assert.equal(formatSpread(summarize([7]), 'count'), '7')
  })

  await it('formats p-values', () => {
    assert.equal(formatP(0.0079), '0.008')
    assert.equal(formatP(0.0001), '<0.001')
  })
})

await describe('ranks', async () => {
  await it('shares the mean rank between ties', async () => {
    const { ranks } = await import('./lib/stats.mjs')
    assert.deepEqual(ranks([10, 20, 20, 5]), [2, 3.5, 3.5, 1])
  })
})
