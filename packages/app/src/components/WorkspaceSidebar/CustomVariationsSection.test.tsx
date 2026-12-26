/**
 * The buttons of a saved variation's row: each has a name, and they show
 * without a mouse over the row. A touch screen and the keyboard reached them
 * while they were invisible, Delete among them.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { declarationsFor, readCss } from '@/test/cssModule'
import { CustomVariationsSection } from './CustomVariationsSection'

afterEach(cleanup)

const def = {
  id: 'custom_00000000_0000_4000_8000_000000000001',
  name: 'Ember twist',
  wgsl: 'return vec2f(pos).mul(varInfo.weight)',
  createdAt: 1,
  updatedAt: 1,
}

describe('a saved custom variation', () => {
  it('has a named button for each thing its row can do', () => {
    render(() => (
      <CustomVariationsSection
        is3D={false}
        customVariationsList={() => [def]}
        hoveredCustomVarDef={() => null}
        setHoveredCustomVarDef={vi.fn()}
        onOpenCustomVariationEditor={vi.fn()}
        onAddTransform={vi.fn()}
        onShareVariationLink={vi.fn()}
        onDuplicateCustomVariation={vi.fn()}
        onDeleteCustomVariation={vi.fn()}
      />
    ))
    fireEvent.click(screen.getByText('Custom Variations'))
    for (const name of [
      'Add to flame',
      'Share variation link',
      'Duplicate',
      'Delete',
    ]) {
      expect(screen.getByRole('button', { name }).textContent).toBe('')
    }
  })

  it('shows them to a finger and to the keyboard', () => {
    const css = readCss('App.module.css')
    expect(
      declarationsFor(
        css,
        '.custom-var-item:has(:focus-visible) .custom-var-item-actions',
      ),
    ).toMatch(/opacity:\s*1/)
    expect(css).toMatch(
      /@media \(hover: none\), \(any-pointer: coarse\)\s*\{\s*\.custom-var-item-actions\s*\{\s*opacity:\s*1;/,
    )
  })
})
