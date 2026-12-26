/**
 * The Google Analytics row in Settings: the visitor's answer to the
 * analytics question, shown and changed in one box, on every layout
 * (Settings opens from More and the tablet's rail on touch, and from the
 * version menu on the desktop). Ticked while visits are counted; offered to
 * everybody on a build with analytics, also to a visitor who was never
 * asked, for whom an untick is a no like any other (lib/telemetry.ts). A
 * build without analytics, such as the phone apps, has no row.
 *
 * The row is the box's label, as the Glass panels row's is; the link under
 * it opens the notice and leaves the box alone.
 */
import { Show } from 'solid-js'
import { PRIVACY_NOTICE_URL } from '@/lib/analytics/analytics'
import { analyticsStatus, answerAnalytics } from '@/lib/telemetry'
import { Checkbox } from '../Checkbox/Checkbox'
import mine from './AnalyticsSetting.module.css'
import own from './GlassPanelsSetting.module.css'
import ui from './HelpModal.module.css'

const LABEL = 'Google Analytics'

export function AnalyticsSetting() {
  return (
    <Show when={analyticsStatus() !== 'off'}>
      <label class={`${ui.pickerModeRow} ${own.row}`}>
        <span class={own.text}>
          <span class={ui.pickerModeLabel}>{LABEL}</span>
          <span class={own.hint}>
            <a
              class={mine.link}
              href={PRIVACY_NOTICE_URL}
              target="_blank"
              rel="noopener"
            >
              Privacy notice
            </a>
          </span>
        </span>
        <Checkbox
          aria-label={LABEL}
          checked={analyticsStatus() === 'counting'}
          onChange={(checked) => {
            answerAnalytics(checked ? 'yes' : 'no')
          }}
        />
      </label>
    </Show>
  )
}
