// The metrics a run yields. Each suite in lib/suites/ declares its own; the
// pacing classes (what sets a number's floor) are described in
// lib/suites/common.mjs, and these are their short names in the report.

export { metricsFor } from './suites/index.mjs'

export const PACING_NOTES = {
  gpu: 'GPU timestamps',
  'gpu-process': 'GPU process CPU',
  queue: 'queue-fenced',
  raf: 'rAF-paced',
  main: 'main thread',
  exact: 'exact',
}
