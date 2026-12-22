// Tests for scripts/bench/run.mjs as a command: what it refuses before it
// builds or opens anything. Run with `node --test scripts/bench/*.test.mjs`
// (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

await describe('--noise', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bench-run-'))
  after(() => {
    rmSync(root, { recursive: true, force: true })
  })
  const bench = (noise) =>
    spawnSync(
      process.execPath,
      [
        join(import.meta.dirname, 'run.mjs'),
        '--headless',
        '--out',
        join(root, 'out'),
        '--noise',
        noise,
        // Not a ref: a run that takes the file stops here, not in a build.
        '--a',
        'no-such-ref',
      ],
      { encoding: 'utf8', timeout: 20_000 },
    )

  await it('refuses a file it cannot read, before it starts', () => {
    const result = bench(join(root, 'missing.json'))
    assert.equal(result.status, 2)
    assert.match(result.stderr, /--noise.*missing\.json/)
    assert.ok(!existsSync(join(root, 'out')))
  })

  await it('refuses the report of a comparison, which has no floor', () => {
    const file = join(root, 'comparison.json')
    writeFileSync(file, JSON.stringify({ meta: {}, rows: [] }))
    const result = bench(file)
    assert.equal(result.status, 2)
    assert.match(result.stderr, /same ref as A and B/)
  })

  await it('takes the report of an A-versus-A run', () => {
    const file = join(root, 'floor.json')
    writeFileSync(file, JSON.stringify({ meta: {}, noise: { 'lab.x': 0.01 } }))
    const result = bench(file)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /no-such-ref/)
  })
})
