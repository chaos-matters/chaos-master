// One fact in the audio panel's status bar: a dim label saying what it is
// (Flame, Track), then its value, cut short with an ellipsis when long.
import ui from './AudioReactivePanel.module.css'
import type { JSXElement } from 'solid-js'

export function StatusFact(props: {
  label: string
  title: string
  children: JSXElement
}) {
  return (
    <span class={ui.statusFact} title={props.title}>
      <span class={ui.statusDim}>{props.label}</span>
      <span class={ui.statusItem}>{props.children}</span>
    </span>
  )
}
