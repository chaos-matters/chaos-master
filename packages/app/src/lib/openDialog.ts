/**
 * Whether a native dialog is open. It is the nearer layer, so Escape is its
 * own: a layer that closes on Escape leaves the key alone meanwhile, and does
 * not prevent it either, since the browser is what cancels the dialog.
 */
export function dialogIsOpen(root: ParentNode = document): boolean {
  return root.querySelector('dialog[open]') !== null
}
