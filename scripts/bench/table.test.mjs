// Tests for scripts/bench/lib/table.mjs: the number formats and tables of the
// report. Run with `node --test scripts/bench/*.test.mjs` (part of
// `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatDelta, formatP, formatSpread, formatTable, formatValue, markdownTable, } from './lib/table.mjs'

await describe('number formats', async () => {
  await it('gives a value in its unit, or a dash when there is none', () => {
    for (const [value, unit, text] of [
      [12.34, 'ms', '12.3 ms'],
      [123.4, 'ms', '123 ms'],
      [512, 'bytes', '512 B'],
      [1536, 'bytes', '1.5 KiB'],
      [3 * 1024 * 1024, 'bytes', '3.00 MiB'],
      [2.5e9, 'points/s', '2.500 G/s'],
      [4.2e7, 'points/s', '42.0 M/s'],
      [59.94, 'Hz', '59.9 Hz'],
      [7, 'count', '7'],
      [undefined, 'ms', '-'],
      [Number.NaN, 'bytes', '-'],
    ])
      assert.equal(formatValue(value, unit), text)
  })

  await it('signs a delta, and never prints minus zero', () => {
    assert.equal(formatDelta(0.034), '+3.4%')
    assert.equal(formatDelta(-0.002), '-0.2%')
    assert.equal(formatDelta(0.25), '+25%')
    assert.equal(formatDelta(-0.0001), '0.0%')
    assert.equal(formatDelta(undefined), '-')
  })

  await it('shows the range of a median only when the runs differ', () => {
    assert.equal(
      formatSpread({ n: 3, median: 12, min: 11.5, max: 13 }, 'ms'),
      '12.0 ms (11.5 ms-13.0 ms)',
    )
    assert.equal(
      formatSpread({ n: 3, median: 12, min: 12, max: 12 }, 'count'),
      '12',
    )
    assert.equal(formatSpread({ n: 0 }, 'ms'), '-')
  })

  await it('gives a p-value to three digits', () => {
    assert.equal(formatP(0.0079), '0.008')
    assert.equal(formatP(0.0004), '<0.001')
    assert.equal(formatP(undefined), '-')
  })
})

await describe('tables', async () => {
  await it('lines numbers up on the right and names on the left', () => {
    assert.equal(
      formatTable(
        ['Chunk', 'A'],
        [
          ['index', '9.5 KiB'],
          ['app', '120.0 KiB'],
        ],
      ),
      [
        'Chunk          A',
        '-----  ---------',
        'index    9.5 KiB',
        'app    120.0 KiB',
      ].join('\n'),
    )
  })

  await it('escapes what would end a Markdown cell', () => {
    assert.equal(
      markdownTable(['a|b'], [['one\ntwo']]),
      ['| a\\|b |', '| --- |', '| one two |'].join('\n'),
    )
  })
})
