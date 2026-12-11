// Tests for scripts/bench/lib/args.mjs: the options of `pnpm bench` and the
// order runs happen in. Run with `node --test scripts/bench/*.test.mjs`
// (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { browserModeProblem, DEFAULTS, HELP, parseArgs, runSchedule, SUITES, } from './lib/args.mjs'

await describe('parseArgs', async () => {
  await it('defaults to a headed, one-sided run of HEAD', () => {
    const options = parseArgs([])
    assert.equal(options.a, 'HEAD')
    assert.equal(options.b, undefined)
    assert.equal(options.browser, 'headed')
    assert.equal(options.runs, DEFAULTS.runs)
    assert.equal(options.deadlineMin, 120)
    assert.deepEqual(options.suites, SUITES)
  })

  await it('reads both value spellings', () => {
    const options = parseArgs([
      '--a',
      'origin/main',
      '--b=study/typegpu',
      '--runs',
      '3',
      '--warmup=0',
    ])
    assert.equal(options.a, 'origin/main')
    assert.equal(options.b, 'study/typegpu')
    assert.equal(options.runs, 3)
    assert.equal(options.warmup, 0)
  })

  await it('keeps the suite order fixed whatever order they are given in', () => {
    assert.deepEqual(parseArgs(['--suites', 'gpu,wgsl']).suites, [
      'wgsl',
      'gpu',
    ])
  })

  await it('switches the browser mode', () => {
    assert.equal(parseArgs(['--headless']).browser, 'headless')
    const named = parseArgs(['--window-class', 'bench-window'])
    assert.equal(named.browser, 'headed')
    assert.equal(named.windowClass, 'bench-window')
  })

  await it('refuses mistakes instead of guessing', () => {
    assert.throws(() => parseArgs(['--runs', '0']), /positive integer/)
    assert.throws(() => parseArgs(['--suites', 'wgsl,nope']), /unknown: nope/)
    assert.throws(() => parseArgs(['--colour']), /unknown option --colour/)
    assert.throws(() => parseArgs(['--a']), /needs a value/)
    assert.throws(() => parseArgs(['main']), /unexpected argument/)
    assert.throws(
      () => parseArgs(['--headless', '--window-class', 'x']),
      /not with --headless/,
    )
    assert.throws(() => parseArgs(['--window-class', 'a b']), /letters/)
    assert.throws(() => parseArgs(['--deadline-min', '2000']), /at most 1440/)
    assert.throws(
      () => parseArgs(['--lab-protocol', 'rigorous']),
      /quick or standard/,
    )
  })

  await it('documents every option it accepts', () => {
    for (const option of [
      '--a',
      '--b',
      '--runs',
      '--warmup',
      '--suites',
      '--out',
      '--cache-dir',
      '--noise',
      '--port-base',
      '--deadline-min',
      '--expect-adapter',
      '--min-raf-hz',
      '--allow-fallback',
      '--headed',
      '--headless',
      '--window-class',
      '--lab-protocol',
    ]) {
      assert.ok(HELP.includes(option), option)
    }
  })
})

await describe('browserModeProblem', async () => {
  const terminal = { stdinIsTTY: true, env: {} }

  await it('opens a window by default when run from a terminal', () => {
    assert.equal(browserModeProblem(parseArgs([]), terminal), undefined)
  })

  await it('needs the browser mode without a terminal or in CI', () => {
    const contexts = [
      { stdinIsTTY: false, env: {} },
      { stdinIsTTY: undefined, env: {} },
      { stdinIsTTY: true, env: { CI: 'true' } },
    ]
    for (const context of contexts) {
      assert.match(
        browserModeProblem(parseArgs([]), context),
        /--headless, --headed or --window-class/,
      )
      for (const flags of [
        ['--headless'],
        ['--headed'],
        ['--window-class', 'bench-window'],
      ]) {
        assert.equal(
          browserModeProblem(parseArgs(flags), context),
          undefined,
          flags.join(' '),
        )
      }
    }
  })
})

await describe('runSchedule', async () => {
  await it('alternates A B and B A so drift lands on both sides', () => {
    const order = runSchedule({ runs: 4, warmup: 1, twoSided: true }).map(
      (entry) => `${entry.phase[0]}${entry.side}`,
    )
    assert.deepEqual(order, [
      'wa',
      'wb',
      'ma',
      'mb',
      'mb',
      'ma',
      'ma',
      'mb',
      'mb',
      'ma',
    ])
  })

  await it('runs one side alone for a baseline', () => {
    const schedule = runSchedule({ runs: 2, warmup: 1, twoSided: false })
    assert.deepEqual(
      schedule.map((entry) => entry.side),
      ['a', 'a', 'a'],
    )
    assert.deepEqual(
      schedule.map((entry) => entry.phase),
      ['warmup', 'measured', 'measured'],
    )
  })
})
