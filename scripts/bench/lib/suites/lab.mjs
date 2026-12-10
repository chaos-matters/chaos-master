// Benchmark Lab suite: the Lab's own queue-fenced throughput of the current
// renderer over its default flames, driven through its UI.
/* global indexedDB -- used only inside functions that run in the page */
import { newBenchContext } from '../browser.mjs'
import { metric, readBench, readShaders, sum } from './common.mjs'

/** In the page: every saved Benchmark Lab result, from its IndexedDB. */
function readLabResults() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('chaos-master-benchmark-results')
    request.onerror = () => {
      reject(new Error(`IndexedDB open failed: ${request.error?.message}`))
    }
    request.onsuccess = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('entries')) {
        resolve([])
        return
      }
      const all = db.transaction('entries').objectStore('entries').getAll()
      all.onerror = () => {
        reject(new Error(`IndexedDB read failed: ${all.error?.message}`))
      }
      all.onsuccess = () => {
        resolve(
          all.result.map((entry) => ({
            flameId: entry.manifest?.workload?.flame?.id,
            flame: entry.manifest?.workload?.label,
            width: entry.manifest?.workload?.width,
            protocol: entry.manifest?.protocol?.id,
            status: entry.result?.status,
            candidates: (entry.result?.candidates ?? []).map((candidate) => ({
              id: candidate.candidateId,
              valid: candidate.validSampleCount,
              invalid: candidate.invalidSampleCount,
              median: candidate.throughput?.median,
              cv: candidate.throughput?.cv,
            })),
            samples: (entry.result?.samples ?? [])
              .filter((sample) => sample.phase === 'measured')
              .map((sample) => ({
                throughput: sample.throughput,
                elapsedMs: sample.elapsedMs,
                status: sample.status,
              })),
          })),
        )
      }
    }
  })
}

/**
 * The Benchmark Lab's own measurement: queue-fenced throughput of the
 * current renderer over its default flame set, driven through its UI.
 */
export async function run({ browser, origin, protocol, log }) {
  const context = await newBenchContext(browser, {
    viewport: { width: 1600, height: 1000 },
  })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)))
  try {
    await page.goto(`${origin}/benchmarks`, {
      waitUntil: 'load',
      timeout: 60_000,
    })
    await page
      .getByText('Local GPU ready', { exact: true })
      .waitFor({ timeout: 30_000 })
    await page
      .getByRole('radio', { name: 'Current renderer', exact: true })
      .click()
    const protocolLabel = protocol === 'standard' ? 'Standard' : 'Quick'
    await page
      .getByRole('group', { name: 'Benchmark protocol' })
      .getByRole('button', { name: protocolLabel, exact: true })
      .click()
    const runButton = page.getByRole('button', {
      name: 'Run benchmark plan',
      exact: true,
    })
    const startedAt = Date.now()
    await runButton.click()
    await page
      .getByRole('button', { name: 'Cancel cleanly', exact: true })
      .waitFor({ timeout: 15_000 })
    await runButton.waitFor({ timeout: 600_000 })
    const elapsedMs = Date.now() - startedAt
    const results = await page.evaluate(readLabResults)
    const bench = await page.evaluate(readBench)
    const shaders = await readShaders(page)
    log(
      `    lab: ${results.length} flame results in ${(elapsedMs / 1000).toFixed(0)} s`,
    )
    return {
      ok: results.length > 0,
      elapsedMs,
      results,
      bench,
      shaders,
      pageErrors,
    }
  } finally {
    await context.close()
  }
}

export function metrics(runs) {
  const flames = new Map()
  for (const run of runs) {
    for (const result of run.lab?.results ?? []) {
      if (result.flameId && !flames.has(result.flameId))
        flames.set(result.flameId, result.flame)
    }
  }
  const perFlame = [...flames.entries()]
    .sort()
    .map(([flameId, label]) =>
      metric(
        `lab.${flameId}`,
        `Lab throughput: ${label}`,
        'points/s',
        'higher-is-better',
        'queue',
        (run) =>
          run.lab?.results?.find((result) => result.flameId === flameId)
            ?.candidates?.[0]?.median,
      ),
    )
  if (perFlame.length === 0) return []
  const geomean = metric(
    'lab.geomean',
    'Lab throughput, geometric mean',
    'points/s',
    'higher-is-better',
    'queue',
    (run) => {
      const values = perFlame.map((definition) => definition.extract(run))
      if (values.some((value) => !Number.isFinite(value) || value <= 0))
        return undefined
      return Math.exp(sum(values.map(Math.log)) / values.length)
    },
  )
  return [geomean, ...perFlame]
}
