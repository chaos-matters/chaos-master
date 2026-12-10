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

  await it('switches the browser mode for agents', () => {
    assert.equal(parseArgs(['--headless']).browser, 'headless')
    assert.equal(parseArgs(['--agent-window']).browser, 'agent-window')
  })

  await it('refuses mistakes instead of guessing', () => {
    assert.throws(() => parseArgs(['--runs', '0']), /positive integer/)
    assert.throws(() => parseArgs(['--suites', 'wgsl,nope']), /unknown: nope/)
    assert.throws(() => parseArgs(['--colour']), /unknown option --colour/)
    assert.throws(() => parseArgs(['--a']), /needs a value/)
    assert.throws(() => parseArgs(['main']), /unexpected argument/)
    assert.throws(() => parseArgs(['--deadline-min', '200']), /at most 115/)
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
      '--headless',
      '--agent-window',
      '--lab-protocol',
    ]) {
      assert.ok(HELP.includes(option), option)
    }
  })
})

await describe('browserModeProblem', async () => {
  await it('opens a regular window by default outside an agent session', () => {
    assert.equal(browserModeProblem(parseArgs([]), {}), undefined)
  })

  await it('makes an agent session choose the window mode', () => {
    const agent = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }
    assert.match(
      browserModeProblem(parseArgs([]), agent),
      /--headless or --agent-window/,
    )
    for (const flag of ['--headless', '--agent-window', '--headed']) {
      assert.equal(
        browserModeProblem(parseArgs([flag]), agent),
        undefined,
        flag,
      )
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
