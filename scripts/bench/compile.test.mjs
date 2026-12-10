// Tests for the Dawn trace totals of scripts/bench/lib/suites/compile.mjs.
// Run with `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { coveredTime, dawnTotals } from './lib/suites/compile.mjs'

/** A complete ('X') trace event on the GPU process main thread by default. */
function event(name, ts, dur, tid = 1) {
  return { ph: 'X', name, pid: 1, tid, ts, dur }
}

await describe('dawnTotals', async () => {
  await it('adds up Dawn shader and pipeline events by kind', () => {
    const trace = {
      traceEvents: [
        event('DeviceBase::APICreateShaderModule', 0, 1500),
        event('DeviceBase::APICreateRenderPipeline', 2000, 6000),
        event('tint::spirv::writer::Generate()', 3000, 2500),
        event('DeviceBase::APICreateComputePipeline', 9000, 4000),
        event('VulkanCreateGraphicsPipelines', 20_000, 9000),
        {
          ph: 'B',
          name: 'DeviceBase::APICreateRenderPipeline',
          pid: 1,
          tid: 1,
          ts: 30_000,
        },
        {
          ph: 'M',
          name: 'thread_name',
          pid: 1,
          tid: 1,
          args: { name: 'CrGpuMain' },
        },
      ],
    }
    assert.deepEqual(dawnTotals(trace), {
      shaderModules: { count: 1, ms: 1.5 },
      pipelines: { count: 2, ms: 10 },
      tint: { count: 1, ms: 2.5 },
    })
  })

  await it('counts nested time once and adds time on other threads', () => {
    const trace = [
      // An async pipeline compiled inside the API call.
      event('DeviceBase::APICreateRenderPipelineAsync', 0, 5000),
      event('CreateRenderPipelineAsyncTask::Run', 1000, 3000),
      // One compiled later, on a worker thread.
      event('DeviceBase::APICreateComputePipelineAsync', 10_000, 100),
      event('CreateComputePipelineAsyncTask::Run', 10_050, 4000, 2),
    ]
    assert.deepEqual(dawnTotals(trace).pipelines, { count: 2, ms: 9.1 })
  })

  await it('reads a bare event array and an empty trace', () => {
    assert.equal(dawnTotals([]).pipelines.count, 0)
    assert.equal(dawnTotals({}).tint.ms, 0)
  })
})

await describe('coveredTime', async () => {
  await it('measures the union of overlapping intervals', () => {
    assert.equal(
      coveredTime([
        [4, 8],
        [0, 5],
        [1, 3],
        [10, 12],
      ]),
      10,
    )
    assert.equal(coveredTime([]), 0)
  })
})
