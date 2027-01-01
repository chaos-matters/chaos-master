/**
 * A window whose code is on its way, or never comes: the connection is gone,
 * or a new release replaced the files the open page asks for. The click must
 * say so, in a dialog with the window's name, and the editor must live on.
 */
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from '@/components/Modal/Modal'
import { dismissJob, enqueueAnimationJob, enqueueImageJob, exportJobs, markJobDownloaded, setJobResult, } from '@/utils/exportJobs'
import { EXPORT_WAITS, lazyWindow, NOT_LOADED } from './lazyWindow'
import { keepFlameOnReload } from './reloadPage'
import type { FlushOutcome } from './documentLoad'
import type { AnimationJobSpec, ImageJobSpec } from '@/utils/exportJobs'

type Module = { window: string }

/** The launcher of a window named "Ancestry Tree", and the say over each fetch. */
function mountWindow() {
  const fetches = [
    Promise.withResolvers<Module>(),
    Promise.withResolvers<Module>(),
  ] as const
  let asked = 0
  const load = vi.fn(() => fetches[asked++]!.promise)
  const create = vi.fn((module: Module) => module.window)
  let open!: () => Promise<string | undefined>
  const Host = () => {
    open = lazyWindow('Ancestry Tree', load, create)
    return null
  }
  render(() => (
    <Modal>
      <Host />
    </Modal>
  ))
  return { open: () => open(), load, create, fetches }
}

const dialogs = () => document.querySelectorAll('dialog')
const reloadButton = () => screen.queryByRole('button', { name: 'Reload page' })

let appIsThere: boolean
beforeEach(() => {
  appIsThere = true
  vi.stubGlobal('fetch', () =>
    appIsThere
      ? Promise.resolve(new Response(null))
      : Promise.reject(new TypeError('Failed to fetch')),
  )
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a window on its way', () => {
  it('has a dialog with its name that says so, and gives way to the window', async () => {
    const { open, load, create, fetches } = mountWindow()
    const opened = open()

    const dialog = dialogs()[0]!
    const title = document.getElementById(
      dialog.getAttribute('aria-labelledby')!,
    )
    expect(title?.textContent).toBe('Ancestry Tree')
    expect(screen.getByRole('status').textContent).toBe('Loading…')

    fetches[0].resolve({ window: 'the tree' })
    await expect(opened).resolves.toBe('the tree')
    expect(dialogs()).toHaveLength(0)

    // Kept: the next one opens without a fetch or a dialog.
    await expect(open()).resolves.toBe('the tree')
    expect(create).toHaveBeenCalledOnce()
    expect(load).toHaveBeenCalledOnce()
  })

  it('does not open once it was closed, however late its code comes', async () => {
    const { open, load, fetches } = mountWindow()
    const opened = open()
    fireEvent.keyDown(document, { code: 'Escape' })

    await expect(opened).resolves.toBeUndefined()
    fetches[0].resolve({ window: 'the tree' })
    await expect(open()).resolves.toBe('the tree')
    expect(load).toHaveBeenCalledOnce()
  })

  it('opens once, however often it is asked for meanwhile', async () => {
    const { open, fetches } = mountWindow()
    const first = open()
    await expect(open()).resolves.toBeUndefined()
    expect(dialogs()).toHaveLength(1)
    fetches[0].resolve({ window: 'the tree' })
    await expect(first).resolves.toBe('the tree')
  })
})

describe('a window that does not load', () => {
  it('says so until it is closed, and asks again the next time', async () => {
    const { open, fetches } = mountWindow()
    const opened = open()
    fetches[0].reject(new TypeError('Failed to fetch the module'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      NOT_LOADED.failed,
    )
    expect(reloadButton()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
    await expect(opened).resolves.toBeUndefined()

    const again = open()
    fetches[1].resolve({ window: 'the tree' })
    await expect(again).resolves.toBe('the tree')
  })

  describe('with exports in the tracker', () => {
    const video = { frameStart: 0, frameEnd: 9, playCount: 1 }
    const finish = (id: string) => {
      setJobResult(id, { blobUrl: 'blob:export', width: 640, height: 360 })
      return id
    }
    const animation = () => enqueueAnimationJob(video as AnimationJobSpec)

    async function message() {
      const { open, fetches } = mountWindow()
      void open()
      fetches[0].reject(new TypeError('Failed to fetch the module'))
      return (await screen.findByRole('alert')).textContent
    }
    afterEach(() => {
      for (const { id } of [...exportJobs()]) dismissJob(id)
    })

    it('says that a reload drops a finished one that waits for its download', async () => {
      finish(animation())
      expect(await message()).toBe(`${NOT_LOADED.failed} ${EXPORT_WAITS}`)
    })

    it.each([
      [
        'was downloaded',
        () => {
          markJobDownloaded(finish(animation()))
        },
      ],
      ['is not finished', animation],
      [
        'is an image, which downloads itself',
        () => finish(enqueueImageJob({} as ImageJobSpec)),
      ],
    ])('does not when it %s', async (_, queue) => {
      queue()
      expect(await message()).toBe(NOT_LOADED.failed)
    })

    it('does not where no reload is offered', async () => {
      appIsThere = false
      finish(animation())
      expect(await message()).toBe(NOT_LOADED.offline)
    })
  })

  it('offers no reload while nothing answers', async () => {
    appIsThere = false
    const { open, fetches } = mountWindow()
    void open()
    fetches[0].reject(new TypeError('Failed to fetch the module'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      NOT_LOADED.offline,
    )
    expect(reloadButton()).toBeNull()
  })

  it.each(['full', 'refused'] satisfies FlushOutcome[])(
    'says why the page stayed when the flame could not be kept: %s',
    async (outcome) => {
      const forget = keepFlameOnReload(() => ({ outcome, name: 'Open' }))
      const { open, fetches } = mountWindow()
      void open()
      fetches[0].reject(new TypeError('Failed to fetch the module'))
      await screen.findByRole('alert')

      // While it asks whether the app answers, a second press does nothing.
      const button = reloadButton()! as HTMLButtonElement
      fireEvent.click(button)
      expect(button.textContent).toBe('Reloading…')
      expect(button.disabled).toBe(true)
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe(NOT_LOADED[outcome])
      })
      expect(reloadButton()).toBeNull()
      forget()
    },
  )
})
