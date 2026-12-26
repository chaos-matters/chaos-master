/**
 * One Undo takes a whole-document load back: the flame, and the animation the
 * load left behind.
 *
 * A load starts the incoming flame without the outgoing one's animation, and
 * `loadTracks` clears the timeline's own undo stacks so an old flame's tracks
 * can never land on another flame (utils/timeline.ts). So the animation has
 * to travel with the load's one flame-history entry, the way the palette's
 * outgoing colours do (recorder/replayPaletteState.ts).
 *
 * The entry holds the state from the other side of it and swaps it with the
 * one on screen each time it is crossed. Undo puts back the tracks, the
 * timeline settings, whether animation is on and whether the timeline is
 * shown, as they were just before the load; Redo puts back the loaded
 * flame's, as they were when Undo took them down. Playback stops first.
 * The flame an Undo brings back counts as unsaved, in a Recents entry this
 * step keeps for it, since an entry it had before may hold other work by
 * now; a Redo is the load again, clean (hooks/useWorkspaceAutosave.ts).
 *
 * The timeline's stacks are left as they are. Every timeline step made after
 * the load has a later journal stamp than the load, so by the time Undo
 * reaches the load they are on the redo side, where only a Redo of the load
 * can bring them back into reach. The timeline steps from before the load
 * were cleared when it happened, and stay gone.
 */
import { untrack } from 'solid-js'
import { deepClone } from '@/utils/clone'
import type { HistoryCommitOptions } from '@/utils/createStoreHistory'
import type { TimelineState } from '@/utils/timeline'

/** What one load's history entry carries besides the flame. */
export type LoadUndoEffects = Required<
  Pick<HistoryCommitOptions, 'undoEffect' | 'redoEffect'>
>

export interface LoadUndoWorkspace {
  timeline: Pick<
    TimelineState,
    | 'tracks'
    | 'setTracks'
    | 'config'
    | 'setConfig'
    | 'currentFrame'
    | 'setCurrentFrame'
    | 'setPreviewHeld'
    | 'pause'
  >
  animationEnabled: () => boolean
  setAnimationEnabled: (enabled: boolean) => void
  showTimeline: () => boolean
  setShowTimeline: (shown: boolean) => void
  sessions: LoadUndoSessions
}

/** Where the flame on screen saves after a crossing of a load
 *  (hooks/useWorkspaceAutosave.ts). */
export interface LoadUndoSessions {
  /** After an Undo: unsaved, in the entry `id` names or a new one. Returns
   *  which one it is, and what the loaded flame still had to save. */
  startUnsaved: (id?: string) => { entry: string; left: LoadedFlameWork }
  /** After a Redo: as after the load itself, less what `left` says. */
  startLoaded: (left: LoadedFlameWork) => void
}

/** What a loaded flame still had to save when an Undo left it. */
export interface LoadedFlameWork {
  owes: boolean
  /** Its sound wiring as last loaded or saved: no Undo touches the wiring. */
  wiring: string | undefined
}

/**
 * @returns a function to call just before a load writes the flame, while the
 * outgoing animation is still on screen. What it returns goes on the load's
 * history entry.
 */
export function createLoadUndo(
  workspace: LoadUndoWorkspace,
): () => LoadUndoEffects {
  const { timeline } = workspace
  const capture = () => ({
    tracks: deepClone(timeline.tracks()),
    config: deepClone(timeline.config()),
    frame: timeline.currentFrame(),
    animationEnabled: workspace.animationEnabled(),
    showTimeline: workspace.showTimeline(),
  })
  const restore = (state: ReturnType<typeof capture>) => {
    // Before the playhead moves, so the Pause names where playback got to.
    timeline.pause()
    timeline.setTracks(deepClone(state.tracks))
    timeline.setConfig(deepClone(state.config))
    timeline.setCurrentFrame(state.frame)
    timeline.setPreviewHeld(false)
    workspace.setAnimationEnabled(state.animationEnabled)
    workspace.setShowTimeline(state.showTimeline)
  }
  return () => {
    // Untracked: a load written from inside an effect, as the share link's
    // is, would otherwise subscribe that effect to the timeline, and the next
    // change to the tracks, the settings or the frame would run it again.
    let otherSide = untrack(capture)
    // The Recents entry the first Undo gave the flame it brought back, used
    // again by every later Undo of this step. Safe: an edit after the Undo,
    // to the flame or the timeline, leaves no Redo of the load, and so does
    // another load; so only the flame and timeline this Undo brings back
    // are ever written there, with whatever wiring is on screen, which no
    // Undo touches. An entry deleted in Recents meanwhile is written anew.
    let session: ReturnType<LoadUndoSessions['startUnsaved']> | undefined
    const swap = () => {
      const here = capture()
      restore(otherSide)
      otherSide = here
    }
    return {
      undoEffect: () => {
        swap()
        session = workspace.sessions.startUnsaved(session?.entry)
      },
      redoEffect: () => {
        swap()
        // A Redo of the load comes after its Undo, which set this.
        if (session) workspace.sessions.startLoaded(session.left)
      },
    }
  }
}
