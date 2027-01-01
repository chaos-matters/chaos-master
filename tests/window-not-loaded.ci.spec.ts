// A window whose code is gone, as after a new release, in a real browser: the
// editor stays, and "Reload page" puts the edited flame into Recents first
// (docs/specs/documentation-panel-and-seo.ears.md, REQ-DS-002 and REQ-DS-041).
import { expect, openWorkspaceMenuItem, test } from './helpers'
import { callTool } from './pilotLock'
import { dialogWith, flameOf, openDialogs, openWorkspace, recentNames, toastWith, workspaceMenu, } from './workspaceNet'
import type { Page } from '@playwright/test'

const CODE = /\/assets\/DocumentationModal-[^/]+\.js/

const rename = (page: Page, name: string) =>
  callTool(page, 'execute_command', {
    commandId: 'flame.setMetadata',
    args: [{ name }],
  })

const gone = {
  'a 404': { status: 404, contentType: 'text/plain', body: 'Not Found' },
  // The live host answers a missing file with the start page.
  'the start page': {
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><title>Lumen Apeiron</title>',
  },
}

for (const [answer, response] of Object.entries(gone)) {
  test(`a window answered with ${answer} says so, and the reload keeps the flame`, async ({
    page,
  }) => {
    await page.route(CODE, (route) => route.fulfill(response))
    await openWorkspace(page)
    await rename(page, 'Kept over the reload')
    await openWorkspaceMenuItem(page, /Documentation/)

    const dialog = page.getByRole('dialog', { name: 'Documentation' })
    await expect(dialog.getByRole('alert')).toContainText("couldn't load")
    await page.keyboard.press('Escape')
    await expect(openDialogs(page)).toHaveCount(0)
    expect((await flameOf(page)).metadata?.name).toBe('Kept over the reload')

    await openWorkspaceMenuItem(page, /Documentation/)
    await page.unroute(CODE)
    await dialog.getByRole('button', { name: 'Reload page' }).click()
    await expect(
      toastWith(
        page,
        'Your edited flame "Kept over the reload" is in Recents.',
      ),
    ).toBeVisible({ timeout: 20_000 })
    expect(await recentNames(page)).toEqual(['Kept over the reload'])

    await openWorkspaceMenuItem(page, /Documentation/)
    await expect(dialog.getByText('Catalog & Reference')).toBeVisible()
  })
}

// The workspace puts this one up itself, with Solid's `lazy`: an empty box
// was all that came.
test('Ancestry Tree says so too, and nothing opens once that is closed', async ({
  page,
}) => {
  await page.route(/\/assets\/AncestryTreeModal-[^/]+\.js/, (route) =>
    route.fulfill(gone['a 404']),
  )
  await openWorkspace(page)
  await page.getByRole('button', { name: 'Genetics' }).click()
  await page.getByRole('menuitem', { name: /Ancestry/ }).click()

  const dialog = page.getByRole('dialog', { name: 'Ancestry Tree' })
  await expect(dialog.getByRole('alert')).toContainText("couldn't load")
  await page.keyboard.press('Escape')
  await expect(openDialogs(page)).toHaveCount(0)
  await expect(workspaceMenu(page)).toBeVisible()
})

test('a closed dialog gives the focus back to what opened it', async ({
  page,
}) => {
  await openWorkspace(page)
  const opener = page.getByRole('button', { name: 'Share Link' })
  await opener.click()
  await dialogWith(page, 'Share Link')
  await expect(opener).not.toBeFocused()
  await page.keyboard.press('Escape')
  await expect(openDialogs(page)).toHaveCount(0)
  await expect(opener).toBeFocused()
})
