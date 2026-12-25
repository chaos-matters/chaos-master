// Pins the Symmetry card as MainWorkspace wires it: turning symmetry on,
// changing its type and folds, removing it again, and Undo, read back from
// the flame (refactor WP5, before the symmetry code leaves MainWorkspace).
import { expect, test } from './helpers'
import { flameOf, IDENTITY_2D, openWorkspace, symmetryIds, } from './workspaceNet'
import type { Page } from '@playwright/test'
import type { FlameDetail } from './workspaceNet'

const flame = {
  version: '1.0',
  metadata: { name: 'Symmetry net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5, c: 0.25 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
    t2: {
      probability: 0.5,
      preAffine: { ...IDENTITY_2D, a: 0.6, e: 0.6, f: -0.3 },
      postAffine: IDENTITY_2D,
      color: { x: 0.7, y: 0.1 },
      variations: { v2: { type: 'sinusoidalVar', weight: 0.8 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
}

/** Each symmetry transform as a turn (fraction of a full circle) and
 *  whether it mirrors, sorted, so the shape reads without the random ids. */
function shapeOf(detail: FlameDetail) {
  return symmetryIds(detail)
    .map((id) => {
      const { a, b, d, e } = detail.transforms[id]!.preAffine as {
        a: number
        b: number
        d: number
        e: number
      }
      const mirror = a * e - b * d < 0
      const turn = Math.atan2(d, a) / (2 * Math.PI)
      return `${mirror ? 'mirror' : 'turn'} ${(((turn % 1) + 1) % 1).toFixed(3)}`
    })
    .sort()
}

/** The flame's own transforms, which symmetry must never touch. */
const ownTransforms = (detail: FlameDetail) =>
  Object.fromEntries(
    Object.entries(detail.transforms).filter(
      ([id]) => !id.startsWith('_sym__'),
    ),
  )

const card = (page: Page) => page.getByText(/^Symmetry \(\d+\)$/)
const addSymmetry = (page: Page) =>
  page.getByRole('button', { name: /Add symmetry$/ })
const undo = (page: Page) =>
  page.getByRole('button', { name: 'Undo', exact: true }).click()

test.describe('symmetry', () => {
  test('goes on, changes type and folds, comes off, and undoes', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame } })
    const opened = await flameOf(page)
    expect(symmetryIds(opened)).toEqual([])
    await expect(card(page)).toHaveCount(0)

    // On: three-fold rotational, two generated transforms.
    await addSymmetry(page).click()
    let now = await flameOf(page)
    expect(shapeOf(now)).toEqual(['turn 0.333', 'turn 0.667'])
    expect(
      symmetryIds(now).map((id) =>
        Object.values(now.transforms[id]!.variations).map((v) => v.type),
      ),
    ).toEqual([['linearVar'], ['linearVar']])
    expect(ownTransforms(now)).toEqual(ownTransforms(opened))
    await expect(card(page)).toHaveText('Symmetry (2)')
    await expect(addSymmetry(page)).toBeDisabled()

    // Type: dihedral keeps the folds and adds the mirror.
    await page
      .locator('select[data-tour-target="symmetry-type"]')
      .selectOption('dihedral')
    now = await flameOf(page)
    expect(shapeOf(now)).toEqual(['mirror 0.500', 'turn 0.333', 'turn 0.667'])
    await expect(card(page)).toHaveText('Symmetry (3)')

    // Folds: five, still dihedral.
    const folds = page.locator('[data-tour-target="symmetry-folds"]')
    await folds.dblclick()
    await folds.locator('input').fill('5')
    await folds.locator('input').press('Enter')
    now = await flameOf(page)
    expect(shapeOf(now)).toEqual([
      'mirror 0.500',
      'turn 0.200',
      'turn 0.400',
      'turn 0.600',
      'turn 0.800',
    ])
    await expect(card(page)).toHaveText('Symmetry (5)')

    // Off: remove every symmetry transform from the card.
    for (let left = 5; left > 0; left--) {
      await page.getByTitle('Remove', { exact: true }).first().click()
      await expect(left > 1 ? card(page) : addSymmetry(page)).toHaveText(
        left > 1 ? `Symmetry (${left - 1})` : /Add symmetry$/,
      )
    }
    now = await flameOf(page)
    expect(symmetryIds(now)).toEqual([])
    expect(ownTransforms(now)).toEqual(ownTransforms(opened))
    await expect(card(page)).toHaveCount(0)
    await expect(addSymmetry(page)).toBeEnabled()

    // Undo brings the last one removed back, then the rest one by one, then
    // the five folds, the dihedral type and the first set.
    await undo(page)
    await expect(card(page)).toHaveText('Symmetry (1)')
    for (let i = 0; i < 4; i++) await undo(page)
    now = await flameOf(page)
    expect(shapeOf(now)).toEqual([
      'mirror 0.500',
      'turn 0.200',
      'turn 0.400',
      'turn 0.600',
      'turn 0.800',
    ])
    await undo(page)
    expect(shapeOf(await flameOf(page))).toEqual([
      'mirror 0.500',
      'turn 0.333',
      'turn 0.667',
    ])
    await undo(page)
    expect(shapeOf(await flameOf(page))).toEqual(['turn 0.333', 'turn 0.667'])
    await undo(page)
    now = await flameOf(page)
    expect(symmetryIds(now)).toEqual([])
    expect(now.transforms).toEqual(opened.transforms)
  })
})
