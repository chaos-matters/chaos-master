// What the replay player notes about the steps it ran, apart from where it
// is: the steps their command refused (skipped, with the reason) and the
// first wiring that wanted an audio file the viewer has not loaded. Kept out
// of player.ts, which is the transport; the panel reads both through the
// player.
import { createSignal } from 'solid-js'
import { AudioWiringSnapshot } from '@/flame/schema/audioWiring'
import * as v from '@/valibot'
import type { ReplayTarget } from './replay'
import type { RecordedAction } from './schema'

export function createPlayerStepNotes(target: ReplayTarget) {
  const [skipped, setSkipped] = createSignal<ReadonlyMap<number, string>>(
    new Map(),
  )
  const [audioNeeded, setAudioNeeded] = createSignal<{
    index: number
    name: string
  }>()

  /** Note the first wiring that wants an audio file the viewer lacks. Once
   *  a take: a seek that runs the step again says nothing new. */
  function noteAudio(index: number, audio: unknown): void {
    if (audioNeeded() !== undefined || target.missingAudio === undefined) return
    const parsed = v.safeParse(AudioWiringSnapshot, audio)
    const name = parsed.success ? target.missingAudio(parsed.output) : undefined
    if (name !== undefined) setAudioNeeded({ index, name })
  }

  return {
    skipped,
    audioNeeded,
    /** Step `index` ran (`reason` undefined) or was skipped, and why. */
    stepRan(index: number, action: RecordedAction, reason?: string): void {
      const current = skipped()
      if (current.get(index) !== reason) {
        const next = new Map(current)
        if (reason === undefined) next.delete(index)
        else next.set(index, reason)
        setSkipped(next)
      }
      if (reason === undefined && action.id.startsWith('audio.')) {
        noteAudio(index, action.args[0])
      }
    },
    /** The take is rebuilt from its start: what it started with. */
    rebuilt(initialAudio: unknown): void {
      setSkipped(new Map())
      noteAudio(-1, initialAudio)
    },
  }
}
