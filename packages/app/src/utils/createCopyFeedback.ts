// What every copy button repeats: copy, say "copied" for a moment, and only
// after the copy worked. A refused copy says nothing and hands the text over
// instead: selected where it is on screen, or else in a dialog that holds it.
// The timer is cleared with its owner, and a second copy restarts the moment
// rather than cutting it short.
import { createSignal, onCleanup } from 'solid-js'
import { useTextToCopy } from '@/components/Modal/useTextToCopy'
import { copyText, selectText } from './clipboard'

/** Text to copy, or a write of another kind that answers whether it worked. */
export type CopySource = string | (() => Promise<boolean>)

/** What a refused copy does with the text, so it is never lost. */
export type HandOver = {
  /** The element that shows the text: selected so it can be copied by hand. */
  select?: Element | null
  /** A copy nobody tapped for (one a dialog makes as it opens): no dialog. */
  auto?: boolean
  /** Names the dialog that holds a text no element shows. */
  title?: string
}

export function createCopyFeedback(ms = 2000) {
  const showTextToCopy = useTextToCopy()
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    clearTimeout(timer)
  })

  function handOver(text: string, how: HandOver) {
    if (how.select) selectText(how.select)
    else if (!how.auto) showTextToCopy(how.title ?? 'Copy this text', text)
  }

  /**
   * Copies `what` and resolves whether it worked. A refused text is handed
   * over as `how` says; a custom write hands over its own.
   */
  async function copy(what: CopySource, how: HandOver = {}): Promise<boolean> {
    if (what === '') return false
    let ok = false
    try {
      ok = typeof what === 'string' ? await copyText(what) : await what()
    } catch {
      // A write of another kind that threw: refused, the same as `false`.
    }
    clearTimeout(timer)
    setCopied(ok)
    if (ok) timer = setTimeout(() => setCopied(false), ms)
    else if (typeof what === 'string') handOver(what, how)
    return ok
  }

  return { copied, copy }
}
