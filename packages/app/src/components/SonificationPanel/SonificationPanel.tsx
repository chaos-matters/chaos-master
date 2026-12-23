import { onCleanup } from 'solid-js'
import { Cross } from '@/icons'
import { dialogIsOpen } from '@/lib/openDialog'
import ui from './SonificationPanel.module.css'
import type { SonificationConfig, SonificationModel, } from '@/utils/sonification'

type SonificationPanelProps = {
  onClose: () => void
  enabled: () => boolean
  onEnabledChange: (enabled: boolean) => void
  config: () => SonificationConfig
  onConfigChange: (
    config: SonificationConfig,
    key: keyof SonificationConfig,
  ) => void
  /** Sonification sliders do not write flame history, so explicitly bracket
   *  their recorder coalescing window. */
  onConfigGestureBoundary?: () => void
  /**
   * Whether the sound should survive this panel being closed. Default OFF:
   * sonification generates continuously from the flame, so a panel you cannot
   * see keeps making noise with every edit.
   */
  keepPlayingWhenClosed: () => boolean
  onKeepPlayingChange: (keep: boolean) => void
}

const MODEL_LABELS: Record<SonificationModel, { label: string; desc: string }> =
  {
    orchestral: {
      label: 'Orchestral',
      desc: 'Transforms → notes',
    },
    ambient: {
      label: 'Ambient',
      desc: 'Complexity → drone',
    },
    percussive: {
      label: 'Percussive',
      desc: 'Transforms → drums',
    },
  }

const MODEL_INFO: Record<SonificationModel, string> = {
  orchestral:
    'Each visible transform becomes a voice playing notes in the selected scale. Transform colors map to pitch and stereo position, weights control velocity, and variation counts shape the waveform.',
  ambient:
    'A continuous harmonic drone built from the fractal structure. Transform complexity determines harmonic density, camera zoom drives filter cutoff, and the palette shapes the tonal character.',
  percussive:
    'Transforms fire as percussive events — kicks, snares, hi-hats, and toms. Weights determine trigger probability, colors pan the stereo field, and the fractal structure drives rhythmic patterns.',
}

const SCALE_LABELS: Record<string, string> = {
  pentatonicMajor: 'Major',
  pentatonicMinor: 'Minor',
  chromatic: 'Chromatic',
}

const MODELS: SonificationModel[] = ['orchestral', 'ambient', 'percussive']
const SCALES = ['pentatonicMajor', 'pentatonicMinor', 'chromatic']

export function SonificationPanel(props: SonificationPanelProps) {
  function handleKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !dialogIsOpen()) props.onClose()
  }

  window.addEventListener('keydown', handleKey)
  onCleanup(() => {
    window.removeEventListener('keydown', handleKey)
  })

  function updateConfig<Key extends keyof SonificationConfig>(
    key: Key,
    value: SonificationConfig[Key],
  ) {
    props.onConfigChange({ ...props.config(), [key]: value }, key)
  }

  const continuousGestureHandlers = {
    onPointerDown: () => props.onConfigGestureBoundary?.(),
    onPointerUp: () => props.onConfigGestureBoundary?.(),
    onPointerCancel: () => props.onConfigGestureBoundary?.(),
    onKeyDown: (event: KeyboardEvent) => {
      if (!event.repeat) props.onConfigGestureBoundary?.()
    },
    onKeyUp: () => props.onConfigGestureBoundary?.(),
    onChange: () => props.onConfigGestureBoundary?.(),
    onBlur: () => props.onConfigGestureBoundary?.(),
  }

  return (
    <div class={ui.container} data-tour-target="sonification-panel">
      <div class={ui.header}>
        <span class={ui.title}>Sonification</span>
        <button class={ui.closeBtn} onClick={props.onClose} title="Close (Esc)">
          <Cross />
        </button>
      </div>

      <div class={ui.body}>
        <p class={ui.description}>
          Hear your fractals — flame structure generates real-time audio via the
          Web Audio API.
        </p>

        {/* Model selector */}
        <div>
          <div class={ui.sectionLabel}>Model</div>
          <div class={ui.modelRow} data-parameter-path="sonification.model">
            {MODELS.map((model) => (
              <button
                class={
                  ui.modelBtn +
                  (props.config().model === model
                    ? ` ${ui.modelBtnActive}`
                    : '')
                }
                onClick={() => {
                  updateConfig('model', model)
                }}
              >
                <span class={ui.modelLabel}>{MODEL_LABELS[model].label}</span>
                <span class={ui.modelDesc}>{MODEL_LABELS[model].desc}</span>
              </button>
            ))}
          </div>
          <div class={ui.modelInfo} style="margin-top: 8px;">
            {MODEL_INFO[props.config().model]}
          </div>
        </div>

        {/* Scale selector */}
        <div>
          <div class={ui.sectionLabel}>Scale</div>
          <div class={ui.scaleRow} data-parameter-path="sonification.scale">
            {SCALES.map((scale) => (
              <button
                class={
                  ui.scaleBtn +
                  (props.config().scale === scale
                    ? ` ${ui.scaleBtnActive}`
                    : '')
                }
                onClick={() => {
                  updateConfig('scale', scale as SonificationConfig['scale'])
                }}
              >
                {SCALE_LABELS[scale] ?? scale}
              </button>
            ))}
          </div>
        </div>

        {/* Volume */}
        <div class={ui.sliderGroup}>
          <div class={ui.sliderHeader}>
            <span class={ui.sliderLabel}>Volume</span>
            <span class={ui.sliderValue}>
              {Math.round(props.config().volume * 100)}%
            </span>
          </div>
          <input
            {...continuousGestureHandlers}
            type="range"
            class={ui.sliderInput}
            data-parameter-path="sonification.volume"
            min="0"
            max="1"
            step="0.05"
            value={props.config().volume}
            onInput={(e) => {
              updateConfig('volume', parseFloat(e.currentTarget.value))
            }}
          />
        </div>

        {/* Spatial spread */}
        <div class={ui.sliderGroup}>
          <div class={ui.sliderHeader}>
            <span class={ui.sliderLabel}>Spatial Spread</span>
            <span class={ui.sliderValue}>
              {Math.round(props.config().spatialSpread * 100)}%
            </span>
          </div>
          <input
            {...continuousGestureHandlers}
            type="range"
            class={ui.sliderInput}
            data-parameter-path="sonification.spatialSpread"
            min="0"
            max="1"
            step="0.05"
            value={props.config().spatialSpread}
            onInput={(e) => {
              updateConfig('spatialSpread', parseFloat(e.currentTarget.value))
            }}
          />
        </div>

        {/* Reverb mix */}
        <div class={ui.sliderGroup}>
          <div class={ui.sliderHeader}>
            <span class={ui.sliderLabel}>Reverb Mix</span>
            <span class={ui.sliderValue}>
              {Math.round(props.config().reverbMix * 100)}%
            </span>
          </div>
          <input
            {...continuousGestureHandlers}
            type="range"
            class={ui.sliderInput}
            data-parameter-path="sonification.reverbMix"
            min="0"
            max="1"
            step="0.05"
            value={props.config().reverbMix}
            onInput={(e) => {
              updateConfig('reverbMix', parseFloat(e.currentTarget.value))
            }}
          />
        </div>

        {/* Model-specific controls */}
        {props.config().model === 'orchestral' && (
          <div class={ui.sliderGroup}>
            <div class={ui.sliderHeader}>
              <span class={ui.sliderLabel}>Voice Count</span>
              <span class={ui.sliderValue}>{props.config().voiceCount}</span>
            </div>
            <input
              {...continuousGestureHandlers}
              type="range"
              class={ui.sliderInput}
              data-parameter-path="sonification.voiceCount"
              min="2"
              max="16"
              step="1"
              value={props.config().voiceCount}
              onInput={(e) => {
                updateConfig('voiceCount', parseInt(e.currentTarget.value))
              }}
            />
          </div>
        )}

        {props.config().model === 'ambient' && (
          <div class={ui.sliderGroup}>
            <div class={ui.sliderHeader}>
              <span class={ui.sliderLabel}>Harmonic Density</span>
              <span class={ui.sliderValue}>
                {props.config().harmonicDensity.toFixed(1)}x
              </span>
            </div>
            <input
              {...continuousGestureHandlers}
              type="range"
              class={ui.sliderInput}
              data-parameter-path="sonification.harmonicDensity"
              min="0.2"
              max="3"
              step="0.1"
              value={props.config().harmonicDensity}
              onInput={(e) => {
                updateConfig(
                  'harmonicDensity',
                  parseFloat(e.currentTarget.value),
                )
              }}
            />
          </div>
        )}

        {props.config().model === 'percussive' && (
          <div class={ui.sliderGroup}>
            <div class={ui.sliderHeader}>
              <span class={ui.sliderLabel}>Trigger Rate</span>
              <span class={ui.sliderValue}>
                {props.config().triggerRate.toFixed(0)}/s
              </span>
            </div>
            <input
              {...continuousGestureHandlers}
              type="range"
              class={ui.sliderInput}
              data-parameter-path="sonification.triggerRate"
              min="1"
              max="16"
              step="1"
              value={props.config().triggerRate}
              onInput={(e) => {
                updateConfig('triggerRate', parseInt(e.currentTarget.value))
              }}
            />
          </div>
        )}
      </div>

      {/* Controls on their own row, then the read-only facts across the full
          width beneath. Mixing the two on one line left whichever toggle did
          not fit wrapping onto a second row on its own, which read as an
          afterthought rather than as a pair of switches. */}
      <div class={ui.bottomBar}>
        <div class={ui.statusToggles}>
          <label class={ui.enableToggle}>
            <button
              class={
                ui.toggleSwitch +
                (props.enabled() ? ` ${ui.toggleSwitchOn}` : '')
              }
              data-parameter-path="sonification.enabled"
              onClick={() => {
                props.onEnabledChange(!props.enabled())
              }}
              aria-label="Toggle sonification"
            >
              <span class={ui.toggleKnob} />
            </button>
            Enable Audio
          </label>
          {/* Same rule as the audio panel: closing this stops the sound unless
              you asked otherwise. Sonification is the worse offender of the
              two — it generates continuously from the flame, so every edit
              keeps feeding it, from a panel you can no longer see. */}
          <label class={ui.enableToggle}>
            <button
              class={
                ui.toggleSwitch +
                (props.keepPlayingWhenClosed() ? ` ${ui.toggleSwitchOn}` : '')
              }
              onClick={() => {
                props.onKeepPlayingChange(!props.keepPlayingWhenClosed())
              }}
              aria-label="Keep sound playing after closing this panel"
              title="Keep playing after this panel is closed"
            >
              <span class={ui.toggleKnob} />
            </button>
            Keep playing when closed
          </label>
        </div>
        <div class={ui.statusMeta}>
          <span class={ui.statusDim}>
            {MODEL_LABELS[props.config().model].label}
          </span>
          <span class={ui.statusDim}>{props.config().voiceCount} voices</span>
          <span class={ui.statusDim}>
            {SCALE_LABELS[props.config().scale] ?? props.config().scale}
          </span>
          <span class={ui.statusDim}>
            {Math.round(props.config().volume * 100)}% volume
          </span>
        </div>
      </div>
    </div>
  )
}
