// Opens the workspace on a known flame and reads back what it holds, for the
// characterization specs that guard MainWorkspace while it is taken apart
// (refactor WP5).
import { deflateSync, inflateSync } from 'node:zlib'
import { expect } from './helpers'
import { callTool } from './pilotLock'
import type { Locator, Page } from '@playwright/test'

/**
 * These specs hold on the software adapter CI runs on, which loses its WebGPU
 * device about half a second after load. So nothing here waits on a rendered
 * frame or reads a pixel: every check reads the flame the workspace holds
 * (through WebMCP's `get_flame_detail`), a dialog, a link or the history.
 */

export type Affine2D = {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

export const IDENTITY_2D: Affine2D = { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }

/** Row-major 3x4, as initExample3D writes it: a, f and k on the diagonal. */
export const IDENTITY_3D = {
  a: 1,
  b: 0,
  c: 0,
  d: 0,
  e: 0,
  f: 1,
  g: 0,
  h: 0,
  i: 0,
  j: 0,
  k: 1,
  l: 0,
}

/** `?flame=` as the app writes it: JSON, zlib deflate, unpadded base64url. */
export function shareParam(payload: unknown): string {
  return deflateSync(Buffer.from(JSON.stringify(payload), 'utf8'), {
    level: 9,
  }).toString('base64url')
}

/** What a `?flame=` or `?cv=` parameter carries, decoded the way the app
 *  reads it (utils/jsonQueryParam.ts). */
export function decodeParam(param: string): unknown {
  return JSON.parse(inflateSync(Buffer.from(param, 'base64url')).toString())
}

/** Present only once MainWorkspace itself has rendered. */
export const workspaceMenu = (page: Page) =>
  page.getByRole('button', { name: /^Lumen Apeiron v\S+ menu$/ })

/** The dialogs open on the page; the top one is last. */
export const openDialogs = (page: Page) => page.locator('dialog[open]')

/** The dialog on top, once its code has loaded (lib/lazyWindow.tsx) and it has
 *  the text it is known by. */
export async function dialogWith(page: Page, text: string | RegExp) {
  const dialog = openDialogs(page).last()
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await expect(
    openDialogs(page).getByText('Loading…', { exact: true }),
  ).toHaveCount(0, { timeout: 10_000 })
  await expect(dialog.getByText(text).first()).toBeVisible()
  return dialog
}

export type FlameDetail = {
  metadata?: { name?: string }
  transforms: Record<
    string,
    {
      probability: number
      visible?: boolean
      preAffine: Record<string, number>
      variations: Record<string, { type: string; weight: number }>
    }
  >
  renderSettings: {
    dimensions?: number
    camera: { zoom: number; position: [number, number]; rotation?: number }
    camera3D: {
      theta: number
      phi: number
      radius: number
      fov: number
      roll: number
      target: [number, number, number]
    }
  } & Record<string, unknown>
}

/** The whole flame the workspace holds. */
export const flameOf = (page: Page) =>
  callTool<FlameDetail>(page, 'get_flame_detail', { section: 'full' })

/** What Undo and Redo would act on. */
export const undoStateOf = (page: Page) =>
  callTool<{ canUndo: boolean; canRedo: boolean; undoTarget: string | null }>(
    page,
    'get_undo_state',
  )

/** Ids of the generated symmetry transforms. */
export const symmetryIds = (flame: FlameDetail) =>
  Object.keys(flame.transforms).filter((id) => id.startsWith('_sym__'))

/**
 * Opens the editor, on `payload` as a share link when one is given, with the
 * welcome screen already dismissed. Every `/api` request is answered 503: no
 * shortener, no preview upload, no gallery from the network, so a link in a
 * dialog is always the full `?flame=` one.
 */
export async function openWorkspace<Arg>(
  page: Page,
  options: {
    payload?: unknown
    /** A query of its own, such as `?cv=`, in place of the one `payload`
     *  makes. */
    query?: string
    /** Runs in the page before any of its scripts, after the welcome flag
     *  is set, with `initArg`. */
    init?: (arg: Arg) => void
    initArg?: Arg
    /** The touch layout has More where the desktop has the workspace menu. */
    touch?: boolean
    /** False leaves the page without WebGPU: the editor stays usable and
     *  previews show their posters (lib/Root.tsx). For a spec that mounts many
     *  previews, which the software adapter loses its device under. */
    gpu?: boolean
    /** Routes of its own for the app's API, in place of the 503 every other
     *  request gets. */
    api?: () => Promise<void>
  } = {},
) {
  if (options.gpu === false) {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'gpu', {
        get: () => undefined,
      })
    })
  }
  await page.addInitScript(() => {
    localStorage.setItem('chaos-master-welcome-dismissed', 'true')
  })
  if (options.init) {
    // Playwright types the argument as it arrives serialized; the callers
    // pass plain JSON, which arrives as it was sent.
    const init = options.init as (arg: unknown) => void
    await page.addInitScript(init, options.initArg)
  }
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 503, body: '' }),
  )
  // Registered after the catch-all, so they are asked first.
  await options.api?.()
  const query =
    options.query ??
    (options.payload === undefined
      ? ''
      : `?flame=${shareParam(options.payload)}`)
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' })
  const ready = options.touch ? moreButton(page) : workspaceMenu(page)
  await expect(ready).toBeVisible({ timeout: 20_000 })
  await page.waitForFunction(() => 'webmcp' in window, undefined, {
    timeout: 20_000,
  })
}

/** The touch layout's More, which opens the More list. */
export const moreButton = (page: Page) =>
  page.getByRole('button', { name: 'More', exact: true }).first()

/** A toast, by its text. Toasts are the children of the one live region the
 *  toast host announces them in (components/Toast/Toast.tsx). */
export const toastWith = (page: Page, text: string): Locator =>
  page.locator('[aria-live="polite"] > *').filter({ hasText: text })

/** The ids the saved custom-variation library holds, sorted. */
export const libraryIds = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('chaos-master-custom-variations')
    if (!raw) return []
    const store = JSON.parse(raw) as { variations: Record<string, unknown> }
    return Object.keys(store.variations).sort()
  })

/** The names Recents holds, newest first. */
export const recentNames = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('chaos-master-recent-flames')
    if (!raw) return []
    return (JSON.parse(raw) as { name: string }[]).map((entry) => entry.name)
  })

export type SharePayload = {
  flame: FlameDetail
  animation?: {
    tracks: {
      parameterPath: string
      keyframes: { frame: number; value: number }[]
    }[]
    config: Record<string, unknown>
  }
  audio?: unknown
  customVariations?: unknown[]
}

/** Opens Share Link from the toolbar and reads the link it offers. */
export async function shareLink(page: Page) {
  await page.getByRole('button', { name: 'Share Link' }).click()
  return await readShareLink(page)
}

/** Reads the link the open Share Link dialog offers. */
export async function readShareLink(page: Page) {
  const dialog = openDialogs(page)
  await expect(dialog.getByText('Share Link', { exact: true })).toBeVisible()
  const box = dialog.locator('textarea')
  await expect(box).toHaveValue(/[?&]flame=/)
  const url = new URL(await box.inputValue())
  const param = url.searchParams.get('flame')!
  return { url, payload: decodeParam(param) as SharePayload }
}

/** Closes the Share Link dialog with its Close button. */
export async function closeShareLink(page: Page) {
  await openDialogs(page)
    .getByRole('button', { name: 'Close', exact: true })
    .click()
  await expect(openDialogs(page)).toHaveCount(0)
}

/** What a link's tracks say, without the fields the timeline adds when it
 *  loads them. */
export const keyframesOf = (payload: SharePayload) =>
  payload.animation?.tracks.map((track) => ({
    parameterPath: track.parameterPath,
    keyframes: track.keyframes.map(({ frame, value }) => ({ frame, value })),
  }))

/** The animation the open document has, as Share Link carries it: none
 *  once its tracks are gone. */
export async function animationNow(page: Page) {
  const link = await shareLink(page)
  await closeShareLink(page)
  return link.payload.animation
}

/** One Undo brings back the flame a load replaced and its animation
 *  (docs/specs/timeline-and-audio-modulation.ears.md, REQ-TA-050). */
export async function expectOneUndoBringsBack(
  page: Page,
  before: FlameDetail,
  animation: { tracks: unknown[]; config: Record<string, unknown> },
) {
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  expect(await flameOf(page)).toEqual(before)
  const link = await shareLink(page)
  await closeShareLink(page)
  expect(keyframesOf(link.payload)).toEqual(animation.tracks)
  expect(link.payload.animation?.config).toMatchObject(animation.config)
}

/**
 * A share link with an animation starts playing as it opens, and the view
 * controls stay disabled while it plays. This stops it the way a person does,
 * on the sidebar's playback cover.
 */
export async function stopPlayback(page: Page) {
  const label = page.getByText('Tap to stop animation')
  await expect(label).toBeVisible({ timeout: 10_000 })
  // The cover takes the click, not its label.
  await label.locator('..').click()
  await expect(label).toBeHidden()
}
