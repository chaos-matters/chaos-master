import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { tryValidateTimelineSnapshot } from '@/flame/schema/timeline'
import { probeTimelinePlayback } from '@/recorder/documentWriteHook'
import { tryValidateTransformColorSnapshot } from '@/recorder/schema'
import { describeTimelinePlayback, TIMELINE_PLAYBACK_COMMAND_ID, } from '@/recorder/transportStep'
import { DEFAULT_SEAT } from '@/seats/seatId'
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

/** The workspace just before an undo or redo, for what it changed. */
function workspaceBefore(ctx: CommandContext) {
  return {
    timeline: ctx.timeline.edit?.snapshot(),
    shown: ctx.view?.showTimeline?.(),
    playback: probeTimelinePlayback(ctx.seatId ?? DEFAULT_SEAT),
  }
}

/** The Pause before the step, and the timeline shown or hidden after it. */
function recordLoadSides(
  ctx: CommandContext,
  before: ReturnType<typeof workspaceBefore>,
) {
  const { playback } = before
  if (playback && ctx.timeline.isPlaying?.() === false) {
    ctx.log?.recordBesideCurrentAction?.(
      'before',
      TIMELINE_PLAYBACK_COMMAND_ID,
      [false, playback.frame, playback.advanced],
      describeTimelinePlayback(false, playback.frame),
    )
  }
  const shown = ctx.view?.showTimeline?.()
  if (shown !== undefined && shown !== before.shown) {
    ctx.log?.recordBesideCurrentAction?.(
      'after',
      'view.setShowTimeline',
      [shown],
      shown ? 'Show timeline' : 'Hide timeline',
    )
  }
}

/**
 * A flame entry can move the timeline too, as the Undo of a load brings back
 * the animation the load left behind (lib/loadUndo.ts), and then the log
 * carries both. That step also stops playback and can show or hide the
 * timeline, which a replay reaches through steps of their own: the Pause
 * first, where the playback had got to, so a replay paces the playing window
 * up to it, and the timeline's visibility after.
 */
function replaceRecordedHistoryAction(
  ctx: CommandContext,
  system: 'flame' | 'timeline',
  label: 'Undo' | 'Redo',
  before: ReturnType<typeof workspaceBefore>,
) {
  const paletteRestoreColors = ctx.paletteRestoreColors?.()
  const timeline = ctx.timeline.edit?.snapshot()
  const timelineMoved =
    system === 'timeline' ||
    JSON.stringify(timeline) !== JSON.stringify(before.timeline)
  if (timeline && timelineMoved) {
    const args: unknown[] = [deepClone(ctx.flameDescriptor()), timeline]
    if (paletteRestoreColors !== undefined) {
      args.push(deepClone(paletteRestoreColors))
    }
    ctx.log?.replaceCurrentRecordedAction(
      'recorder.restoreWorkspaceSnapshot',
      args,
      label,
    )
    if (system === 'flame') recordLoadSides(ctx, before)
    return
  }
  const args: unknown[] = [deepClone(ctx.flameDescriptor()), label]
  if (paletteRestoreColors !== undefined) {
    args.push(deepClone(paletteRestoreColors))
  }
  ctx.log?.replaceCurrentRecordedAction('flame.load', args, label)
  // An Undo of a load that moved no track, setting or frame can still show
  // the timeline the load hid.
  if (system === 'flame') recordLoadSides(ctx, before)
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
  if (ctx.log?.isUndoTargetWithinRecording(target)) return true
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
// entry the flame and the timeline as `recorder.restoreWorkspaceSnapshot`. A
// flame entry that moved the timeline too, the undo of a load bringing back
// the animation it left behind (lib/loadUndo.ts), is recorded as the second
// kind, with the Pause it makes before it and the timeline it shows or hides
// after it as steps of their own. That is as exact for an edit made before recording started as for one inside the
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
      ctx.log?.reportUnreplayable(unreplayableHistoryReason('Undo', target))
    const before = workspaceBefore(ctx)
    ctx.history?.undo()
    if (replayable)
      replaceRecordedHistoryAction(ctx, target.system, 'Undo', before)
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
      ctx.log?.reportUnreplayable(unreplayableHistoryReason('Redo', target))
    const before = workspaceBefore(ctx)
    ctx.history?.redo()
    if (replayable)
      replaceRecordedHistoryAction(ctx, target.system, 'Redo', before)
  },
})
