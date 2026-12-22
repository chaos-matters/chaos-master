import { Show } from 'solid-js'
import { Check, Copy } from '@/icons'
import { createCopyFeedback } from '@/utils/createCopyFeedback'
import ui from './DocumentationModal.module.css'

/** Read-only, scrollable code display for the doc modal with language badge & copy button. */
export function CodeBlock(props: { code: string; language?: string }) {
  const { copied, copy } = createCopyFeedback()
  let codeEl: HTMLElement | undefined

  const handleCopy = () => {
    void copy(props.code, { select: codeEl })
  }

  return (
    <div class={ui.codeContainer}>
      <div class={ui.codeHeader}>
        <span class={ui.codeLanguageBadge}>{props.language ?? 'code'}</span>
        <div class={ui.codeActions}>
          <button
            type="button"
            class={ui.copyButton}
            onClick={handleCopy}
            title="Copy code to clipboard"
          >
            <Show
              when={copied()}
              fallback={
                <>
                  <Copy width="13" height="13" class={ui.copyIcon} />
                  <span>Copy</span>
                </>
              }
            >
              <Check width="13" height="13" class={ui.checkIcon} />
              <span>Copied</span>
            </Show>
          </button>
        </div>
      </div>
      <pre class={ui.codeBlock}>
        <code ref={codeEl}>{props.code}</code>
      </pre>
    </div>
  )
}
