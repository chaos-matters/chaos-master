// Pins what accepting a dialog MainWorkspace opens does to the workspace: the
// simulator's, the ancestry tree's, the gallery's, the migration's and the
// logo generator's flame replaces the open one and its animation, one Undo
// brings both back, and the custom variations a link brings are saved to the
// library when the person says so (refactor WP5, before the modal openers and
// their answers leave MainWorkspace).
import { expect, test } from './helpers'
import { animationNow, closeShareLink, dialogWith, expectOneUndoBringsBack, flameOf, IDENTITY_2D, libraryIds, openDialogs, openWorkspace, shareLink, shareParam, stopPlayback, toastWith, } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * Opening and closing each of these is pinned in workspace-modals.ci.spec.ts,
 * and so is dismissing the two questions before a flame is replaced.
 */

const flame = {
  version: '1.0',
  metadata: { name: 'Answer net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5, c: 0.25 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
}

const animation = {
  config: { fps: 24, startFrame: 0, endFrame: 61, loop: true },
  tracks: [
    {
      parameterPath: 'palettePhase',
      keyframes: [
        { frame: 0, value: 0 },
        { frame: 61, value: 1 },
      ],
    },
  ],
}

const CUSTOM = {
  id: 'custom_00000000_0000_4000_8000_0000000a05e7',
  name: 'Answer net twist',
  wgsl: 'return vec2f(pos).mul(varInfo.weight)',
  createdAt: 1,
  updatedAt: 1,
}

/** Opens the flame with its animation, stopped. */
async function openAnimated(page: Page, options: { gpu?: boolean } = {}) {
  await openWorkspace(page, { payload: { flame, animation }, ...options })
  await stopPlayback(page)
  const link = await shareLink(page)
  expect(link.payload.animation?.tracks).toHaveLength(1)
  await closeShareLink(page)
}

/** Writes the open flame's parent into the ancestry tree's store, as if the
 *  flame had been bred. The tree reads the store when the page loads. */
async function giveParent(page: Page, name: string) {
  await page.getByRole('button', { name: 'Genetics' }).click()
  await page.getByRole('menuitem', { name: 'Ancestry…' }).click()
  await dialogWith(page, 'Ancestry Tree')
  await page.keyboard.press('Escape')
  await expect(openDialogs(page)).toHaveCount(0)
  const seed = () =>
    page.evaluate(
      (parentName) =>
        new Promise<boolean>((resolve, reject) => {
          const request = window.indexedDB.open('chaos-master-ancestry', 1)
          request.onerror = () => {
            reject(new Error('no ancestry store'))
          }
          request.onsuccess = () => {
            const tx = request.result.transaction('nodes', 'readwrite')
            const nodes = tx.objectStore('nodes')
            const all = nodes.getAll()
            all.onsuccess = () => {
              const child = all.result[0]
              if (!child) return
              const flame = structuredClone(child.flame)
              flame.metadata.name = parentName
              flame.renderSettings.exposure = 0.5
              nodes.put({ ...child, hash: 'parent', name: parentName, flame })
              nodes.put({ ...child, parentA: 'parent', generation: 1 })
            }
            tx.oncomplete = () => {
              request.result.close()
              resolve(all.result.length > 0)
            }
          }
        }),
      name,
    )
  // The tree writes the open flame's own entry a moment after it opens.
  await expect.poll(seed).toBe(true)
}

test.describe('accepting a flame from a dialog', () => {
  test('the simulator: Use best flame replaces the open flame and its animation', async ({
    page,
  }) => {
    await openAnimated(page)
    const before = await flameOf(page)
    await page.getByRole('button', { name: 'Genetics' }).click()
    await page.getByRole('menuitem', { name: 'Simulator…' }).click()
    const dialog = await dialogWith(page, 'Population Simulator')

    // The run scores flames on the CPU, so it finishes without a GPU.
    await dialog.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(dialog.getByText('Top 3 Best of Run')).toBeVisible({
      timeout: 30_000,
    })
    await dialog.getByRole('button', { name: /^Use best flame #1,/ }).click()
    await expect(openDialogs(page)).toHaveCount(0)

    const after = await flameOf(page)
    expect(after).not.toEqual(before)
    expect(after.metadata?.name).not.toBe(flame.metadata.name)
    expect(await animationNow(page)).toBeUndefined()
    await expectOneUndoBringsBack(page, before, animation)
  })

  test('the ancestry tree: Load selected opens a parent without the animation', async ({
    page,
  }) => {
    await openAnimated(page)
    await giveParent(page, 'Answer net parent')
    await openAnimated(page)
    const before = await flameOf(page)
    await page.getByRole('button', { name: 'Genetics' }).click()
    await page.getByRole('menuitem', { name: 'Ancestry…' }).click()
    const dialog = await dialogWith(page, 'Ancestry Tree')
    await dialog.getByRole('button', { name: /^Answer net parent/ }).click()
    await dialog.getByRole('button', { name: 'Load selected' }).click()
    await expect(openDialogs(page)).toHaveCount(0)

    const after = await flameOf(page)
    expect(after.metadata?.name).toBe('Answer net parent')
    expect(after.renderSettings.exposure).toBe(0.5)
    // The parent starts without the open flame's animation.
    expect(await animationNow(page)).toBeUndefined()
    await expectOneUndoBringsBack(page, before, animation)
  })

  test('the gallery: a flame replaces the open one and its animation', async ({
    page,
  }) => {
    // Without WebGPU: the gallery's previews are more than the software
    // adapter holds.
    await openAnimated(page, { gpu: false })
    const before = await flameOf(page)
    await page.getByRole('button', { name: 'Gallery…' }).click()
    const dialog = await dialogWith(page, 'Flame Gallery')
    await dialog
      .locator('button', { has: page.getByText('example2', { exact: true }) })
      .click()
    await expect(openDialogs(page)).toHaveCount(0)

    const loaded = await flameOf(page)
    expect(loaded).not.toEqual(before)
    expect(await animationNow(page)).toBeUndefined()
    await expectOneUndoBringsBack(page, before, animation)

    // Redo opens the gallery flame again, still without the animation.
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    expect(await flameOf(page)).toEqual(loaded)
    expect(await animationNow(page)).toBeUndefined()
  })

  test('the migration: a converted sample replaces the flame and its animation', async ({
    page,
  }) => {
    await openAnimated(page)
    await page.getByRole('button', { name: /Migration$/ }).click()
    const dialog = await dialogWith(page, 'Migration Toolbox')

    // A sample converts as it is picked, and its preview is the button that
    // accepts it. The sample's own button has a title; the preview has none.
    await dialog
      .getByRole('button', { name: 'Sierpinski', exact: true })
      .click()
    await dialog
      .locator('button:not([title])', { hasText: 'Sierpinski' })
      .click()
    await expect(openDialogs(page)).toHaveCount(0)

    expect((await flameOf(page)).metadata?.name).toBe('Sierpinski')
    // A migrated flame has no animation, and does not keep the one before.
    expect(await animationNow(page)).toBeUndefined()
  })

  test('the logo generator: Load replaces the flame and its animation', async ({
    page,
  }) => {
    await openAnimated(page)
    await page.getByRole('button', { name: 'Logo/Favicon' }).click()
    const dialog = await dialogWith(page, 'Icon Generator')

    const generate = dialog.getByRole('button', { name: 'Generate Random' })
    await generate.click()
    // The button is disabled until the new flame is in the generator.
    await expect(generate).toBeEnabled()
    await dialog.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(openDialogs(page)).toHaveCount(0)

    // The generated flame is a new one: none of the open flame's transforms.
    const ids = Object.keys((await flameOf(page)).transforms)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).not.toContain('t1')
    expect(await animationNow(page)).toBeUndefined()
  })
})

test.describe('saving the custom variations a link brings', () => {
  test('a flame link: Save all puts them in the library', async ({ page }) => {
    const using = {
      ...flame,
      transforms: {
        t1: {
          ...flame.transforms.t1,
          variations: { v1: { type: CUSTOM.id, weight: 1 } },
        },
      },
    }
    await openWorkspace(page, {
      payload: { flame: using, customVariations: [CUSTOM] },
    })
    const dialog = await dialogWith(page, 'Custom variations included')
    // Until the answer, the variation is only borrowed for this flame.
    expect(await libraryIds(page)).toEqual([])

    await dialog.getByRole('button', { name: 'Save all' }).click()
    await expect(openDialogs(page)).toHaveCount(0)
    expect(await libraryIds(page)).toEqual([CUSTOM.id])
    await expect(
      toastWith(page, 'Saved 1 custom variation to your library'),
    ).toBeVisible()
  })

  test('a variation link: Save to library puts it in the library', async ({
    page,
  }) => {
    await openWorkspace(page, {
      query: `?cv=${shareParam({ variation: CUSTOM })}`,
    })
    const dialog = await dialogWith(page, 'Shared custom variation')
    expect(await libraryIds(page)).toEqual([])

    await dialog.getByRole('button', { name: 'Save to library' }).click()
    await expect(openDialogs(page)).toHaveCount(0)
    expect(await libraryIds(page)).toEqual([CUSTOM.id])
    await expect(
      toastWith(page, `Saved "${CUSTOM.name}" to your library`),
    ).toBeVisible()
  })
})
