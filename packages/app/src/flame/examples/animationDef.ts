// What a built-in animation is: an example flame, the keyframe tracks that
// move it and, where it was authored at one, its own timeline.
import type { examples } from './index'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

export interface AnimationDef {
  id: string
  name: string
  description: string
  exampleId: keyof typeof examples
  tracks: TimelineTrack[]
  /** The timeline it plays on. Without one it plays 90 frames at 30fps. */
  config?: TimelineConfig
}
