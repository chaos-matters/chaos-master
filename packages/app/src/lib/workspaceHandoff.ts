import { batch, createEffect, createSignal, untrack } from 'solid-js'
import type { Accessor } from 'solid-js'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

/**
 * A flame on its way into the workspace, and everything that travels with
 * it.
 */
export interface WorkspaceSeed {
  readonly flame: FlameDescriptor
  readonly tracks?: TimelineTrack[]
  /** The timeline the flame's animation was authored at, if it has one. */
  readonly config?: TimelineConfig
  /** The audio wiring a kept flame was stored with, if it has any. */
  readonly audio?: AudioMapping
  /** A Home "Explore" card's curated capability. */
  readonly capability?: string
  /** Whether this also means "take me to the editor". */
  readonly enterWorkspace?: boolean
}

/**
 * The one-shot hand-off between whoever picked a flame and the workspace
 * that opens it: App.tsx owns one of these and MainWorkspace drains it.
 *
 * Every field is written on every seeding, including the ones the caller has
 * nothing to say about. A path that set only some of them left the rest
 * standing from whoever seeded last, and the welcome grid is live before the
 * workspace chunk has finished loading - so a starter flame tapped in that
 * window arrived carrying the timeline of the flame seeded before it. One
 * writer, every field, one batch.
 */
export function createWorkspaceHandoff(input: {
  /** Called inside the same batch when a seed asks for the editor. */
  enterWorkspace: () => void
}) {
  const [flame, setFlame] = createSignal<FlameDescriptor | undefined>()
  const [tracks, setTracks] = createSignal<TimelineTrack[] | undefined>()
  const [config, setConfig] = createSignal<TimelineConfig | undefined>()
  const [audio, setAudio] = createSignal<AudioMapping | undefined>()
  const [capability, setCapability] = createSignal<string | undefined>()

  /**
   * Hand a flame over. Called with nothing it clears the hand-off, which is
   * what MainWorkspace does once it has consumed one.
   */
  const seed = (next?: WorkspaceSeed): void => {
    batch(() => {
      setFlame(() => next?.flame)
      setTracks(() => next?.tracks)
      setConfig(() => next?.config)
      setAudio(() => next?.audio)
      setCapability(next?.capability)
      // Picking a flame means "take me to the editor". Forcing the tab keeps
      // a stray #home in the URL from leaving Home over the chosen flame.
      if (next?.enterWorkspace) input.enterWorkspace()
    })
  }

  return {
    flame,
    tracks,
    config,
    audio,
    capability,
    seed,
  }
}

/**
 * Call `open` once for each flame seeded into the hand-off.
 *
 * Only the seeded flame is tracked. `open` asks the Recents-cap question
 * before it replaces anything, and the synchronous part of that question
 * reads the open document's flame and tracks (`flushDirtyToRecents`). Read
 * inside the effect, those became its dependencies, so the replacement's own
 * writes re-ran it while the hand-off was still standing: each re-run queued
 * another replacement behind the await, and those ran after the first had
 * loaded the tracks and cleared the hand-off - resetting the timeline and
 * finding no tracks to put back. A Home card or a welcome-grid animation
 * opened with an empty timeline (0.9.13, from feccdfe9).
 */
export function onHandoffSeeded(
  flame: Accessor<FlameDescriptor | undefined>,
  open: (flame: FlameDescriptor) => void,
): void {
  createEffect(() => {
    const next = flame()
    if (next === undefined) return
    untrack(() => {
      open(next)
    })
  })
}
