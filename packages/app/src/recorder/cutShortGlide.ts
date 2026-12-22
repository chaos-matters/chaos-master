/**
 * A glide a person's edit cut short: the undo entry and the take's step both
 * end where the document stopped.
 *
 * The edit stops the glide on the frame on screen (`noteForeignWrite`,
 * flame/glide/runtime.ts). The newest undo entry, the one the glide was
 * presenting, is amended to end there (`amendNewestEntry`,
 * utils/createStoreHistory.ts), and only when that amendment is made, the step
 * of the running take whose command made that entry is rewritten to the same
 * flame (`amendStepForEntry`, recorder/recorder.ts). One place does both, so
 * undo and replay cannot disagree about where the glide stopped.
 */

import { deepClone } from '@/utils/clone'
import { amendStepForEntry } from './recorder'
import type { TransformColorSnapshot } from './schema'
import type { GlideRuntimeDeps } from '@/flame/glide/runtime'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { ChangeHistory } from '@/utils/createStoreHistory'

/**
 * The glide runtime's two document hooks for the workspace's flame: which
 * entry a starting glide presents, and how that entry and its step end when
 * the glide is cut short. `kept` is the live document, read at that moment.
 */
export function glideEntryHooks(
  history: Pick<
    ChangeHistory<FlameDescriptor>,
    'peekUndoSeq' | 'amendNewestEntry'
  >,
  kept: FlameDescriptor,
  paletteRestoreColors: () => TransformColorSnapshot,
): Pick<GlideRuntimeDeps, 'markDocumentEntry' | 'amendDocumentEntry'> {
  return {
    markDocumentEntry: () => history.peekUndoSeq(),
    amendDocumentEntry: (mark, recordedEnd) => {
      if (!history.amendNewestEntry(mark, recordedEnd)) return
      amendStepForEntry(
        mark,
        deepClone(kept),
        deepClone(paletteRestoreColors()),
      )
    },
  }
}
