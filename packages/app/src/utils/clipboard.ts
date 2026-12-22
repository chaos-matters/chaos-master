// Copying text to the clipboard, for every copy button in the app.
//
// `copyText` answers whether the text reached the clipboard and never throws:
// a browser refuses a write it does not consider asked for (Safari once a tap
// has waited on the network, any tab without focus), and some have no
// clipboard at all. Buttons use it through `createCopyFeedback`, which also
// hands a refused text over. No Solid and no editor code here: the explorer
// page imports it too.

/**
 * Writes `text` to the clipboard. Resolves `true` once the browser took it,
 * `false` when it refused or has no clipboard. `writeText` is reached before
 * the first await, so a copy started by a tap stays inside that tap.
 */
export async function copyText(text: string): Promise<boolean> {
  const clipboard = globalThis.navigator?.clipboard as Clipboard | undefined
  if (typeof clipboard?.writeText !== 'function') return false
  try {
    await clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Selects the text an element shows, so it can be copied by hand. */
export function selectText(target: Element): void {
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement
  ) {
    target.select()
    return
  }
  globalThis.getSelection()?.selectAllChildren(target)
}
