// Statistics for a before/after benchmark: robust summaries of a handful of
// runs, the relative delta of medians, an exact rank-sum permutation test, and the
// verdict that puts a delta next to the measured noise floor.
//
// Pure functions only; scripts/bench/stats.test.mjs covers them.

function sorted(values) {
  return [...values].sort((a, b) => a - b)
}

function finite(values) {
  return values.filter(
    (value) => typeof value === 'number' && Number.isFinite(value),
  )
}

/** Linear-interpolated quantile (R type 7, numpy's default). */
export function quantile(values, q) {
  const xs = sorted(finite(values))
  if (xs.length === 0) return undefined
  const position = (xs.length - 1) * q
  const low = Math.floor(position)
  const high = Math.ceil(position)
  return xs[low] + (xs[high] - xs[low]) * (position - low)
}

export function median(values) {
  return quantile(values, 0.5)
}

export function mean(values) {
  const xs = finite(values)
  if (xs.length === 0) return undefined
  return xs.reduce((sum, value) => sum + value, 0) / xs.length
}

/** Median absolute deviation (unscaled). */
export function mad(values) {
  const xs = finite(values)
  if (xs.length === 0) return undefined
  const m = median(xs)
  return median(xs.map((value) => Math.abs(value - m)))
}

export function summarize(values) {
  const xs = finite(values)
  if (xs.length === 0) return { n: 0 }
  const m = median(xs)
  const average = mean(xs)
  const deviation =
    xs.length > 1
      ? Math.sqrt(
          xs.reduce((sum, value) => sum + (value - average) ** 2, 0) /
            (xs.length - 1),
        )
      : 0
  return {
    n: xs.length,
    median: m,
    mean: average,
    min: Math.min(...xs),
    max: Math.max(...xs),
    p25: quantile(xs, 0.25),
    p75: quantile(xs, 0.75),
    mad: mad(xs),
    // Relative spread: MAD over the median, the robust analogue of the CV.
    relativeMad: m === 0 ? undefined : mad(xs) / Math.abs(m),
    cv: average === 0 ? undefined : deviation / Math.abs(average),
  }
}

/** (median(b) - median(a)) / |median(a)|, or undefined without data. */
export function relativeDelta(a, b) {
  const ma = median(a)
  const mb = median(b)
  if (ma === undefined || mb === undefined || ma === 0) return undefined
  return (mb - ma) / Math.abs(ma)
}

/** Every way to choose k of n indexes, as arrays. */
function* combinations(n, k, start = 0, prefix = []) {
  if (prefix.length === k) {
    yield prefix
    return
  }
  for (let index = start; index <= n - (k - prefix.length); index += 1) {
    yield* combinations(n, k, index + 1, [...prefix, index])
  }
}

function binomial(n, k) {
  let result = 1
  for (let index = 1; index <= k; index += 1) {
    result = (result * (n - k + index)) / index
  }
  return Math.round(result)
}

/** Small seeded PRNG (mulberry32) so Monte Carlo p-values are reproducible. */
function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Ranks of `values` (1-based), ties sharing their mean rank. */
export function ranks(values) {
  const order = values
    .map((value, index) => ({ value, index }))
    .sort((x, y) => x.value - y.value)
  const out = new Array(values.length)
  for (let start = 0; start < order.length; ) {
    let end = start
    while (
      end + 1 < order.length &&
      order[end + 1].value === order[start].value
    )
      end += 1
    const rank = (start + end) / 2 + 1
    for (let position = start; position <= end; position += 1)
      out[order[position].index] = rank
    start = end + 1
  }
  return out
}

/**
 * Two-sided Mann-Whitney (rank-sum) test by permutation: how often a random
 * relabelling of the pooled runs puts the rank sum at least as far from its
 * expectation as the observed one. Exact when the number of relabellings is
 * at most `exactLimit` (C(10,5) = 252 for five runs a side), Monte Carlo
 * otherwise. Ranks make it robust to one wild run, and unlike a difference
 * of medians it does not tie on most relabellings. Returns undefined when
 * either side has fewer than 2 runs.
 */
export function permutationTest(
  a,
  b,
  { exactLimit = 50_000, samples = 20_000, seed = 0x5eed } = {},
) {
  const xa = finite(a)
  const xb = finite(b)
  if (xa.length < 2 || xb.length < 2) return undefined
  const pooledRanks = ranks([...xa, ...xb])
  const expected = (xa.length * (pooledRanks.length + 1)) / 2
  const statistic = (indexesOfA) =>
    Math.abs(
      indexesOfA.reduce((total, index) => total + pooledRanks[index], 0) -
        expected,
    )
  const observed = statistic(xa.map((_, index) => index))
  const tolerance = 1e-9

  const total = binomial(pooledRanks.length, xa.length)
  let extreme = 0
  if (total <= exactLimit) {
    for (const indexes of combinations(pooledRanks.length, xa.length)) {
      if (statistic(indexes) >= observed - tolerance) extreme += 1
    }
    return extreme / total
  }
  const random = mulberry32(seed)
  for (let sample = 0; sample < samples; sample += 1) {
    const indexes = pooledRanks.map((_, index) => index)
    for (let index = indexes.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1))
      ;[indexes[index], indexes[swap]] = [indexes[swap], indexes[index]]
    }
    if (statistic(indexes.slice(0, xa.length)) >= observed - tolerance)
      extreme += 1
  }
  // Include the observed labelling itself (Phipson and Smyth).
  return (extreme + 1) / (samples + 1)
}

/**
 * The noise floor of a same-build comparison: the `q` quantile of the
 * relative delta of medians over every way of splitting the pooled runs into
 * groups of the same sizes (a seeded sample of splits when there are too many
 * to list). With both groups from one build, any delta is noise, so this is
 * the delta two such groups reach by chance. Unlike the single delta one
 * A-versus-A run happens to show, it uses every run's spread.
 */
export function sameBuildNoise(
  a,
  b,
  { q = 0.95, exactLimit = 50_000, samples = 20_000, seed = 0x5eed } = {},
) {
  const xa = finite(a)
  const xb = finite(b)
  if (xa.length < 2 || xb.length < 2) return undefined
  const pooled = [...xa, ...xb]
  const deltas = []
  const deltaOf = (indexesOfA) => {
    const inA = new Set(indexesOfA)
    const groupA = pooled.filter((_, index) => inA.has(index))
    const groupB = pooled.filter((_, index) => !inA.has(index))
    const delta = relativeDelta(groupA, groupB)
    if (Number.isFinite(delta)) deltas.push(Math.abs(delta))
  }
  if (binomial(pooled.length, xa.length) <= exactLimit) {
    for (const indexes of combinations(pooled.length, xa.length))
      deltaOf(indexes)
  } else {
    const random = mulberry32(seed)
    for (let sample = 0; sample < samples; sample += 1) {
      const indexes = pooled.map((_, index) => index)
      for (let index = indexes.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1))
        ;[indexes[index], indexes[swap]] = [indexes[swap], indexes[index]]
      }
      deltaOf(indexes.slice(0, xa.length))
    }
  }
  return quantile(deltas, q)
}

/**
 * Smallest p-value an exact permutation test can reach with these run
 * counts: below this, no data could ever look significant.
 */
export function minimumPValue(na, nb) {
  if (na < 2 || nb < 2) return undefined
  return 2 / binomial(na + nb, na)
}

/**
 * The verdict for one metric.
 *
 * - `noise`: the noise floor for this metric as a relative delta (from an
 *   A-versus-A run), or undefined when none was measured.
 * - A delta counts only when the permutation test says p < alpha AND the
 *   delta is larger than the noise floor. p alone is not enough: two groups of
 *   runs of one build can differ with p < alpha. So without a floor, a delta
 *   with p < alpha is `unconfirmed`, never better or worse.
 */
export function verdict({ delta, p, noise, direction, alpha = 0.05 }) {
  if (delta === undefined || Number.isNaN(delta))
    return { kind: 'no-data', text: 'no data' }
  if (delta === 0) return { kind: 'same', text: 'identical' }
  if (p === undefined) return { kind: 'unknown', text: 'too few runs' }
  if (p >= alpha) return { kind: 'noise', text: 'inside the noise' }
  if (noise === undefined)
    return { kind: 'unconfirmed', text: 'unconfirmed (no floor)' }
  if (Math.abs(delta) <= noise)
    return { kind: 'noise', text: 'inside the noise' }
  if (!direction || direction === 'neutral') {
    return { kind: 'changed', text: delta > 0 ? 'higher' : 'lower' }
  }
  const better = direction === 'lower-is-better' ? delta < 0 : delta > 0
  return {
    kind: better ? 'better' : 'worse',
    text: better ? 'better' : 'worse',
  }
}
