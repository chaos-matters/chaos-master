/**
 * A range input under a finger: a vertical swipe that starts on it scrolls
 * what holds it and sets nothing.
 *
 * The browser moves the thumb to where a finger lands, before it knows
 * whether the finger means to tap, to drag or to scroll, and sends one input
 * event for it. With `touch-action: pan-y` a vertical swipe goes on to
 * scroll the page or panel. So on a touch or a pen that first input event is
 * held from the owner until the finger says what it is doing:
 *
 * - a second input event: it drags. That value applies, and every one after.
 * - pointerup, or change if no lift arrives: it tapped. The held value
 *   applies, once.
 * - pointercancel: the browser took a scroll. The held value is dropped and
 *   the thumb goes back to where it was; the owner hears nothing, so the
 *   flame does not render, a running take records no step and no keyframe
 *   is written. Putting a value back would not do: the input rounds it to
 *   its step, and a flame's weight of 0.533 would come back as 0.54.
 *
 * A mouse and the keyboard apply at once. A cancel after a drag was released
 * keeps what the drag set.
 *
 * `apply` is what the owner does with a value; wire the returned handlers to
 * the input's events. A slider that commits an undo preview on pointerup
 * calls `onPointerUp` first, so a tap lands inside the preview.
 */
export function createRangeTouchHold(apply: (value: number) => void): {
  onPointerDown: (event: PointerEvent) => void
  onInput: (event: Event) => void
  onPointerUp: (event: PointerEvent) => void
  onChange: (event: Event) => void
  onPointerCancel: (event: PointerEvent) => void
} {
  // idle: nothing held, every input applies (a mouse, the keyboard, a lift).
  // waiting: a finger is down and has not moved the thumb yet.
  // landed: the thumb jumped to the finger; that value is held.
  // dragging: a second input came; values apply as they come.
  let phase: 'idle' | 'waiting' | 'landed' | 'dragging' = 'idle'
  let start = ''
  let held = 0
  const valueOf = (event: Event) =>
    (event.target as HTMLInputElement).valueAsNumber
  const release = () => {
    if (phase === 'landed') apply(held)
    phase = 'idle'
  }
  return {
    onPointerDown(event) {
      if (event.pointerType === 'mouse') {
        phase = 'idle'
        return
      }
      start = (event.target as HTMLInputElement).value
      phase = 'waiting'
    },
    onInput(event) {
      if (phase === 'waiting') {
        held = valueOf(event)
        phase = 'landed'
        return
      }
      if (phase === 'landed') phase = 'dragging'
      apply(valueOf(event))
    },
    onPointerUp: release,
    onChange: release,
    onPointerCancel(event) {
      if (phase === 'landed' || phase === 'waiting') {
        ;(event.target as HTMLInputElement).value = start
      }
      phase = 'idle'
    },
  }
}
