// A draft of the person's running take in the sessions database, so a page that dies before Stop still leaves the take in Recordings.
import { adoptTakeDraft, deleteTakeDraft, putTakeDraft, putTakeDraftNow, takeDraftIds, } from '@/utils/sessionsDB'
import { runningSessionSnapshot, runningTakeId } from './recorder'
import { persistedSession } from './schema'
import type { RecordedAction, RecordedSession } from './schema'
import type { TakeDraft } from '@/utils/sessionsDB'

/**
 * The recorder holds a take in memory until Stop. A reload, a closed tab, a
 * renderer crash or an Android system kill ended it with nothing saved, and a
 * write started as the page goes away does not reliably land. So while a
 * person's take runs, a copy of it sits in the sessions database:
 *
 *  - Written when the take has changed, at most every `MIN_INTERVAL_MS`, and
 *    never more often than `DUTY` times the last write took, so a long take
 *    spends a bounded share of the main thread on it. Also written when the
 *    page is hidden (switching apps, locking the phone, the start of a
 *    reload or close) and on `pagehide`, committed at once: left to
 *    auto-commit, such a write did not land on a navigation in headless
 *    Chrome, and committed it did (utils/sessionsDB.ts `putTakeDraftNow`).
 *    A crash fires neither, so the timed writes are what it leaves behind.
 *  - Dropped when the take ends: in the same transaction that saves it on
 *    Stop (`storeSession` with the draft's id), or on its own on Discard.
 *  - On the next start, a draft nobody is recording into becomes a saved
 *    take (`adoptOrphanedDrafts`).
 *
 * "Nobody is recording into" is a Web Lock: the tab that records holds one
 * named after the draft for as long as the take runs, and the browser lets go
 * of it when that tab closes or dies. Another tab asks for the same lock and
 * waits for it, so it never takes over a take that is still running, and it
 * picks the take up as soon as that tab is gone. Where the browser has no Web
 * Locks, a draft is adopted only once it has not been written for
 * `UNLOCKED_STALE_MS`.
 *
 * An agent's take keeps no draft: the Arcade has its own record of a session
 * a reload cut short (arcade/interruptedSession.ts).
 */

/** The shortest wait between two writes of the same draft. */
export const MIN_INTERVAL_MS = 1000
/** Wait at least this many times the last write's duration before the next. */
export const DUTY = 25
/** Without Web Locks: how long a draft must be untouched before it counts as
 *  left behind. */
export const UNLOCKED_STALE_MS = 10 * 60_000

const LOCK_PREFIX = 'chaos-master:take-draft:'

type Written = {
  actions: readonly RecordedAction[]
  unnamed: number
  /** It landed, or was committed as it was made, so a page that goes now
   *  cannot lose it. */
  safe: boolean
}

type LiveDraft = {
  readonly id: string
  /** The take it is a draft of (`runningTakeId`). */
  readonly takeId: string
  readonly name: () => string
  timer: ReturnType<typeof setTimeout> | undefined
  written: Written | undefined
  /** The write in flight, so the end of the take waits for it: a write that
   *  landed after the take's save would bring the draft back. */
  writing: Promise<void>
  lastWriteMs: number
  /** Resolves the held lock's promise; undefined until the lock is granted. */
  release: (() => void) | undefined
  /** True once the lock is held, or where there are no Web Locks. */
  owned: boolean
}

let live: LiveDraft | undefined

function locks(): LockManager | undefined {
  try {
    return globalThis.navigator?.locks
  } catch {
    return undefined
  }
}

function newDraftId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function unchanged(w: Written | undefined, s: RecordedSession): boolean {
  return (
    w !== undefined &&
    w.unnamed === s.unnamedWriteCount &&
    w.actions.length === s.actions.length &&
    w.actions.every((action, i) => action === s.actions[i])
  )
}

/**
 * Writes the draft when the take changed since the last write. `leaving`: the
 * page is going away, so the write is issued in this tick and committed at
 * once rather than queued behind one still in flight (IndexedDB runs the two
 * in the order they were made either way). A timed write still in flight may
 * not land then, so the same take is written again.
 */
function writeIfChanged(draft: LiveDraft, leaving = false): Promise<void> {
  if (!draft.owned || runningTakeId() !== draft.takeId) return draft.writing
  const session = runningSessionSnapshot()
  if (session === undefined) return draft.writing
  if (unchanged(draft.written, session) && (!leaving || draft.written?.safe)) {
    return draft.writing
  }
  const written: Written = {
    actions: session.actions,
    unnamed: session.unnamedWriteCount,
    safe: leaving,
  }
  draft.written = written
  const record: TakeDraft = {
    id: draft.id,
    name: draft.name(),
    updatedAt: Date.now(),
    session,
  }
  const started = globalThis.performance.now()
  const write = leaving
    ? Promise.all([draft.writing, putTakeDraftNow(record)])
    : draft.writing.then(() => putTakeDraft(record))
  draft.writing = write
    .then(() => {
      written.safe = true
      draft.lastWriteMs = globalThis.performance.now() - started
    })
    .catch((error: unknown) => {
      // The take is still in memory and Stop saves it as before; only the
      // safety copy failed.
      console.warn('[recorder] could not keep a draft of the take', error)
    })
  return draft.writing
}

function schedule(draft: LiveDraft): void {
  const wait = Math.max(MIN_INTERVAL_MS, DUTY * draft.lastWriteMs)
  draft.timer = setTimeout(() => {
    if (live !== draft) return
    if (runningTakeId() !== draft.takeId) {
      // Ended by something that is not Stop or Discard: nothing left to keep.
      void closeTakeDraft(dropDraft)
      return
    }
    void writeIfChanged(draft).finally(() => {
      if (live === draft) schedule(draft)
    })
  }, wait)
}

/** Drops a draft by id, for a take that ended without being saved. */
export function dropDraft(draftId: string | undefined): Promise<void> {
  return draftId === undefined ? Promise.resolve() : deleteTakeDraft(draftId)
}

function onHidden(): void {
  if (live && document.visibilityState === 'hidden') {
    void writeIfChanged(live, true)
  }
}

function onPagehide(): void {
  if (live) void writeIfChanged(live, true)
}

/**
 * Starts keeping a draft of the take that just started recording, `takeId`.
 * `name` is read at every write: what the take would be saved as if stopped
 * then.
 */
export function beginTakeDraft(takeId: string, name: () => string): void {
  // A take only starts when none is recording, so a draft still kept belongs
  // to one that ended without Stop or Discard and before the next check.
  if (live) void closeTakeDraft(dropDraft)
  const draft: LiveDraft = {
    id: newDraftId(),
    takeId,
    name,
    timer: undefined,
    written: undefined,
    writing: Promise.resolve(),
    lastWriteMs: 0,
    release: undefined,
    owned: false,
  }
  live = draft
  const manager = locks()
  if (manager) {
    void manager
      .request(
        LOCK_PREFIX + draft.id,
        () =>
          new Promise<void>((resolve) => {
            draft.release = resolve
            draft.owned = true
            // Ended before the lock came: let it go at once.
            if (live !== draft) resolve()
          }),
      )
      .catch(() => {
        // No lock, no draft: the take still saves on Stop.
      })
  } else {
    draft.owned = true
  }
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', onPagehide)
  schedule(draft)
}

/**
 * Stops keeping the draft. Once any write in flight has landed, `settle` gets
 * the draft's id (undefined when no draft was kept) to drop it, usually in the
 * transaction that saves the take, and only after that does the lock go, so
 * no other tab can take the draft for a take that is ending normally.
 */
export async function closeTakeDraft(
  settle?: (draftId: string | undefined) => Promise<unknown>,
): Promise<void> {
  const draft = live
  live = undefined
  if (draft === undefined) {
    await settle?.(undefined)
    return
  }
  clearTimeout(draft.timer)
  document.removeEventListener('visibilitychange', onHidden)
  window.removeEventListener('pagehide', onPagehide)
  try {
    await draft.writing
    await settle?.(draft.written === undefined ? undefined : draft.id)
  } finally {
    draft.release?.()
  }
}

/** Whether a draft is being kept for a running take. For tests and checks. */
export function keepingTakeDraft(): boolean {
  return live !== undefined
}

/**
 * The longest prefix of the draft's steps that stores as a valid take, the
 * way Stop trims a take that grew past the file limit. Undefined when not
 * even its start is valid. Validity of a prefix only falls as it grows (a
 * step the schema refuses, or the size), so a binary search finds it.
 */
export function savableDraftSession(
  session: RecordedSession,
): RecordedSession | undefined {
  const whole = persistedSession(session)
  if (whole !== undefined) return whole
  let good: RecordedSession | undefined
  let lo = 0
  let hi = session.actions.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const candidate = persistedSession({
      ...session,
      actions: session.actions.slice(0, mid),
    })
    if (candidate === undefined) {
      hi = mid - 1
    } else {
      good = candidate
      lo = mid + 1
    }
  }
  return good
}

/**
 * Turns every draft no tab is recording into into a saved take, and calls
 * `onAdopted` with each saved name. A draft whose tab is still recording is
 * waited for: when that tab ends the take normally the draft is gone by the
 * time the lock comes, and when it dies the draft is saved then.
 */
export async function adoptOrphanedDrafts(
  onAdopted: (name: string) => void,
): Promise<void> {
  let ids: string[]
  try {
    ids = await takeDraftIds()
  } catch {
    return
  }
  const manager = locks()
  for (const id of ids) {
    if (id === live?.id) continue
    const adopt = async (stale: (draft: TakeDraft) => boolean) => {
      const name = await adoptTakeDraft(id, (draft) =>
        stale(draft) ? savableDraftSession(draft.session) : 'keep',
      )
      if (name !== undefined) onAdopted(name)
    }
    if (manager) {
      void manager
        .request(LOCK_PREFIX + id, () => adopt(() => true))
        .catch((error: unknown) => {
          console.warn('[recorder] could not recover a recording', error)
        })
    } else {
      await adopt(
        (draft) => Date.now() - draft.updatedAt >= UNLOCKED_STALE_MS,
      ).catch(() => {})
    }
  }
}
