/**
 * The hub's stylesheet against Home's: on the deck layout both pages start
 * where the navigation rail ends, so the rail stays the shell over either.
 *
 * Read from disk rather than imported: the test runtime turns a CSS module
 * import into class names. So it is registered in scripts/always-on-tests.mjs.
 */
import { describe, expect, it } from 'vitest'
import { blockOf, ownDeclarations, readCss } from '@/test/cssModule'

const hub = readCss('components/Arcade/ArcadeHub.module.css')
const home = readCss('components/Home/HomeTab.module.css')

describe('the Arcade hub on the deck layout', () => {
  it('starts after the navigation rail, as Home does', () => {
    const own = ownDeclarations(blockOf(hub, /^\.deck\s*\{/m))
    expect(own.get('left')).toBe('var(--la-navrail-w)')
    expect(own.get('left')).toBe(
      ownDeclarations(blockOf(home, /^\.deck\s*\{/m)).get('left'),
    )
  })

  it("stays under the rail's More list, as Home does", () => {
    // The list is drawn at --la-z-shell. The hub sat far above it, so More
    // answered a tap with a list nobody could see.
    const layer = (css: string, header: RegExp) =>
      Number(ownDeclarations(blockOf(css, header)).get('z-index'))
    const shell = Number(
      /--la-z-shell:\s*(\d+);/.exec(
        readCss('styles/designSystem/lumen.css'),
      )?.[1],
    )
    expect(layer(home, /^\.home\s*\{/m)).toBeLessThan(shell)
    expect(layer(hub, /^\.hub\s*\{/m)).toBeLessThan(shell)
  })

  it('moves its pinned back button off the rail too', () => {
    // Fixed to the screen, not to the hub: without its own offset it sat
    // over the rail's mark.
    const own = ownDeclarations(blockOf(hub, /^\.deck \.back\s*\{/m))
    expect(own.get('left')).toBe('calc(var(--la-navrail-w) + 12px)')
  })
})
