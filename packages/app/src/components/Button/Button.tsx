import { splitProps } from 'solid-js'
import ui from './Button.module.css'
import type { JSX } from 'solid-js'

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean
  /** The one button of a row that does what the dialog is for. */
  primary?: boolean
}

export function Button(props: ButtonProps) {
  const [c, attrs] = splitProps(props, [
    'children',
    'class',
    'active',
    'primary',
  ])
  return (
    <button
      class={`${c.class ?? ''} ${ui.button} ${c.active === true ? ui.active : ''} ${c.primary === true ? ui.primary : ''}`}
      {...attrs}
    >
      {c.children}
    </button>
  )
}
