// Tests for scripts/bench/lib/serve.mjs (how a request path maps to a file
// of the build) and lib/bundle.mjs (bundle totals). Run with
// `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { measureBundle } from './lib/bundle.mjs'
import { resolveRequestPath } from './lib/serve.mjs'

const root = mkdtempSync(join(tmpdir(), 'bench-serve-'))
mkdirSync(join(root, 'assets'))
mkdirSync(join(root, 'benchmarks'))
writeFileSync(
  join(root, 'index.html'),
  '<script type="module" src="./assets/index-AbCdEf12.js"></script>',
)
writeFileSync(join(root, 'benchmarks', 'index.html'), 'lab')
writeFileSync(
  join(root, 'assets', 'index-AbCdEf12.js'),
  'console.log(1)\n'.repeat(50),
)
writeFileSync(join(root, 'assets', 'index-ZyXwVu98.css'), 'body{}')
after(() => {
  rmSync(root, { recursive: true, force: true })
})

await describe('resolveRequestPath', async () => {
  await it('serves files, folder indexes and the SPA fallback', () => {
    assert.equal(
      resolveRequestPath(root, '/assets/index-AbCdEf12.js?v=1'),
      join(root, 'assets', 'index-AbCdEf12.js'),
    )
    assert.equal(
      resolveRequestPath(root, '/benchmarks'),
      join(root, 'benchmarks', 'index.html'),
    )
    assert.equal(
      resolveRequestPath(root, '/benchmarks/'),
      join(root, 'benchmarks', 'index.html'),
    )
    assert.equal(resolveRequestPath(root, '/'), join(root, 'index.html'))
    assert.equal(
      resolveRequestPath(root, '/some/app/route'),
      join(root, 'index.html'),
    )
  })

  await it('answers a missing asset with nothing rather than index.html', () => {
    assert.equal(resolveRequestPath(root, '/assets/missing.js'), undefined)
  })

  await it('never leaves the build folder', () => {
    for (const path of [
      '/../../etc/passwd',
      '/%2e%2e/%2e%2e/etc/hosts',
      '/..%2f..%2fetc/hosts',
    ]) {
      const file = resolveRequestPath(root, path)
      assert.ok(
        file === undefined || file.startsWith(`${root}/`),
        `${path} -> ${file}`,
      )
    }
  })
})

await describe('measureBundle', async () => {
  await it('totals JS and CSS and the entry index.html loads', () => {
    const bundle = measureBundle(root)
    assert.equal(bundle.total.js.raw, 'console.log(1)\n'.length * 50)
    assert.ok(bundle.total.js.gzip < bundle.total.js.raw)
    assert.equal(bundle.total.css.raw, 6)
    assert.deepEqual(Object.keys(bundle.chunks).sort(), [
      'assets/index.css',
      'assets/index.js',
    ])
    assert.deepEqual(bundle.initial.files, ['assets/index.js'])
  })
})
