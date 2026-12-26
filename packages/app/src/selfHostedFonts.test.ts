// Holds both sites to their own copy of Inter.
//
// The app and the landing page serve Inter from one set of files,
// assets/fonts/inter/, through assets/fonts/inter/inter.css. Before that
// they loaded it from Google's font service, and nothing would notice those
// hosts coming back: the page looks the same either way.
// So this fails on any source file of either package that names one of
// those hosts, and pins inter.css and its files to the answer the service gave
// for `family=Inter:wght@100..900&display=swap`, so that nobody whose text
// needs another script loses the font, and a browser still downloads only the
// subsets a page uses.
//
// Test files are left out of the scan: this one names the hosts to look for
// them. Built output is not read here; CI greps both builds for the same
// hosts (node.js.yml).
//
// It reads the tree through the filesystem, so it is on the always-on list
// (scripts/always-on-tests.mjs).
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = import.meta.dirname
const APP = resolve(SRC, '..')
const LANDING = resolve(APP, '../landing')
const REPO = resolve(APP, '../..')
const FONT_DIR = join(SRC, 'assets/fonts/inter')

const GOOGLE_FONT_HOST = /fonts\.(?:googleapis|gstatic)\.com/

/** Folders that hold build output, caches or dependencies, never source. */
const SKIPPED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-native',
  'coverage',
  'coverage-audit',
  'playwright-report',
  'test-results',
])

/** Every kind of file that can ask a browser for a stylesheet or a font. */
const SOURCE_FILE = /\.(ts|tsx|js|mjs|cjs|css|html|astro|svg|json|jsonc)$/
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/

function sourceFiles(dir: string, acc: string[] = []): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a directory of this repo
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name) || name.startsWith('.')) continue
    const full = join(dir, name)
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- an entry of that directory
    if (statSync(full).isDirectory()) sourceFiles(full, acc)
    else if (SOURCE_FILE.test(name) && !TEST_FILE.test(name)) acc.push(full)
  }
  return acc
}

// eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of this repo
const read = (path: string) => readFileSync(path, 'utf8')

/** Google's answer, subset by subset, in the order it gave them, and the
 *  sha256 of each file: a swapped or cut file would still build and pass. */
const SUBSETS: ReadonlyArray<{
  name: string
  unicodeRange: string
  sha256: string
}> = [
  {
    name: 'cyrillic-ext',
    unicodeRange:
      'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    sha256: '3dbdfc81234bd786067d769931f1d0906c68d28680f642b5a3f2de7b46abb0fe',
  },
  {
    name: 'cyrillic',
    unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    sha256: '1edcfd00add24ab7d3d5615c581ebcfcb05f18490679092d25ed39551dba086c',
  },
  {
    name: 'greek-ext',
    unicodeRange: 'U+1F00-1FFF',
    sha256: '9f4d457df581f97116a801ebbb317f42fd18c15362ac63622dcd783d757de798',
  },
  {
    name: 'greek',
    unicodeRange:
      'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    sha256: '3200c2fa36ae1ea9bf3090889e9c3fb97cab4422df551400eb46c2dca3c93ae3',
  },
  {
    name: 'vietnamese',
    unicodeRange:
      'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    sha256: 'b3d4ae8f6a279afbc6693def1554dfdd725aa35e3fef0ded09e227c644a858be',
  },
  {
    name: 'latin-ext',
    unicodeRange:
      'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    sha256: '8bfb02595f5ea5b0869793008207c2b3cd9f8bebb4760c53f761c23c5d80b110',
  },
  {
    name: 'latin',
    unicodeRange:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    sha256: '7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90',
  },
]

type Face = Record<string, string>

/** Each `@font-face` block of a stylesheet, as its declarations. */
function fontFaces(css: string): Face[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...withoutComments.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(
    (block) =>
      Object.fromEntries(
        block[1]!
          .split(';')
          .map((d) => d.trim())
          .filter(Boolean)
          .map((d) => {
            const colon = d.indexOf(':')
            return [
              d.slice(0, colon).trim(),
              d
                .slice(colon + 1)
                .replace(/\s+/g, ' ')
                .trim(),
            ]
          }),
      ),
  )
}

describe('fonts', () => {
  it('no source file of the app or the landing names a Google font host', () => {
    const offenders = [APP, LANDING]
      .flatMap((root) => sourceFiles(root))
      .flatMap((full) =>
        read(full)
          .split('\n')
          .flatMap((text, i) =>
            GOOGLE_FONT_HOST.test(text)
              ? [`${relative(REPO, full)}:${i + 1}: ${text.trim()}`]
              : [],
          ),
      )
    expect(offenders).toEqual([])
  })

  it("inter.css declares Google's seven subsets, in its order, from our files", () => {
    const faces = fontFaces(read(join(FONT_DIR, 'inter.css')))
    expect(faces).toEqual(
      SUBSETS.map((subset) => ({
        'font-family': "'Inter'",
        'font-style': 'normal',
        'font-weight': '100 900',
        'font-display': 'swap',
        src: `url('./inter-${subset.name}.woff2') format('woff2')`,
        'unicode-range': subset.unicodeRange,
      })),
    )
  })

  it.each(SUBSETS)('the $name file is the one Google serves', (subset) => {
    const file = join(FONT_DIR, `inter-${subset.name}.woff2`)
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of this repo
    const bytes = readFileSync(file)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(subset.sha256)
  })

  it('keeps the licence next to the files', () => {
    expect(read(join(FONT_DIR, 'OFL.txt'))).toMatch(
      /^Copyright \(c\) 2016 The Inter Project Authors[\s\S]*SIL OPEN FONT LICENSE Version 1\.1/,
    )
  })

  it('both sites load inter.css', () => {
    expect(read(join(SRC, 'styles/index.css'))).toMatch(
      /^@import '\.\.\/assets\/fonts\/inter\/inter\.css';$/m,
    )
    expect(read(join(LANDING, 'src/layouts/Base.astro'))).toMatch(
      /^import '@\/assets\/fonts\/inter\/inter\.css'$/m,
    )
  })

  it('both sites preload the Latin file as a CORS font, so it is fetched once', () => {
    const preload =
      /<link\s+rel="preload"\s+href=(?:"\/src\/assets\/fonts\/inter\/inter-latin\.woff2"|\{interLatin\})\s+as="font"\s+type="font\/woff2"\s+crossorigin\s*\/>/
    expect(read(join(APP, 'index.html'))).toMatch(preload)
    const base = read(join(LANDING, 'src/layouts/Base.astro'))
    expect(base).toMatch(preload)
    expect(base).toMatch(
      /^import interLatin from '@\/assets\/fonts\/inter\/inter-latin\.woff2\?url'$/m,
    )
  })
})
