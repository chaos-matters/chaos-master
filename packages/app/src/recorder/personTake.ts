// A person's take: the one start, stop and discard that the recorder dock, the touch layouts' More menu and leaving the editor all use.
import { createSignal } from 'solid-js'
import { settleGlideBeforeTake } from '@/flame/glide/runtime'
import { downloadBlob } from '@/utils/blob'
import { storeSession } from '@/utils/sessionsDB'
import { cancelSessionRecording, isSessionRecording, runningTakeId, startSessionRecording, stopSessionRecording, } from './recorder'
import { serializeSession, sessionFilename } from './schema'
import { beginTakeDraft, closeTakeDraft, dropDraft } from './takeDraft'
import type { SessionRecordingStartFailureReason, SessionRecordingStartResult, SessionStartExtras, } from './recorder'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/**
 * Pressing Record in the dock and picking Record in a phone's More menu must
 * be the same act: the same snapshot, the same freeze of wall-clock playback,
 * the same draft kept against a page that dies (recorder/takeDraft.ts), the
 * same save to Recordings and the same toast when something goes wrong. So
 * both call these, and so does leaving the editor while a take runs
 * (routing/pageLinks.ts).
 *
 * An agent's take does not come through here: the Arcade starts and saves
 * its own through `ctx.recorder`, and nothing here stops it.
 */

export type ShowToast = (message: string, durationMs?: number) => unknown

/** The take a person started (`runningTakeId`), however it later ended. */
const [personTake, setPersonTake] = createSignal<string>()

/** A take a person started is recording. Not true for an agent's take, nor
 *  for one that starts after a person's take ended some other way. */
export const personTakeRunning = (): boolean => {
  if (!isSessionRecording()) return false
  const id = personTake()
  return id !== undefined && id === runningTakeId()
}

export function recordingStartFailureMessage(
  reason: SessionRecordingStartFailureReason,
): string {
  switch (reason) {
    case 'already-recording':
      return 'A step recording is already in progress'
    case 'workspace-not-serializable':
      return 'Recording could not start — this workspace cannot be serialized'
    case 'workspace-not-recordable':
      return 'Recording could not start — this workspace cannot be recorded safely'
  }
}

/** What a take is saved as: the flame's name, or the time it was stopped. */
export function takeName(flameName: string | undefined, now = new Date()) {
  // A locale timestamp here produced filenames like
  // "Recording_8_7_2026_6_32_32_PM.steps.json" once the filename sanitiser
  // replaced its punctuation; a sortable stamp reads better in both places.
  const stamp = now.toISOString().slice(0, 16).replace('T', ' ')
  return flameName?.trim() || `Recording ${stamp}`
}

export interface PersonTakeStart {
  /** The document to record from. Read when the take starts and, for the
   *  draft's name, while it runs. */
  flame: FlameDescriptor
  /** Timeline, audio and editor side state, read at the moment it starts. */
  extras?: () => SessionStartExtras
  /** Runs only after the recorder accepts the captured workspace. */
  onStarted?: () => void
  /** A main-canvas animation export owns the document right now. */
  blocked?: boolean
  showToast: ShowToast
}

/**
 * Every take's start, a person's and an agent's: a glide in flight lands
 * first, so the take starts from the flame the change arrives at, and only
 * then are the flame and the side state read.
 */
export function startTakeRecording(
  flame: FlameDescriptor,
  extras: () => SessionStartExtras | undefined,
  now?: number,
): SessionRecordingStartResult {
  settleGlideBeforeTake()
  return startSessionRecording(flame, extras(), now)
}

/** Starts a person's take. True when it started; otherwise the toast says
 *  why not. */
export function startPersonTake(options: PersonTakeStart): boolean {
  if (options.blocked) {
    options.showToast(
      'Wait for the animation export to finish before recording',
      4000,
    )
    return false
  }
  // No clone here: startSessionRecording owns that (and cloning a whole
  // flame document twice is not free on large flames). Timeline, audio and
  // sonification state go in alongside it: their commands edit state that
  // does not live in the flame descriptor.
  let result: SessionRecordingStartResult
  try {
    result = startTakeRecording(options.flame, () => options.extras?.())
  } catch (error) {
    console.warn('[recorder] could not capture the workspace state', error)
    options.showToast(
      'Recording could not start — the workspace state could not be captured',
      5000,
    )
    return false
  }
  if (!result.ok) {
    options.showToast(recordingStartFailureMessage(result.reason), 5000)
    return false
  }
  const takeId = runningTakeId()
  setPersonTake(takeId)
  const flame = options.flame
  if (takeId !== undefined) {
    beginTakeDraft(takeId, () => takeName(flame.metadata?.name))
  }
  options.onStarted?.()
  return true
}

export interface PersonTakeStop {
  /** The open flame's name, which the take is saved under. */
  flameName: string | undefined
  showToast: ShowToast
  /** After the take is in Recordings, so the library list refetches. */
  onStored?: () => void
}

/**
 * Stops the running take and saves it to Recordings. Resolves once the save
 * has landed, or once the steps were downloaded instead because storage
 * refused them; true when the take was kept either way.
 *
 * Stopping keeps the recording in the browser rather than pushing a file at
 * the user; the library offers download when they actually want one.
 */
export async function stopAndSavePersonTake(
  options: PersonTakeStop,
): Promise<boolean> {
  const session = stopSessionRecording()
  setPersonTake(undefined)
  if (!session) {
    // No valid take came out of the recorder. The draft, if one was kept,
    // stays for the next start to save what it can of it.
    await closeTakeDraft()
    return false
  }
  const name = takeName(options.flameName)
  try {
    await closeTakeDraft((draftId) => storeSession(session, name, draftId))
    options.onStored?.()
    options.showToast(`Saved "${name}" — ${session.actions.length} steps`, 3500)
  } catch (err: unknown) {
    // Never lose the work to a storage failure: fall back to the file.
    console.warn('[recorder] could not store session', err)
    downloadBlob(
      new Blob([serializeSession(session)], { type: 'application/json' }),
      sessionFilename(name),
    )
    options.showToast(
      'Could not save locally — downloaded the steps instead',
      5000,
    )
  }
  return true
}

/** Throws the running take away, and its draft with it. */
export function discardPersonTake(): void {
  cancelSessionRecording()
  setPersonTake(undefined)
  void closeTakeDraft(dropDraft).catch((error: unknown) => {
    console.warn('[recorder] could not drop the draft of the take', error)
  })
}

/**
 * Stop and save for the running take, as the open editor saves it: its
 * flame's name, its toasts, its library. Set by the editor for as long as it
 * is mounted (hooks/useWorkspaceTake.tsx), so a surface that covers the
 * editor, Home or the Arcade, can still offer Stop.
 */
let stopRunningTake: (() => Promise<boolean>) | undefined

export function provideTakeStop(stop: () => Promise<boolean>): () => void {
  stopRunningTake = stop
  return () => {
    if (stopRunningTake === stop) stopRunningTake = undefined
  }
}

/** Stops and saves the running take the way the editor would. */
export async function stopPersonTake(): Promise<boolean> {
  return (await stopRunningTake?.()) ?? false
}
