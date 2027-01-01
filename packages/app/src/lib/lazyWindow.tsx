/**
 * A window whose code is loaded the first time it is used.
 *
 * The code is fetched before the window opens. Meanwhile a small dialog with
 * the window's name says "Loading…", and if the code does not come, because
 * the connection is gone or a new release replaced the files this page asks
 * for, it says that. So no window opens half, and none takes the editor down.
 */
import { createSignal, getOwner, runWithOwner, Show, useContext, } from 'solid-js'
import { Button } from '@/components/Button/Button'
import { ModalContext } from '@/components/Modal/ModalContext'
import { ModalTitleBar } from '@/components/Modal/ModalTitleBar'
import { hasUndownloadedExport } from '@/utils/exportJobs'
import ui from './lazyWindow.module.css'
import { appAnswers, reloadPage } from './reloadPage'
import { withStyles } from './withStyles'
import type { ReloadStopped } from './reloadPage'

/** What the dialog says instead of "Loading…", and whether a reload is offered. */
export const NOT_LOADED: Record<'failed' | ReloadStopped, string> = {
  failed:
    "This window couldn't load. The app may have been updated since you opened it, and a reload gets the current version. If you've changed your flame, it goes into Recents first, as a new entry.",
  offline:
    "This window couldn't load, because the app can't be reached right now. Your flame is still open. Once you're back online, open the window again. If it still doesn't load, you can reload from there.",
  full: "Recents is full, so your flame can't be added and the page wasn't reloaded. Delete one in Library, or use Save for Later to replace the oldest.",
  refused:
    "This device refused to store your flame, so the page wasn't reloaded. Export a PNG to keep the flame.",
}

/** Added to `failed`, beside the reload it offers. */
export const EXPORT_WAITS =
  "Your finished export hasn't been downloaded yet, and a reload drops it."

function WaitingForWindow(props: {
  title: string
  loading: Promise<unknown>
  respond: (loaded: boolean) => void
}) {
  const [problem, setProblem] = createSignal<keyof typeof NOT_LOADED>()
  const [reloading, setReloading] = createSignal(false)
  void props.loading.then(
    () => {
      props.respond(true)
    },
    async () => {
      setProblem((await appAnswers()) ? 'failed' : 'offline')
    },
  )

  async function reload() {
    setReloading(true)
    const stopped = await reloadPage()
    if (stopped) setProblem(stopped)
    setReloading(false)
  }

  return (
    <>
      <ModalTitleBar
        onClose={() => {
          props.respond(false)
        }}
      >
        {props.title}
      </ModalTitleBar>
      <div class={ui.body}>
        <Show when={problem()} fallback={<p role="status">Loading…</p>}>
          {(what) => (
            <p role="alert">
              {NOT_LOADED[what()]}
              <Show when={what() === 'failed' && hasUndownloadedExport()}>
                {' '}
                {EXPORT_WAITS}
              </Show>
            </p>
          )}
        </Show>
        <Show when={problem() === 'failed'}>
          <div class={ui.actions}>
            <Button
              primary
              disabled={reloading()}
              onClick={() => void reload()}
            >
              {reloading() ? 'Reloading…' : 'Reload page'}
            </Button>
          </div>
        </Show>
      </div>
    </>
  )
}

/**
 * @returns the window's `create(module)`, made once and kept, or undefined
 * when the window did not load, was closed while it loaded, or is on its way
 * already: then there is nothing to open. A failed fetch is not kept, so the
 * next call asks again. A browser that remembers a failed module for the life
 * of the page (Chrome and Firefox before 155) needs the reload.
 */
export function lazyWindow<M, T>(
  title: string,
  load: () => Promise<M>,
  create: (module: M) => T,
): () => Promise<T | undefined> {
  const owner = getOwner()
  const requestModal = useContext(ModalContext)
  const fetchWindow = withStyles(load)
  let kept: { window: T } | undefined
  let loading: Promise<void> | undefined
  let waiting = false

  return async function open() {
    if (kept) return kept.window
    if (waiting) return undefined
    if (!requestModal) throw new Error(`${title} opens outside <Modal>.`)
    const fetching = (loading ??= fetchWindow()
      .then((module) => {
        kept = { window: runWithOwner(owner, () => create(module))! }
      })
      .catch((err: unknown) => {
        console.error(`[window] could not load ${title}`, err)
        loading = undefined
        throw err
      }))
    waiting = true
    const loaded = await requestModal<boolean | undefined>({
      class: ui.waiting,
      content: ({ respond }) => (
        <WaitingForWindow title={title} loading={fetching} respond={respond} />
      ),
    })
    waiting = false
    return loaded ? kept!.window : undefined
  }
}

/** For a window the caller draws itself, with Solid's `lazy` and the same
 *  `load`: resolves to whether it may. */
export function windowReady(
  title: string,
  load: () => Promise<unknown>,
): () => Promise<boolean> {
  const open = lazyWindow(title, load, () => true)
  return async () => (await open()) === true
}
