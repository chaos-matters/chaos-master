/**
 * A handler for a mouse alone, as `onPointerEnter={byMouse(play)}`.
 *
 * A finger "enters" what it taps. Safari holds back the click of a tap whose
 * enter changes the page, so a hover effect that starts under the finger takes
 * the first tap for itself. `mouseenter` can't tell: a tap sends it too.
 */
export function byMouse(handle: () => void): (event: PointerEvent) => void {
  return (event) => {
    if (event.pointerType === 'mouse') handle()
  }
}
