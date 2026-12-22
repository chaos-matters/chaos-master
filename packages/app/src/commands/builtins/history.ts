import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { tryValidateTimelineSnapshot } from '@/flame/schema/timeline'
import { isUndoTargetWithinRecording, replaceCurrentRecordedAction, reportUnreplayable, } from '@/recorder/recorder'
import { tryValidateTransformColorSnapshot } from '@/recorder/schema'
import { deepClone } from '@/utils/clone'
import { registerCommand } from '../registry'
import type { CommandContext } from '../types'
import type { UndoTarget } from '@/utils/undoRouting'

/** Internal, data-only command used for timeline undo/redo in a recording. */
registerCommand({
  id: 'recorder.restoreWorkspaceSnapshot',
  label: 'Restore Recorded Workspace State',
  description: 'Restore the flame and timeline captured after undo or redo',
  validateReplayArgs(args) {
    if (args.length < 2 || args.length > 3) {
      return 'workspace restore expects flame, timeline, and optional palette snapshots'
    }
    if (!tryValidateFlame(deepClone(args[0]))) {
      return 'workspace restore flame is invalid'
    }
    if (!tryValidateTimelineSnapshot(args[1])) {
      return 'workspace restore timeline is invalid'
    }
    if (args.length === 3 && !tryValidateTransformColorSnapshot(args[2])) {
      return 'workspace restore palette provenance is invalid'
    }
    return undefined
  },
  rejectArgs: (_ctx, [flameData, timelineData]) => {
    if (!tryValidateFlame(deepClone(flameData))) return 'not a valid flame'
    return tryValidateTimelineSnapshot(timelineData)
      ? undefined
      : 'not a valid timeline'
  },
  execute(ctx, flameData?: unknown, timelineData?: unknown) {
    const flame = tryValidateFlame(deepClone(flameData))
    const timeline = tryValidateTimelineSnapshot(timelineData)
    if (!flame || !timeline) return
    ctx.setFlameDescriptor(() => flame, 'Restore Recorded Workspace State')
    ctx.timeline.edit?.load(timeline)
  },
})

function replaceRecordedHistoryAction(
  ctx: CommandContext,
  system: 'flame' | 'timeline',
  label: 'Undo' | 'Redo',
) {
  const paletteRestoreColors = ctx.paletteRestoreColors?.()
  if (system === 'timeline') {
    const timeline = ctx.timeline.edit?.snapshot()
    if (timeline) {
      const args: unknown[] = [deepClone(ctx.flameDescriptor()), timeline]
      if (paletteRestoreColors !== undefined) {
        args.push(deepClone(paletteRestoreColors))
      }
      replaceCurrentRecordedAction(
        'recorder.restoreWorkspaceSnapshot',
        args,
        label,
      )
      return
    }
  }
  const args: unknown[] = [deepClone(ctx.flameDescriptor()), label]
  if (paletteRestoreColors !== undefined) {
    args.push(deepClone(paletteRestoreColors))
  }
  replaceCurrentRecordedAction('flame.load', args, label)
}

/**
 * Why an undo or redo cannot be replayed from the take, in the words the
 * recorder panels show. The target says which case it is: nothing to act on
 * (on replay that would revert the replayer's own load of the initial flame),
 * a history with no journal stamps to place the entry by (a seat's), or a
 * timeline entry older than the recording whose result the workspace cannot
 * snapshot.
 */
function unreplayableHistoryReason(
  kind: 'Undo' | 'Redo',
  target: UndoTarget | undefined,
): string {
  if (target === undefined) {
    return `${kind} with nothing left to ${kind.toLowerCase()}`
  }
  if (target.seq === null) {
    return `${kind} in a history the recording does not follow`
  }
  return `${kind} of a change made before recording started`
}

/**
 * Whether the take can record this undo or redo. One inside the take always
 * can. One that reaches back before the take can too, because what lands in
 * the log is the resulting document, not the move on the stacks: the flame
 * after it, and for a timeline entry the timeline as well, which needs the
 * workspace's timeline snapshot. A target with no journal stamp, or nothing
 * to act on, cannot.
 */
function recordableHistoryTarget(
  ctx: CommandContext,
  target: UndoTarget | undefined,
): target is UndoTarget {
  if (target === undefined || target.seq === null) return false
  if (isUndoTargetWithinRecording(target)) return true
  return target.system === 'flame' || ctx.timeline.edit !== undefined
}

// Undo/redo move the history stacks without pushing new entries, so they are
// invisible to the session recorder's unnamed-write detector — routing them
// through the registry is the only way a recording captures them, and a log
// that misses an undo replays into the wrong flame. Call sites guard with
// canUndo/canRedo so a recording never logs a no-op.
//
// The log never holds the undo itself: on replay that would act on the
// replayer's own history, and revert its load of the initial flame. It holds
// what the undo left: the whole flame as a `flame.load`, and for a timeline
// entry the flame and the timeline as `recorder.restoreWorkspaceSnapshot`. That
// is as exact for an edit made before recording started as for one inside the
// take, so both are recorded. What cannot be recorded is reported as
// unreplayable instead, which keeps the session's honesty marker truthful
// rather than silently diverging: an undo with nothing to act on, one in a
// history with no journal stamps (a seat's), and a timeline undo older than
// the take where the workspace offers no timeline snapshot.

registerCommand({
  id: 'history.undo',
  label: 'Undo',
  description:
    'Undo the most recent edit (flame or timeline, whichever is newer)',
  // Live undo is recorded as the resulting data snapshot. An imported
  // history command must never operate on the viewer's private stacks.
  replayable: false,
  execute(ctx) {
    const target = ctx.history?.peekUndoTarget?.()
    const replayable = recordableHistoryTarget(ctx, target)
    if (!replayable)
      reportUnreplayable(unreplayableHistoryReason('Undo', target))
    ctx.history?.undo()
    if (replayable) replaceRecordedHistoryAction(ctx, target.system, 'Undo')
  },
})

registerCommand({
  id: 'history.redo',
  label: 'Redo',
  description: 'Redo the most recently undone edit',
  replayable: false,
  execute(ctx) {
    const target = ctx.history?.peekRedoTarget?.()
    const replayable = recordableHistoryTarget(ctx, target)
    if (!replayable)
      reportUnreplayable(unreplayableHistoryReason('Redo', target))
    ctx.history?.redo()
    if (replayable) replaceRecordedHistoryAction(ctx, target.system, 'Redo')
  },
})
