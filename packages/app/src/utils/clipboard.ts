// Copying text to the clipboard, for every copy button in the app.
//
// `copyText` answers whether the text reached the clipboard and never throws:
// a browser refuses a write it does not consider asked for (Safari once a tap
// has waited on the network, any tab without focus), and some have no
// clipboard at all. `handOverText` is what a refused copy does instead, so the
// text is never lost: it selects the text where it is on screen, or else
// opens a prompt that holds it. Buttons use both through `createCopyFeedback`.
// No Solid and no editor code here: the explorer page imports it too.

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

export type HandOver = {
  /** The element that shows the text: selected so it can be copied by hand. */
  select?: Element | null
  /** A copy nobody tapped for (one a dialog makes as it opens): no prompt. */
  auto?: boolean
  /** The prompt's message when the text is not on screen. */
  prompt?: string
}

/** Puts `text` where it can be copied by hand after a refused copy. */
export function handOverText(text: string, how: HandOver = {}): void {
  const target = how.select
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement
  ) {
    target.select()
    return
  }
  if (target) {
    globalThis.getSelection()?.selectAllChildren(target)
    return
  }
  if (how.auto) return
  globalThis.prompt(how.prompt ?? 'Copy this text', text)
}
