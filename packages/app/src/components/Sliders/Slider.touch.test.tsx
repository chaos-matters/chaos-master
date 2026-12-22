// The shared slider under a finger: a landing the browser then takes as a
// scroll leaves the flame and the undo history as they were, and a tap sets
// the value as one undo step.
import { cleanup, render } from '@solidjs/testing-library'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it } from 'vitest'
import { ChangeHistoryContextProvider } from '@/contexts/ChangeHistoryContext'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { Slider } from './Slider'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

afterEach(cleanup)

function mount() {
  const [store, set, history] = createStoreHistory(
    createStore({ weight: 0.533 }),
  )
  const owner: number[] = []
  const { container } = render(() => (
    <ChangeHistoryContextProvider
      value={
        history as unknown as ReturnType<
          typeof createStoreHistory<FlameDescriptor>
        >[2]
      }
    >
      <Slider
        label="Weight"
        value={store.weight}
        min={0}
        max={1}
        step={0.02}
        onInput={(v) => {
          owner.push(v)
          set((draft) => {
            draft.weight = v
          })
        }}
      />
    </ChangeHistoryContextProvider>
  ))
  const input = container.querySelector('input[type="range"]')!
  return { store, history, owner, input: input as HTMLInputElement }
}

const pointer = (input: HTMLInputElement, type: string) =>
  input.dispatchEvent(
    new PointerEvent(type, { pointerType: 'touch', bubbles: true }),
  )
const land = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the shared slider under a finger', () => {
  it('leaves the flame and the undo history alone after a cancelled landing', () => {
    const { store, history, owner, input } = mount()
    pointer(input, 'pointerdown')
    land(input, '0.8')
    pointer(input, 'pointercancel')
    expect(owner).toEqual([])
    expect(store.weight).toBe(0.533)
    expect(history.hasUndo()).toBe(false)
  })

  it('sets the value of a tap as one undo step', () => {
    const { store, history, owner, input } = mount()
    pointer(input, 'pointerdown')
    land(input, '0.8')
    pointer(input, 'pointerup')
    expect(owner).toEqual([0.8])
    expect(store.weight).toBe(0.8)
    expect(history.hasUndo()).toBe(true)
    history.undo()
    expect(store.weight).toBe(0.533)
  })
})
