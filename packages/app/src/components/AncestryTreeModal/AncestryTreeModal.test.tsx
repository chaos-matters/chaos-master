/**
 * A flame picked in the ancestry tree can be loaded. A click also moves the
 * tree's focus to the flame, and the button was locked whenever the picked
 * flame had the focus: always.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { recordBreed } from '@/flame/ancestry'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { recordEntries } from '@/utils/record'
import { AncestryTreeModal } from './AncestryTreeModal'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

// happy-dom has no IndexedDB, where the tree is kept between visits.
vi.mock('@/flame/ancestryDb', () => ({
  loadAllNodes: () => Promise.resolve(new Map()),
  putNodes: () => Promise.resolve(),
}))
// The previews are WebGPU canvases, which jsdom cannot run.
vi.mock('@/components/VariationSelector/VariationSelector', () => ({
  VariationPreview: () => null,
}))

afterEach(cleanup)

/** A flame of its own: the tree tells flames apart by their content. */
function named(name: string, shift: number): FlameDescriptor {
  const flame = deepClone(examples.example1)
  flame.metadata = { ...flame.metadata, name }
  recordEntries(flame.transforms)[0]![1].preAffine.c = shift
  return flame
}

describe('the ancestry tree', () => {
  it('loads a picked parent, and not the flame that is open', () => {
    const [mother, father] = [named('Mother', 0.2), named('Father', 0.3)]
    const child = named('Child', 0.4)
    recordBreed(mother, father, [child])
    const onApply = vi.fn()
    const respond = vi.fn()
    render(() => (
      <AncestryTreeModal flame={child} onApply={onApply} respond={respond} />
    ))
    const node = (name: string) =>
      screen.getByRole('button', { name: (text) => text.startsWith(name) })

    fireEvent.click(node('Child'))
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Already loaded' })
        .disabled,
    ).toBe(true)

    expect(screen.getByText('Current')).toBeTruthy()

    fireEvent.click(node('Mother'))
    expect(screen.getByText('Selected')).toBeTruthy()
    expect(screen.queryByText('Current')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Load selected' }))
    expect(onApply).toHaveBeenCalledOnce()
    expect(onApply.mock.calls[0]![0]).toMatchObject({
      metadata: { name: 'Mother' },
    })
    expect(respond).toHaveBeenCalledOnce()
  })
})
