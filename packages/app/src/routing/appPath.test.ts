// Standalone pages match their exact public and static-host URL spellings.
import { describe, expect, it } from 'vitest'
import { isBenchmarksPath, isClashPath, isExplorerPath, isFlameAtlasPath, PAGE_ROUTES, pageRouteOf, } from './appPath'

describe('isBenchmarksPath', () => {
  it.each(['/benchmarks', '/benchmarks/', '/benchmarks/index.html'])(
    'matches %s',
    (pathname) => {
      expect(isBenchmarksPath(pathname)).toBe(true)
    },
  )

  it.each(['/', '/benchmark', '/benchmarks/history', '/BENCHMARKS'])(
    'does not match %s',
    (pathname) => {
      expect(isBenchmarksPath(pathname)).toBe(false)
    },
  )
})

describe('isExplorerPath', () => {
  it.each(['/explore', '/explore/', '/explore/index.html'])(
    'matches %s',
    (pathname) => {
      expect(isExplorerPath(pathname)).toBe(true)
    },
  )

  it.each(['/', '/explorer', '/explore/deep', '/flame-atlas', '/benchmarks'])(
    'does not match %s',
    (pathname) => {
      expect(isExplorerPath(pathname)).toBe(false)
    },
  )
})

describe('isClashPath', () => {
  it.each(['/clash', '/clash/', '/clash/index.html'])(
    'matches %s',
    (pathname) => {
      expect(isClashPath(pathname)).toBe(true)
    },
  )

  it.each(['/', '/clashes', '/clash/arena', '/arcade', '/explore'])(
    'does not match %s',
    (pathname) => {
      expect(isClashPath(pathname)).toBe(false)
    },
  )
})

describe('isFlameAtlasPath', () => {
  it.each(['/flame-atlas', '/flame-atlas/', '/flame-atlas/index.html'])(
    'matches %s',
    (pathname) => {
      expect(isFlameAtlasPath(pathname)).toBe(true)
    },
  )

  it.each([
    '/',
    '/explore',
    '/explore/',
    '/flame-atlas-preview',
    '/flame-atlas/deep',
    '/flame-atlas//index.html',
    '/FLAME-ATLAS',
  ])('does not match %s', (pathname) => {
    expect(isFlameAtlasPath(pathname)).toBe(false)
  })
})

describe('pageRouteOf', () => {
  // A static host serves the build's <route>/index.html by its own name too
  // (routing/staticEntries.ts), and the page there is the route's.
  it.each(PAGE_ROUTES)('reads %s in each of its spellings', (route) => {
    for (const pathname of [route, `${route}/`, `${route}/index.html`]) {
      expect(pageRouteOf(pathname)).toBe(route)
    }
  })

  it.each([
    '/',
    '/index.html',
    '/explore/index.htm',
    '/explore/deep/index.html',
    '/explore//index.html',
    '/explore.html',
  ])('names no page route for %s', (pathname) => {
    expect(pageRouteOf(pathname)).toBeUndefined()
  })
})
