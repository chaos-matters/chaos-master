// Mounts the analytics question (AnalyticsBar.tsx) in a root of its own, so
// every page index.tsx starts has it without threading it through its tree.
// The host goes first in <body>: the question is first in the tab order and
// inside the box the page's fixed layers share (styles/index.css), and it
// takes the theme from <body> like the rest. lib/telemetry.ts loads this
// chunk only for a visitor who is asked.
import { render } from 'solid-js/web'
import { AnalyticsBar } from './AnalyticsBar'
import type { Accessor } from 'solid-js'
import type { AnalyticsQuestionProps } from './AnalyticsBar'
import type { AnalyticsStatus } from '@/lib/analytics/analytics'

const HOST_ID = 'analytics-bar-root'

export function mountAnalyticsBar(
  status: Accessor<AnalyticsStatus>,
  onAnswer: AnalyticsQuestionProps['onAnswer'],
): void {
  if (document.getElementById(HOST_ID) !== null) return
  const host = document.createElement('div')
  host.id = HOST_ID
  document.body.prepend(host)
  render(() => <AnalyticsBar status={status()} onAnswer={onAnswer} />, host)
}
