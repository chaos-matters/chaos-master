/**
 * Every button in the transform list has a name, and an icon-only button's
 * name says what a press does.
 */
import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { buildReadableIds } from '@/utils/readableIds'
import { recordEntries } from '@/utils/record'
import { TransformsSection } from './TransformsSection'
import type { TransformsSectionProps } from './TransformsSection'
import type { CommandContext } from '@/commands/types'

afterEach(cleanup)

function mount() {
  const flame = deepClone(examples.example1)
  const props: TransformsSectionProps = {
    flameDescriptor: flame,
    theme: () => 'dark',
    readableIds: () => buildReadableIds(flame.transforms),
    collapsedTransforms: () => new Set(),
    toggleTransformCollapsed: vi.fn(),
    anyTransformOpen: () => true,
    toggleCollapseAllTransforms: vi.fn(),
    selectedTransformId: () => null,
    toggleSelectedTransform: vi.fn(),
    hideDiceButtons: () => false,
    cmdContext: {} as CommandContext,
    executeCommand: vi.fn(),
    totalProbability: () => 1,
    setTargetedParameter: vi.fn(),
    animationEnabled: () => false,
    customStatus: () => 'none',
    isMobile: () => false,
    sidebarHidden: () => false,
    setSidebarHidden: vi.fn(),
    setQuickPickState: vi.fn(),
    showVariationSelector: vi.fn(),
    setFlameTheta: vi.fn(),
    setFlamePhi: vi.fn(),
    setFlameRadius: vi.fn(),
    setFlameTarget3D: vi.fn(),
    setFlameFov: vi.fn(),
    symmetryCardOpen: () => false,
    setSymmetryCardOpen: vi.fn(),
    currentSymType: () => 'rotational',
    currentSymFolds: () => 2,
    applySymmetry: vi.fn(),
    symTransformIds: () => [],
    symTransforms: () => [],
    showMigrationModal: vi.fn(),
  }
  render(() => <TransformsSection {...props} />)
  const variationCount = recordEntries(flame.transforms).reduce(
    (n, [, transform]) => n + Object.keys(transform.variations).length,
    0,
  )
  return { flame, variationCount }
}

describe('TransformsSection button names', () => {
  it('names each variation cross for what it does', () => {
    const { variationCount } = mount()
    expect(variationCount).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('button', { name: 'Delete variation' }),
    ).toHaveLength(variationCount)
  })

  it('leaves no button without a name', () => {
    mount()
    const unnamed = screen
      .getAllByRole('button')
      .filter(
        (button) =>
          !screen.queryAllByRole('button', { name: /\S/ }).includes(button),
      )
    expect(unnamed.map((button) => button.outerHTML.slice(0, 120))).toEqual([])
  })

  it('names the eye buttons for what a press does', () => {
    const { flame, variationCount } = mount()
    const transforms = Object.keys(flame.transforms).length
    expect(
      screen.getAllByRole('button', { name: 'Hide transform' }),
    ).toHaveLength(transforms)
    expect(
      screen.getAllByRole('button', { name: 'Hide variation' }),
    ).toHaveLength(variationCount)
    expect(
      screen.queryAllByRole('button', { name: /^(Visible|Hidden)/ }),
    ).toEqual([])
  })
})
