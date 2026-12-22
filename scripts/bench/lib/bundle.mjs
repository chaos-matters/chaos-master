// Bundle size of one built side: JS and CSS bytes, raw and gzip, per chunk and
// in total, plus the bytes the editor's index.html asks for before any code
// runs (its entry script and modulepreloads).
//
// Chunk file names carry a content hash (`index-Bx12ab.js`); the hash is
// stripped so the same chunk can be matched across two builds.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

/** Vite's content hash: 8 characters, which can be the separator too. */
const HASH_SUFFIX = /-[\w-]{8}$/

/** `assets/index-Bx12abCD.js` -> `assets/index.js`. */
export function chunkName(relativePath) {
  const extension = extname(relativePath)
  const stem = relativePath.slice(0, -extension.length)
  return `${stem.replace(HASH_SUFFIX, '')}${extension}`
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, acc)
    else acc.push(full)
  }
  return acc
}

/** The script and modulepreload URLs a built index.html loads up front. */
export function initialAssets(indexHtml) {
  const urls = new Set()
  const pattern =
    /<(?:script[^>]*\bsrc|link[^>]*\brel="modulepreload"[^>]*\bhref|link[^>]*\brel="stylesheet"[^>]*\bhref)="([^"]+)"/g
  for (const match of indexHtml.matchAll(pattern)) {
    const url = match[1]
    if (/^[a-z]+:/i.test(url)) continue
    urls.add(url.replace(/^\.?\//, ''))
  }
  return [...urls]
}

/**
 * Measures every .js and .css file under `dist`. Gzip is level 9, so the
 * number is stable; a host's on-the-fly compression differs a little, the
 * same way for both sides.
 */
export function measureBundle(dist) {
  const files = walk(dist)
    .map((full) => relative(dist, full))
    .filter((path) => ['.js', '.css'].includes(extname(path)))
    .sort()
  const chunks = {}
  for (const path of files) {
    const bytes = readFileSync(join(dist, path))
    const name = chunkName(path)
    const entry = (chunks[name] ??= {
      kind: extname(path).slice(1),
      files: 0,
      raw: 0,
      gzip: 0,
    })
    entry.files += 1
    entry.raw += bytes.length
    entry.gzip += gzipSync(bytes, { level: 9 }).length
  }

  const total = { js: { raw: 0, gzip: 0 }, css: { raw: 0, gzip: 0 } }
  for (const chunk of Object.values(chunks)) {
    total[chunk.kind].raw += chunk.raw
    total[chunk.kind].gzip += chunk.gzip
  }

  const initial = { raw: 0, gzip: 0, files: [] }
  let indexHtml = ''
  try {
    indexHtml = readFileSync(join(dist, 'index.html'), 'utf8')
  } catch {
    // A dist without index.html cannot be served; the caller reports that.
  }
  for (const path of initialAssets(indexHtml)) {
    try {
      const bytes = readFileSync(join(dist, path))
      initial.raw += bytes.length
      initial.gzip += gzipSync(bytes, { level: 9 }).length
      initial.files.push(chunkName(path))
    } catch {
      // A URL outside dist (an external script) is not part of the bundle.
    }
  }

  return { chunks, total, initial }
}
