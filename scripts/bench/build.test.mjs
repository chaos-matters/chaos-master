// Tests for scripts/bench/lib/build.mjs: a build step stops at the runner's
// deadline. Run with `node --test scripts/bench/*.test.mjs` (part of
// `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runCommand } from './lib/build.mjs'

const quiet = () => {}

await describe('runCommand', async () => {
  await it('returns what a step printed', () => {
    const result = runCommand(
      process.execPath,
      ['-e', 'console.log("built")'],
      {},
      quiet,
    )
    assert.equal(result.stdout.trim(), 'built')
  })

  await it('stops a step that is still running at the deadline', () => {
    const started = Date.now()
    assert.throws(
      () =>
        runCommand(
          process.execPath,
          ['-e', 'setTimeout(() => {}, 20000)'],
          { deadlineAt: Date.now() + 300 },
          quiet,
        ),
      (error) => error.code === 'DEADLINE' && /deadline/.test(error.message),
    )
    assert.ok(Date.now() - started < 10_000)
  })
})
