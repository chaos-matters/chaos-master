/**
 * Where the shell bar floats over the bottom of Home (a touch layout without
 * the deck's navigation rail), the section rail's last button, Back to the
 * editor, sits above the bar rather than under it. On an iPad held upright it
 * sat under the bar's Create, so a tap on it went to the bar instead.
 *
 * The rail clears the bar by the same amount the page's scroll does, and only
 * where the rail is a column: on a phone it is a row along the top of the
 * page (the 600 px layout), which the bar never reaches.
 *
 * Read from disk rather than imported: the test runtime turns a CSS module
 * import into class names. So it is registered in scripts/always-on-tests.mjs.
 */
import { describe, expect, it } from 'vitest'
import { blockOf, declarationsFor, readCss } from '@/test/cssModule'

const home = readCss('components/Home/HomeTab.module.css')

function paddingBottom(css: string, selector: string): string | undefined {
  return /padding-bottom: ([^;]+);/.exec(declarationsFor(css, selector))?.[1]
}

describe("Home's section rail under the floating shell bar", () => {
  it('clears the bar by what the page clears it by, where the rail is a column', () => {
    const clearance = paddingBottom(home, '.touch:not(.deck) .scroll')
    expect(clearance).toContain('var(--la-shell-h)')

    const column = blockOf(home, '@media (min-width: 601px) {')
    expect(paddingBottom(column, '.touch:not(.deck) .rail')).toBe(clearance)
    // Not on every width: the phone's rail is a row along the top.
    expect(
      declarationsFor(home, '.touch:not(.deck) .rail', { topLevel: true }),
    ).toBe('')
  })
})
