// The browser suites, in the order a run does them: which option turns each
// on, which build variant it measures, how it runs and which metrics it yields.
import * as compile from './compile.mjs'
import * as gpu from './gpu.mjs'
import * as lab from './lab.mjs'
import * as startup from './startup.mjs'
import * as ui from './ui.mjs'

export const BROWSER_SUITES = [
  {
    name: 'startup',
    // The shader capture rides on the startup page load.
    wanted: (suites) => suites.has('startup') || suites.has('wgsl'),
    variant: 'prod',
    ...startup,
  },
  {
    name: 'compile',
    wanted: (suites) => suites.has('compile'),
    variant: 'prod',
    ...compile,
  },
  {
    name: 'lab',
    wanted: (suites) => suites.has('lab'),
    variant: 'prod',
    ...lab,
  },
  { name: 'ui', wanted: (suites) => suites.has('ui'), variant: 'prod', ...ui },
  {
    name: 'gpu',
    wanted: (suites) => suites.has('gpu'),
    variant: 'perf',
    ...gpu,
  },
]

/** Every metric the given runs can yield, in report order. */
export function metricsFor(runs) {
  return BROWSER_SUITES.flatMap((suite) => suite.metrics(runs))
}
