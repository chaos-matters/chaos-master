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
import source from './HomeTab.tsx?raw'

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

/**
 * On a phone the rail is a row along the top, wider than the screen. Back to
 * the editor is its last button: when the whole row scrolled, it started at
 * x = 497 on a 390 px screen, with nothing to say it was there. Only the
 * sections scroll now, inside their own box, and Back stays at the row's end.
 */
describe("Home's section rail on a phone", () => {
  const phone = blockOf(home, '@media (max-width: 600px) {')

  it('scrolls the sections, not the row that holds Back to the editor', () => {
    expect(declarationsFor(phone, '.rail-links')).toContain('overflow-x: auto;')
    expect(declarationsFor(phone, '.rail')).not.toMatch(/overflow(-x)?: auto/)
    expect(declarationsFor(phone, '.rail .rail-back')).toContain('flex: none;')
  })

  it('leaves Back to the editor out of the box that scrolls', () => {
    // HomeTab is the whole page and cannot be mounted here, so the markup is
    // read from the source: the sections' box closes before Back opens.
    const links = source.indexOf('class={ui.railLinks}')
    const back = source.indexOf('ui.railBack')
    expect(links).toBeGreaterThan(-1)
    expect(source.slice(links, back)).toContain('</div>')
  })

  it('keeps the column layout as it was where the rail is a column', () => {
    // The wrapper only exists for the row: in the column its children are
    // the rail's own, so the gap and the pushed-down Back are unchanged.
    expect(declarationsFor(home, '.rail-links', { topLevel: true })).toBe(
      'display: contents;',
    )
  })
})
