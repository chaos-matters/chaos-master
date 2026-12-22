// Tests for scripts/bench/lib/build.mjs: a build step stops at the runner's
// deadline, a ref is built once, and what an interrupted run left behind is
// not taken for a finished step. Run with `node --test scripts/bench/*.test.mjs`
// (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, beforeEach, describe, it } from 'node:test'
import { buildRef, resolveSide, runCommand } from './lib/build.mjs'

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

await describe('buildRef', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bench-build-'))
  const repoRoot = join(root, 'repo')
  const bin = join(root, 'bin')
  const calls = join(root, 'calls.txt')
  const realPath = process.env.PATH
  let cacheDir

  /** Puts a shell script in front of the real program of that name. */
  const fake = (name, body) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args])
  const build = () =>
    buildRef({
      repoRoot,
      cacheDir,
      side: resolveSide('HEAD', repoRoot),
      variant: 'prod',
      log: quiet,
    })

  mkdirSync(join(repoRoot, 'packages', 'app'), { recursive: true })
  mkdirSync(bin)
  writeFileSync(join(repoRoot, 'package.json'), '{}')
  writeFileSync(join(repoRoot, 'packages', 'app', 'package.json'), '{}')
  git('init', '-q')
  git('add', '.')
  git(
    '-c',
    'user.name=bench',
    '-c',
    'user.email=bench@example.com',
    'commit',
    '-qm',
    'a build',
  )

  beforeEach(() => {
    cacheDir = mkdtempSync(join(root, 'cache-'))
    writeFileSync(calls, '')
    rmSync(join(bin, 'tar'), { force: true })
    process.env.PATH = `${bin}${delimiter}${realPath}`
    // Notes what it was asked for; a build leaves the dist vite would.
    fake(
      'pnpm',
      `echo "$1" >> '${calls}'\nif [ "$1" = exec ]; then mkdir dist && echo built > dist/index.html; fi`,
    )
  })
  after(() => {
    process.env.PATH = realPath
    rmSync(root, { recursive: true, force: true })
  })
  const asked = () => readFileSync(calls, 'utf8').trim().split('\n')

  await it('installs and builds a ref once, then reuses it', () => {
    const first = build()
    assert.equal(first.cached, false)
    assert.ok(existsSync(join(first.dist, 'index.html')))
    assert.deepEqual(asked(), ['install', 'exec'])
    assert.equal(build().cached, true)
    assert.deepEqual(asked(), ['install', 'exec'])
  })

  await it('finishes an install that was cut off', () => {
    const { sha } = resolveSide('HEAD', repoRoot)
    const srcDir = join(cacheDir, 'src', sha)
    mkdirSync(join(srcDir, 'packages', 'app'), { recursive: true })
    writeFileSync(join(srcDir, 'package.json'), '{}')
    mkdirSync(join(srcDir, 'node_modules'))
    build()
    assert.deepEqual(asked(), ['install', 'exec'])
  })

  await it('exports the source again after an export that was cut off', () => {
    // Leaves package.json and stops, as tar does on a full disk.
    fake('tar', `cat > /dev/null\necho '{}' > "$3/package.json"\nexit 1`)
    assert.throws(build, /tar -x/)
    rmSync(join(bin, 'tar'))
    build()
    const { sha } = resolveSide('HEAD', repoRoot)
    assert.ok(
      existsSync(join(cacheDir, 'src', sha, 'packages', 'app', 'package.json')),
    )
  })
})
