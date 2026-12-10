// Tests for the startup suite's metrics in scripts/bench/lib/suites/startup.mjs.
// Run with `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { metrics } from './lib/suites/startup.mjs'

const byId = Object.fromEntries(metrics().map((entry) => [entry.id, entry]))

/** One startup run as the suite records it, with what a test needs. */
function runWith({ cdp = {}, longTasks = [], windowEndMs = 3600 } = {}) {
  return {
    startup: {
      ok: true,
      windowEndMs,
      cdp: { atFirstFrame: cdp, atWindowEnd: {} },
      bench: { longTasks },
    },
  }
}

await describe('startup metrics', async () => {
  await it('reads main-thread task time to first frame, which has no threshold', () => {
    const row = byId['startup.taskToFirstFrameMs']
    assert.ok(row, 'startup.taskToFirstFrameMs exists')
    assert.equal(row.info, undefined)
    assert.equal(row.extract(runWith({ cdp: { TaskDuration: 0.264 } })), 264)
    assert.equal(row.extract(runWith()), undefined)
  })

  await it('shows the long-task rows for information only', () => {
    const run = runWith({
      longTasks: [
        { startMs: 100, ms: 51 },
        { startMs: 180, ms: 93 },
        { startMs: 4000, ms: 70 },
      ],
    })
    for (const id of ['startup.longTasks', 'startup.longTaskMs']) {
      assert.match(byId[id].info, /only tasks over 50 ms/, id)
    }
    assert.equal(byId['startup.longTasks'].extract(run), 2)
    assert.equal(byId['startup.longTaskMs'].extract(run), 144)
  })
})
