import { createMemo, onCleanup, Show } from 'solid-js'
import { useTimeline } from '@/contexts/TimelineContext'
import { startPointerGesture } from './hooks/pointerGesture'
import ui from './TimelineSection.module.css'
import type { LoopMode } from '@/utils/timeline'

function createSettingScrubber(
  getValue: () => number,
  setValue: (v: number) => void,
  step: number,
  min: number,
  max: number,
  onGestureEnd?: () => void,
) {
  let finishActive: (() => void) | undefined

  onCleanup(() => {
    finishActive?.()
  })

  return function onPointerDown(e: PointerEvent) {
    const target = e.target as HTMLElement
    if (
      e.button !== 0 ||
      target.tagName === 'INPUT' ||
      target.tagName === 'BUTTON'
    )
      return

    finishActive?.()
    const startX = e.clientX
    const startValue = getValue()

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX
      const sensitivity = ev.shiftKey ? 0.1 : 1
      let newValue = startValue + dx * step * sensitivity
      newValue = Math.max(min, Math.min(max, Math.round(newValue)))
      setValue(newValue)
    }

    const stopGesture = startPointerGesture({
      pointerDownEvent: e,
      onMove,
      onEnd: () => {
        if (finishActive === stopGesture) finishActive = undefined
        onGestureEnd?.()
      },
    })
    finishActive = stopGesture
  }
}

/**
 * `onChange` for a number box. A cleared box keeps the value it had, where
 * `Number('')` would have sent 0; a number is rounded and held at the box's
 * `min`, so a Speed of 0.4 is 1 and not a playhead that never moves. The box
 * then shows what the timeline holds, also when that did not change.
 */
function numberBoxChange(
  min: number,
  current: () => number,
  set: (value: number) => void,
) {
  return (e: Event & { currentTarget: HTMLInputElement }) => {
    const text = e.currentTarget.value.trim()
    const value = Math.round(Number(text))
    if (text !== '' && Number.isFinite(value)) set(Math.max(min, value))
    e.currentTarget.value = String(current())
  }
}

export function TimelineSettings() {
  const timeline = useTimeline()!
  const config = createMemo(() => timeline.config())

  return (
    <div class={ui.settingsBar}>
      <label
        class={ui.settingItem}
        data-tour-target="timeline-fps"
        onPointerDown={createSettingScrubber(
          () => config().fps,
          (v) => {
            timeline.updateConfigUndoable({ fps: v }, 'fps')
          },
          0.2,
          1,
          60,
          () => {
            timeline.breakUndoCoalescing()
          },
        )}
      >
        <span class={ui.settingLabel}>FPS</span>
        <input
          type="number"
          class={ui.settingInput}
          value={config().fps}
          min={1}
          max={60}
          step={1}
          onChange={numberBoxChange(
            1,
            () => config().fps,
            (fps) => {
              timeline.updateConfigUndoable({ fps })
            },
          )}
        />
      </label>
      <label class={ui.settingItem} data-tour-target="timeline-auto-fps">
        <span class={ui.settingLabel}>Auto FPS</span>
        <input
          type="checkbox"
          class={ui.settingCheckbox}
          checked={config().autoFps ?? false}
          onChange={(e) => {
            timeline.updateConfigUndoable({
              autoFps: !(config().autoFps ?? false),
            })
            // Don't keep keyboard focus on the checkbox, otherwise the next
            // Space press toggles it again instead of starting playback.
            e.currentTarget.blur()
          }}
          title="Auto FPS: Wait for each frame to render to target quality before advancing"
        />
      </label>
      <Show
        when={
          (config().autoFps ?? false) &&
          timeline.isPlaying() &&
          timeline.measuredFps() !== undefined
        }
      >
        <span
          class={ui.measuredFps}
          title="Actual playback rate while waiting for each frame to reach the quality target"
        >
          <span class={ui.measuredFpsDot} />
          {timeline.measuredFps()!.toFixed(1)}
          <span class={ui.measuredFpsUnit}>fps</span>
        </span>
      </Show>
      <label
        class={ui.settingItem}
        data-tour-target="timeline-duration"
        onPointerDown={createSettingScrubber(
          () => config().endFrame,
          (v) => {
            timeline.updateConfigUndoable({ endFrame: v }, 'endFrame')
          },
          0.5,
          1,
          999,
          () => {
            timeline.breakUndoCoalescing()
          },
        )}
      >
        <span class={ui.settingLabel}>Frames</span>
        <input
          type="number"
          class={ui.settingInput}
          value={config().endFrame}
          min={1}
          step={1}
          onChange={numberBoxChange(
            1,
            () => config().endFrame,
            (endFrame) => {
              timeline.updateConfigUndoable({ endFrame })
            },
          )}
        />
      </label>
      <label
        class={ui.settingItem}
        data-tour-target="timeline-speed"
        onPointerDown={createSettingScrubber(
          () => config().timeScale,
          (v) => {
            timeline.updateConfigUndoable({ timeScale: v }, 'timeScale')
          },
          0.1,
          1,
          10,
          () => {
            timeline.breakUndoCoalescing()
          },
        )}
      >
        <span class={ui.settingLabel}>Speed</span>
        <input
          type="number"
          class={ui.settingInput}
          value={config().timeScale}
          min={1}
          max={10}
          step={1}
          onChange={numberBoxChange(
            1,
            () => config().timeScale,
            (timeScale) => {
              timeline.updateConfigUndoable({ timeScale })
            },
          )}
        />
      </label>
      <label class={ui.settingItem} data-tour-target="timeline-loop">
        <span class={ui.settingLabel}>Loop</span>
        <input
          type="checkbox"
          class={ui.settingCheckbox}
          checked={config().loop}
          onChange={(e) => {
            timeline.updateConfigUndoable({ loop: !config().loop })
            // Release focus so Space starts playback instead of re-toggling.
            e.currentTarget.blur()
          }}
          data-testid="loop-toggle"
        />
      </label>
      <Show when={timeline.tracks().length > 0}>
        <label
          class={ui.settingItem}
          data-tour-target="timeline-loop-mode"
          title={
            'Loop style (adds no keyframes):\n' +
            '• Seamless — there-and-back: play A→B then a synthesized B→A return.\n' +
            '• Cycle — per-property wrap over the timeline; each track flows from its last keyframe back to its first, respecting its own timing.'
          }
        >
          <span class={ui.settingLabel}>Loop Style</span>
          <select
            class={ui.settingSelect}
            value={config().loopMode ?? 'off'}
            onChange={(e) => {
              timeline.setLoopMode(e.currentTarget.value as LoopMode)
              // Release focus so Space starts playback instead of reopening.
              e.currentTarget.blur()
            }}
            data-testid="loop-mode"
          >
            <option value="off">None</option>
            <option value="seamless">Seamless</option>
            <option value="cycle">Cycle</option>
          </select>
        </label>
      </Show>
    </div>
  )
}
