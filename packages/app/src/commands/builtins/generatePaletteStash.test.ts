/**
 * The palette stash after Randomize or Mutate.
 *
 * The editor keeps the colours each transform had before a palette was
 * applied, so removing the palette can give them back. Randomize and Mutate
 * from the desktop card start the new flame with an empty stash; removing
 * the palette then keeps the colours the flame shows. The phone rail, the
 * tablet deck and the agent tools run `flame.randomize` and `flame.mutate`
 * themselves, and must leave the stash the same way.
 */
import '@/commands/builtins'
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { examples } from '@/flame/examples'
import { useWorkspacePalette } from '@/hooks/useWorkspacePalette'
import { cancelSessionRecording, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { captureTransformColors } from '@/recorder/replayPaletteState'
import { createSeatCommandContext } from '@/seats/seat'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createTimelineState } from '@/utils/timeline'
import type { CommandContext } from '@/commands/types'

const palette = {
  id: 'test-palette',
  name: 'Test',
  entries: [
    { id: 'e0', position: 0, a: -0.5, b: 0.1 },
    { id: 'e1', position: 1, a: 0.2, b: 0.5 },
  ],
}

function withEditor(run: (editor: ReturnType<typeof makeEditor>) => void) {
  createRoot((dispose) => {
    run(makeEditor())
    dispose()
  })
}

/** The commands with the editor's palette stash beside them, and its Apply
 *  and Unselect as MainWorkspace runs them. */
function makeEditor() {
  const [flame, setFlame, history] = createStoreHistory(
    createStore(deepClone(examples.example1)),
    { journal: true },
  )
  const stash = useWorkspacePalette({ flameDescriptor: flame, history })
  const ctx: CommandContext = {
    ...createSeatCommandContext({
      flame: () => flame,
      setFlame,
      timeline: createTimelineState(),
      history,
    }),
    paletteRestoreColors: stash.prePaletteColors,
    withNewFlame: stash.withNewFlame,
  }
  const applyPalette = () => {
    const restore = flame.renderSettings.palette
      ? stash.prePaletteColors()
      : captureTransformColors(flame)
    stash.withPaletteRestoreTransition(restore, 'Apply Palette', () => {
      executeCommand('flame.applyPalette', ctx, palette)
    })
  }
  const removePalette = () => {
    const restore = stash.prePaletteColors()
    stash.withPaletteRestoreTransition({}, 'Remove Palette', () => {
      executeCommand('flame.removePalette', ctx, restore)
    })
  }
  return { flame, ctx, history, stash, applyPalette, removePalette }
}

describe('the palette stash after Randomize and Mutate', () => {
  afterEach(cancelSessionRecording)

  it('Mutate under a palette, then removing it, keeps the colours shown', () => {
    withEditor((editor) => {
      const natural = captureTransformColors(editor.flame)
      editor.applyPalette()
      expect(executeCommand('flame.mutate', editor.ctx, 7)).toBe(true)
      expect(editor.flame.renderSettings.palette?.id).toBe('test-palette')
      const shown = captureTransformColors(editor.flame)

      editor.removePalette()

      const after = captureTransformColors(editor.flame)
      const survivors = Object.keys(after).filter((tid) => tid in natural)
      expect(survivors.length).toBeGreaterThan(0)
      for (const tid of survivors) {
        expect({ tid, color: after[tid] }).toEqual({ tid, color: shown[tid] })
      }
    })
  })

  it.each([
    ['flame.randomize', 7],
    ['flame.mutate', 7],
  ] as const)(
    '%s empties the stash, and its undo brings it back',
    (id, seed) => {
      withEditor((editor) => {
        editor.applyPalette()
        const before = editor.stash.prePaletteColors()
        expect(Object.keys(before).length).toBeGreaterThan(0)

        expect(startSessionRecording(editor.flame)).toEqual({ ok: true })
        expect(executeCommand(id, editor.ctx, seed)).toBe(true)
        const session = stopSessionRecording()

        expect(editor.stash.prePaletteColors()).toEqual({})
        // The take's load carries the stash the run left.
        expect(session?.actions[0]?.id).toBe('flame.load')
        expect(session?.actions[0]?.args[2]).toEqual({})

        editor.history.undo()
        expect(editor.stash.prePaletteColors()).toEqual(before)
        editor.history.redo()
        expect(editor.stash.prePaletteColors()).toEqual({})
      })
    },
  )
})
