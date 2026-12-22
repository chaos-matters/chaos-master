/**
 * A person's take survives a page that dies before Stop: a draft of it is
 * kept in the sessions database while it records, the next start turns a
 * draft nobody is recording into a saved take, and a take that ends normally
 * leaves no draft behind. Two tabs never take over each other's live take.
 */
import 'fake-indexeddb/auto'
import '@/commands/builtins'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { adoptTakeDraft, loadStoredSessions, putTakeDraft, takeDraftIds, } from '@/utils/sessionsDB'
import { discardPersonTake, personTakeRunning, startPersonTake, stopAndSavePersonTake, } from './personTake'
import { cancelSessionRecording, recordSyntheticAction, startSessionRecording, } from './recorder'
import { SESSION_FORMAT_VERSION } from './schema'
import { adoptOrphanedDrafts, closeTakeDraft, keepingTakeDraft, MIN_INTERVAL_MS, savableDraftSession, UNLOCKED_STALE_MS, } from './takeDraft'
import type { RecordedSession } from './schema'
import type { TakeDraft } from '@/utils/sessionsDB'

/** A LockManager with the two behaviours a draft relies on: a held lock
 *  makes the next request wait, and the holder's promise settling frees it. */
function fakeLocks() {
  const tails = new Map<string, Promise<void>>()
  const request = (
    name: string,
    optionsOrCallback: unknown,
    maybeCallback?: (lock: unknown) => unknown,
  ): Promise<unknown> => {
    const callback = (
      typeof optionsOrCallback === 'function'
        ? optionsOrCallback
        : maybeCallback
    ) as (lock: unknown) => unknown
    const previous = tails.get(name) ?? Promise.resolve()
    const run = previous.then(() => callback({ name, mode: 'exclusive' }))
    const tail = run.then(
      () => {},
      () => {},
    )
    tails.set(name, tail)
    void tail.then(() => {
      if (tails.get(name) === tail) tails.delete(name)
    })
    return run
  }
  return { request, held: (name: string) => tails.has(name) }
}

const toast = vi.fn()

function draftOf(id: string, updatedAt = Date.now()): TakeDraft {
  const session: RecordedSession = {
    version: SESSION_FORMAT_VERSION,
    app: { version: 'test', flameSchemaVersion: 'test' },
    createdAt: '2026-12-22T00:00:00.000Z',
    initial: deepClone(examples.example1),
    actions: [{ t: 0, id: 'flame.setGamma', args: [2] }],
    unnamedWriteCount: 0,
  }
  return { id, name: `Take ${id}`, updatedAt, session }
}

/** The draft written when the page is hidden, as a reload or close starts. */
async function hidePage() {
  // The draft writes once its lock has come, a task after the take started.
  await new Promise((resolve) => setTimeout(resolve, 0))
  window.dispatchEvent(new Event('pagehide'))
  await vi.waitFor(async () => {
    expect(await takeDraftIds()).toHaveLength(1)
  })
}

let locks: ReturnType<typeof fakeLocks>

beforeEach(() => {
  locks = fakeLocks()
  Object.defineProperty(globalThis.navigator, 'locks', {
    value: locks,
    configurable: true,
  })
  toast.mockReset()
})

afterEach(async () => {
  vi.useRealTimers()
  cancelSessionRecording()
  await closeTakeDraft()
  const raw = new Dexie('chaos-master-sessions')
  raw.version(2).stores({ sessions: '++id, timestamp', drafts: 'id' })
  await raw.table('sessions').clear()
  await raw.table('drafts').clear()
  raw.close()
  Reflect.deleteProperty(globalThis.navigator, 'locks')
  vi.restoreAllMocks()
})

function startTake() {
  expect(
    startPersonTake({ flame: deepClone(examples.example1), showToast: toast }),
  ).toBe(true)
}

describe('a draft of the running take', () => {
  it('is written while a person records and holds its lock', async () => {
    startTake()
    recordSyntheticAction('flame.setGamma', [3], 'Set gamma')
    await hidePage()
    const [id] = await takeDraftIds()
    expect(locks.held(`chaos-master:take-draft:${id}`)).toBe(true)
  })

  it('is committed at once when the page goes, even with a timed write of it in flight', async () => {
    await takeDraftIds() // Opens the database.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const commit = vi.spyOn(IDBTransaction.prototype, 'commit')
    startTake()
    recordSyntheticAction('flame.setGamma', [3], 'Set gamma')
    await vi.advanceTimersByTimeAsync(0) // Its lock comes.
    vi.advanceTimersByTime(MIN_INTERVAL_MS) // The timed write starts,
    window.dispatchEvent(new Event('pagehide')) // and the page goes.
    expect(commit).toHaveBeenCalledTimes(1)
    // A write already committed is not made a second time.
    window.dispatchEvent(new Event('pagehide'))
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('is dropped in the save when the take is stopped', async () => {
    startTake()
    recordSyntheticAction('flame.setGamma', [3], 'Set gamma')
    await hidePage()
    expect(
      await stopAndSavePersonTake({ flameName: 'Waltz', showToast: toast }),
    ).toBe(true)
    expect(await takeDraftIds()).toEqual([])
    const saved = await loadStoredSessions()
    expect(saved.map((entry) => entry.name)).toEqual(['Waltz'])
    expect(saved[0]?.session.actions.map((a) => a.args)).toEqual([[3]])
    expect(personTakeRunning()).toBe(false)
  })

  it('is dropped when the take is discarded', async () => {
    startTake()
    recordSyntheticAction('flame.setGamma', [3], 'Set gamma')
    await hidePage()
    discardPersonTake()
    await vi.waitFor(async () => {
      expect(await takeDraftIds()).toEqual([])
    })
    expect(await loadStoredSessions()).toEqual([])
  })

  it('is not kept for a take that does not start from Record', () => {
    startSessionRecording(deepClone(examples.example1))
    expect(keepingTakeDraft()).toBe(false)
    expect(personTakeRunning()).toBe(false)
  })
})

describe('the next start', () => {
  it('saves a draft nobody records into, and says so', async () => {
    await putTakeDraft(draftOf('orphan'))
    const adopted = vi.fn()
    await adoptOrphanedDrafts(adopted)
    await vi.waitFor(() => {
      expect(adopted).toHaveBeenCalledWith('Take orphan')
    })
    expect(await takeDraftIds()).toEqual([])
    const saved = await loadStoredSessions()
    expect(saved.map((entry) => entry.name)).toEqual(['Take orphan'])
  })

  it('lists a recovered take under the time it was recorded, not the time it was found', async () => {
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000
    await putTakeDraft(draftOf('orphan', threeDaysAgo))
    const adopted = vi.fn()
    await adoptOrphanedDrafts(adopted)
    await vi.waitFor(() => {
      expect(adopted).toHaveBeenCalled()
    })
    const [saved] = await loadStoredSessions()
    expect(saved?.timestamp).toBe(threeDaysAgo)
  })

  it('leaves a take another tab is recording alone, and saves it once that tab dies', async () => {
    await putTakeDraft(draftOf('live'))
    let otherTabDies!: () => void
    void locks.request(
      'chaos-master:take-draft:live',
      () =>
        new Promise<void>((resolve) => {
          otherTabDies = resolve
        }),
    )
    const adopted = vi.fn()
    await adoptOrphanedDrafts(adopted)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(adopted).not.toHaveBeenCalled()
    expect(await takeDraftIds()).toEqual(['live'])

    otherTabDies()
    await vi.waitFor(() => {
      expect(adopted).toHaveBeenCalledWith('Take live')
    })
    expect(await loadStoredSessions()).toHaveLength(1)
  })

  it('saves nothing for a take the other tab stopped normally', async () => {
    startTake()
    recordSyntheticAction('flame.setGamma', [3], 'Set gamma')
    await hidePage()
    // Another tab boots meanwhile and waits for this take's lock, the way its
    // adoptOrphanedDrafts does.
    const [id] = await takeDraftIds()
    const adopted = locks.request(`chaos-master:take-draft:${id}`, () =>
      adoptTakeDraft(id!, (draft) => savableDraftSession(draft.session)),
    )
    await stopAndSavePersonTake({ flameName: 'Waltz', showToast: toast })
    await expect(adopted).resolves.toBeUndefined()
    expect((await loadStoredSessions()).map((e) => e.name)).toEqual(['Waltz'])
  })

  it('without Web Locks, waits until a draft has been left untouched', async () => {
    Reflect.deleteProperty(globalThis.navigator, 'locks')
    await putTakeDraft(draftOf('fresh'))
    await putTakeDraft(draftOf('stale', Date.now() - UNLOCKED_STALE_MS - 1))
    const adopted = vi.fn()
    await adoptOrphanedDrafts(adopted)
    expect(adopted.mock.calls).toEqual([['Take stale']])
    expect(await takeDraftIds()).toEqual(['fresh'])
  })
})

describe('what a draft saves as', () => {
  it('is the longest prefix of its steps that stores as a valid take', () => {
    const { session } = draftOf('x')
    const steps: RecordedSession['actions'] = [
      { t: 0, id: 'flame.setGamma', args: [2] },
      { t: 10, id: 'flame.setGamma', args: [3] },
      // A step no saved take may hold.
      { t: 20, id: 'history.undo', args: [] },
      { t: 30, id: 'flame.setGamma', args: [4] },
    ]
    const saved = savableDraftSession({ ...session, actions: steps })
    expect(saved?.actions.map((a) => a.args)).toEqual([[2], [3]])
  })
})
