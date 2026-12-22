// Turns a side of the comparison (a git ref, or a folder that already holds a
// build) into served-ready `dist` folders, one per build variant.
//
// A ref is exported with `git archive` into the cache, installed from the pnpm
// store and built there, so neither the caller's checkout nor its .env.local
// leaks into the build, and both sides get exactly the same environment.
// Builds are cached by commit, variant and environment, so a repeated
// comparison only measures.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * The build variants. `prod` is what ships. `perf` adds the app's own GPU
 * timestamp queries (VITE_TRACK_PERFORMANCE), which also changes how the
 * renderer sizes its work, so it is used for per-pass GPU timings only.
 */
export const VARIANTS = {
  prod: {},
  perf: { VITE_TRACK_PERFORMANCE: 'true' },
}

/** Applied to every build of every side, on top of the repo's tracked .env. */
export const BASE_BUILD_ENV = {
  // No analytics requests during a measurement (the e2e build does the same).
  VITE_GA_ID: '',
}

function git(repoRoot, args) {
  return execFileSync('git', ['-C', repoRoot, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function isDir(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * Resolves `spec` to a side description without building anything.
 * A folder with index.html is a ready build; anything else must be a git ref.
 */
export function resolveSide(spec, repoRoot) {
  const asPath = resolve(spec)
  if (isDir(asPath) && existsSync(join(asPath, 'index.html'))) {
    return { kind: 'dist', spec, label: spec, dist: asPath }
  }
  let sha
  try {
    sha = git(repoRoot, [
      'rev-parse',
      '--verify',
      '--quiet',
      `${spec}^{commit}`,
    ])
  } catch {
    sha = ''
  }
  if (!sha) {
    throw new Error(
      `"${spec}" is neither a git ref in ${repoRoot} nor a folder with a built index.html`,
    )
  }
  const subject = git(repoRoot, ['log', '-1', '--format=%s', sha])
  return {
    kind: 'ref',
    spec,
    label: spec,
    sha,
    short: sha.slice(0, 8),
    subject,
  }
}

export function buildEnvHash(variant) {
  const env = { ...BASE_BUILD_ENV, ...VARIANTS[variant] }
  const sorted = Object.fromEntries(Object.entries(env).sort())
  return createHash('sha1')
    .update(JSON.stringify(sorted))
    .digest('hex')
    .slice(0, 8)
}

/** The environment a build runs with: the caller's, minus every VITE_ key. */
export function buildEnvironment(variant, sha) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('VITE_')) env[key] = value
  }
  return {
    ...env,
    ...BASE_BUILD_ENV,
    ...VARIANTS[variant],
    // vite.config.ts takes the build id from here before it asks git.
    GITHUB_SHA: sha,
    SHARP_IGNORE_GLOBAL_LIBVIPS: '1',
  }
}

/**
 * Runs one build step and returns its result; throws when it fails. A step
 * still running at `deadlineAt` (epoch ms) is stopped, and the error it
 * throws has code DEADLINE: the runner's own deadline timer cannot fire while
 * a synchronous step blocks it.
 */
export function runCommand(command, args, { deadlineAt, ...options }, log) {
  log(`  $ ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, {
    ...options,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
    ...(deadlineAt === undefined
      ? {}
      : { timeout: Math.max(1, deadlineAt - Date.now()) }),
  })
  if (result.error?.code === 'ETIMEDOUT') {
    const error = new Error(
      `${command} ${args.join(' ')} was still running at the deadline (--deadline-min)`,
    )
    error.code = 'DEADLINE'
    throw error
  }
  if (result.status !== 0) {
    const tail = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
      .trim()
      .split('\n')
      .slice(-25)
      .join('\n')
    const error = new Error(
      `${command} ${args.join(' ')} failed (exit ${result.status ?? result.signal})\n${tail}`,
    )
    error.output = tail
    throw error
  }
  return result
}

/** Writes the ref's files to `srcDir`, which is there only once complete. */
function exportSource(repoRoot, sha, srcDir, log) {
  const partial = `${srcDir}.partial`
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(partial, { recursive: true })
  log(`  exporting ${sha.slice(0, 8)} with git archive`)
  const archive = spawnSync(
    'git',
    ['-C', repoRoot, 'archive', '--format=tar', sha],
    {
      maxBuffer: 1024 * 1024 * 1024,
    },
  )
  if (archive.status !== 0) {
    throw new Error(`git archive ${sha} failed: ${archive.stderr}`)
  }
  const untar = spawnSync('tar', ['-x', '-C', partial], {
    input: archive.stdout,
  })
  if (untar.status !== 0) {
    throw new Error(`tar -x into ${partial} failed: ${untar.stderr}`)
  }
  renameSync(partial, srcDir)
}

function install(srcDir, sha, deadlineAt, log) {
  const env = buildEnvironment('prod', sha)
  // --ignore-scripts: the root `prepare` script runs `git config`, which in
  // an exported tree would reach whatever repository encloses the cache.
  const args = [
    'install',
    '--frozen-lockfile',
    '--ignore-scripts',
    '--prefer-offline',
  ]
  try {
    runCommand(
      'pnpm',
      ['install', '--offline', '--frozen-lockfile', '--ignore-scripts'],
      { cwd: srcDir, env, deadlineAt },
      log,
    )
  } catch (error) {
    if (error.code === 'DEADLINE') throw error
    log('  offline install failed, retrying with the network allowed')
    log(
      String(error.output ?? '')
        .split('\n')
        .slice(-3)
        .join('\n'),
    )
    runCommand('pnpm', args, { cwd: srcDir, env, deadlineAt }, log)
  }
}

/**
 * Builds (or reuses) `variant` of the ref side. Returns the dist folder. A
 * step still running at `deadlineAt` (epoch ms) is stopped.
 */
export function buildRef({
  repoRoot,
  cacheDir,
  side,
  variant,
  deadlineAt,
  log,
}) {
  const key = `${side.sha.slice(0, 12)}-${variant}-${buildEnvHash(variant)}`
  const outDir = join(cacheDir, 'builds', key)
  const dist = join(outDir, 'dist')
  const metaFile = join(outDir, 'build.json')
  if (existsSync(join(dist, 'index.html')) && existsSync(metaFile)) {
    log(`  reusing cached build ${key}`)
    return {
      dist,
      key,
      cached: true,
      meta: JSON.parse(readFileSync(metaFile, 'utf8')),
    }
  }

  const srcDir = join(cacheDir, 'src', side.sha)
  if (!existsSync(srcDir)) exportSource(repoRoot, side.sha, srcDir, log)
  // Every time: an install that was cut off leaves a node_modules too, and
  // pnpm is done in a second when there is nothing left to do.
  install(srcDir, side.sha, deadlineAt, log)

  const appDir = join(srcDir, 'packages', 'app')
  const appDist = join(appDir, 'dist')
  rmSync(appDist, { recursive: true, force: true })
  const started = Date.now()
  runCommand(
    'pnpm',
    ['exec', 'vite', 'build', '--logLevel', 'warn'],
    {
      cwd: appDir,
      env: buildEnvironment(variant, side.sha),
      deadlineAt,
    },
    log,
  )
  const buildMs = Date.now() - started

  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  renameSync(appDist, dist)
  const meta = {
    sha: side.sha,
    variant,
    env: { ...BASE_BUILD_ENV, ...VARIANTS[variant] },
    builtAt: new Date().toISOString(),
    buildMs,
  }
  writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`)
  log(`  built ${key} in ${(buildMs / 1000).toFixed(1)} s`)
  return { dist, key, cached: false, meta }
}

/** Removes the exported source of a ref once all its variants are built. */
export function dropSource(cacheDir, sha) {
  const srcDir = join(cacheDir, 'src', sha)
  if (existsSync(srcDir)) rmSync(srcDir, { recursive: true, force: true })
}
