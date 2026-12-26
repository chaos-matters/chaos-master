// A tile's name comes before its description: the description takes the room
// the name leaves, and only a name with too little room by itself, beside the
// tile's badge, ends in an ellipsis.
import { expect, test } from '@playwright/test'
import { dismissWelcomeIfPresent } from './helpers'

test('every name that fits its tile shows in full', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await dismissWelcomeIfPresent(page, 12_000)
  await page.getByRole('button', { name: 'Load Flame' }).first().click()
  const names = page.locator('dialog[open] [class*="item-name"]')
  await expect(names.first()).toBeVisible()

  const tiles = await names.evaluateAll((elements) =>
    elements.map((name) => {
      const width = (el: Element) => el.getBoundingClientRect().width
      // The same text in the same font with nothing to hold it back. A
      // fraction of a pixel too little is enough for the ellipsis.
      const free = name.cloneNode(true) as HTMLElement
      free.style.cssText = 'position: absolute; width: max-content; flex: none'
      name.parentElement!.append(free)
      const needs = width(free)
      free.remove()
      const badges = [
        ...name.parentElement!.querySelectorAll('[class*="badge"]'),
      ]
      const taken = badges.reduce((sum, badge) => sum + width(badge) + 4, 0)
      // 8px of padding at each end, and the gap before a description.
      const room = width(name.parentElement!) - 16 - taken - 4
      return { text: name.textContent, has: width(name), needs, room }
    }),
  )
  expect(tiles.length).toBeGreaterThan(50)
  expect(
    tiles.filter(({ has, needs, room }) => needs <= room && has < needs - 0.02),
  ).toEqual([])
})
