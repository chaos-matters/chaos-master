// How strongly a blend is mixed in: the weight keyframed at the playhead,
// or the one the blend was given.
import { createMemo } from 'solid-js'
import type { TimelineState } from './timeline'

/** `true` stands for "there is a partner", whichever flame it is. */
type BlendWeightSources = {
  /** The document's own partner, and its stored weight. */
  picked: () => boolean
  stored: () => number
  /** A partner the canvas shows for a hover, and the weight it is shown at. */
  hovered: () => boolean
  preview: number
}

/** `document` is what an export or a take gets, `canvas` what is drawn. */
export function createBlendWeights(
  timeline: Pick<
    TimelineState,
    'animationEnabled' | 'tracks' | 'resolveValueAtPath' | 'currentFrame'
  >,
  sources: BlendWeightSources,
) {
  const keyed = createMemo(() => {
    if (!sources.picked() && !sources.hovered()) return undefined
    if (!timeline.animationEnabled() || timeline.tracks().length === 0) {
      return undefined
    }
    const value = timeline.resolveValueAtPath(
      'blendWeight',
      timeline.currentFrame(),
    )
    return typeof value === 'number' ? value : undefined
  })
  const document = () =>
    (sources.picked() ? keyed() : undefined) ?? sources.stored()
  const canvas = () =>
    sources.hovered() ? (keyed() ?? sources.preview) : document()
  return { document, canvas }
}
