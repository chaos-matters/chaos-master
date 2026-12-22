// A finger that lands on a slider sets nothing until it is clear what it is
// doing: a lift applies the landing, a second move applies the drag from
// there, and a cancel (the browser took a scroll) drops it unheard.
import { describe, expect, it } from 'vitest'
import { createRangeTouchHold } from './rangeTouchHold'

function slider(value: string) {
  const input = document.createElement('input')
  input.type = 'range'
  input.min = '0'
  input.max = '1'
  input.step = '0.01'
  input.value = value
  document.body.append(input)
  const applied: number[] = []
  const hold = createRangeTouchHold((v) => applied.push(v))
  input.addEventListener('pointerdown', hold.onPointerDown)
  input.addEventListener('input', hold.onInput)
  input.addEventListener('pointerup', hold.onPointerUp)
  input.addEventListener('change', hold.onChange)
  input.addEventListener('pointercancel', hold.onPointerCancel)
  return { input, applied }
}

const pointer = (input: HTMLInputElement, type: string, pointerType: string) =>
  input.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: true }))

// What the browser does as a finger lands or moves: the thumb follows it.
const move = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('a finger on a slider', () => {
  it('reaches the owner with nothing when it lands and scrolls away', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'touch')
    move(input, '0.8')
    pointer(input, 'pointercancel', 'touch')
    expect(applied).toEqual([])
    // The thumb goes back to where it was.
    expect(input.value).toBe('0.2')
  })

  it('applies a tap once, when the finger lifts', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'touch')
    move(input, '0.8')
    expect(applied).toEqual([])
    pointer(input, 'pointerup', 'touch')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(applied).toEqual([0.8])
  })

  it('applies a tap on change when no lift arrives', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'pen')
    move(input, '0.8')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    pointer(input, 'pointerup', 'pen')
    expect(applied).toEqual([0.8])
  })

  it('applies a drag from its second event on', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'touch')
    move(input, '0.6')
    move(input, '0.65')
    move(input, '0.7')
    pointer(input, 'pointerup', 'touch')
    expect(applied).toEqual([0.65, 0.7])
  })

  it('keeps what a released drag set when the pointer is cancelled later', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'touch')
    move(input, '0.6')
    move(input, '0.7')
    pointer(input, 'pointerup', 'touch')
    pointer(input, 'pointercancel', 'touch')
    expect(applied).toEqual([0.7])
    expect(input.value).toBe('0.7')
  })

  it('applies a mouse at once', () => {
    const { input, applied } = slider('0.2')
    pointer(input, 'pointerdown', 'mouse')
    move(input, '0.8')
    expect(applied).toEqual([0.8])
    pointer(input, 'pointerup', 'mouse')
    expect(applied).toEqual([0.8])
  })

  it('applies the keyboard without a pointer', () => {
    const { input, applied } = slider('0.2')
    move(input, '0.21')
    move(input, '0.22')
    expect(applied).toEqual([0.21, 0.22])
  })
})
