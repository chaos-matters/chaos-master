// What the canvas draws: the flame the editing surfaces see, with this frame
// of audio modulation laid over it.
import { createMemo } from 'solid-js'
import { animationExportRunning } from '@/flame/renderStats'
import { applyAudioTargetValues } from './audioTargets'
import { deepClone } from './clone'
import type { Accessor } from 'solid-js'
import type { AudioTargetValue } from './audioMapping'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/**
 * Given only to the renderers, never to the editing surfaces, and that split
 * is the whole point. Modulation changes something 30 times a second; handing
 * that to the inspector would mean its memos re-run on every frame (they track
 * the effective flame as a whole, not the store paths they read) and its
 * sliders would show numbers that are not in the document — the same confusion
 * the document writes created, minus the data loss.
 *
 * `deepClone` reads the whole store, so an edit made while the music plays
 * re-runs this and the next frame is modulated from the edited flame. That
 * is the intent: edits during playback are ordinary edits, and the audio
 * goes on to drive the new flame.
 *
 * With nothing modulating this is `flame` itself — the store proxy, when
 * nothing is hovered either — so the renderer keeps its fine-grained tracking
 * and nobody pays for a clone. So it is while a main-canvas export runs: the
 * frames it writes carry the audio of their own time already.
 */
export function createRenderedFlame(
  flame: Accessor<FlameDescriptor>,
  modulation: Accessor<AudioTargetValue[] | undefined>,
): Accessor<FlameDescriptor> {
  return createMemo(() => {
    const base = flame()
    if (animationExportRunning()) return base
    const values = modulation()
    if (values === undefined || values.length === 0) return base
    try {
      const clone: FlameDescriptor = deepClone(base)
      applyAudioTargetValues(clone, values)
      return clone
    } catch {
      return base
    }
  })
}
