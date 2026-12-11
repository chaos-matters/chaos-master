// Tests for the startup suite's metrics in scripts/bench/lib/suites/startup.mjs.
// Run with `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { metrics } from './lib/suites/startup.mjs'

const byId = Object.fromEntries(metrics().map((entry) => [entry.id, entry]))

/** One startup run as the suite records it, with what a test needs. */
function runWith({
  cdp = {},
  longTasks = [],
  windowEndMs = 3600,
  pipelines = [],
  canvases = [],
  firstFrame = { id: 2 },
} = {}) {
  return {
    startup: {
      ok: true,
      windowEndMs,
      firstFrame,
      cdp: { atFirstFrame: cdp, atWindowEnd: {} },
      bench: { longTasks, pipelines, canvases },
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

await describe('the wait for the editor canvas', async () => {
  const run = runWith({
    pipelines: [
      { label: 'blur', atMs: 120 },
      { label: 'IFS-PIP-1', atMs: 529.7 },
      { label: 'IFS-PIP-2', atMs: 610 },
    ],
    canvases: [
      { id: 0, width: 385, height: 192, firstSubmitMs: 299.8 },
      { id: 1, width: 385, height: 192, firstSubmitMs: 307.1 },
      { id: 2, width: 1920, height: 1080, firstSubmitMs: 539 },
      { id: 3, width: 385, height: 192 },
    ],
  })

  await it('times the first pipeline labelled IFS', () => {
    assert.equal(byId['startup.ifsPipelineAt'].extract(run), 529.7)
  })

  await it('measures from the first frame of any other canvas to it', () => {
    const gap = byId['startup.smallFrameToIfsPipeline'].extract(run)
    assert.ok(Math.abs(gap - 229.9) < 1e-9, String(gap))
  })

  await it('has no value without an IFS pipeline or another canvas', () => {
    assert.equal(byId['startup.ifsPipelineAt'].extract(runWith()), undefined)
    const alone = runWith({
      pipelines: [{ label: 'IFS-PIP-1', atMs: 500 }],
      canvases: [{ id: 2, firstSubmitMs: 510 }],
    })
    assert.equal(
      byId['startup.smallFrameToIfsPipeline'].extract(alone),
      undefined,
    )
  })
})
