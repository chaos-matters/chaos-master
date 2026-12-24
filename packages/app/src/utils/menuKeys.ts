// The keys of a role="menu" list: Up, Down, Home and End move the focus between its items, Space chooses one.

/** The items a key can reach, in the order they are listed. */
function menuItems(menu: HTMLElement): HTMLElement[] {
  return [
    ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'),
  ]
}

/** Puts the focus on the first item, for a menu that just opened. */
export function focusFirstMenuItem(menu: HTMLElement): void {
  menuItems(menu)[0]?.focus()
}

/**
 * What a key pressed in the menu does. Down after the last item comes back to
 * the first, and Up before the first goes to the last. Space chooses the item
 * in focus, a link as well as a button; Enter does so on its own. Held down,
 * neither chooses again: the Enter that opened the menu would take its first
 * item.
 *
 * @returns whether the key was one of the menu's
 */
export function handleMenuKey(menu: HTMLElement, ev: KeyboardEvent): boolean {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return false
  if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ')) return true
  const items = menuItems(menu)
  const at = items.findIndex((item) => item === document.activeElement)
  if (ev.key === ' ' && at >= 0) {
    items[at]!.click()
    return true
  }
  const moves: Partial<Record<string, number>> = {
    ArrowDown: at + 1,
    ArrowUp: at < 0 ? -1 : at - 1,
    Home: 0,
    End: -1,
  }
  const to = moves[ev.key]
  if (to === undefined || items.length === 0) return false
  items[(to + items.length) % items.length]!.focus()
  return true
}
