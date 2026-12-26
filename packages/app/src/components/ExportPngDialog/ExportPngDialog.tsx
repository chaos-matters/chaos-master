import { createSignal, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import { vec2f, vec3f, vec4f } from 'typegpu/data'
import { clamp } from 'typegpu/std'
import { ScrubInput } from '@/components/Sliders/ScrubInput'
import { Slider } from '@/components/Sliders/Slider'
import { useToast } from '@/contexts/ToastContext'
import { ALLOW_CAMERA_DURING_EXPORT, DEFAULT_POINT_COUNT, DEFAULT_PREVIEW_PIXEL_RATIO, } from '@/defaults'
import { Flam3 } from '@/flame/Flam3'
import { setCameraDuringExportEnabled } from '@/flame/renderStats'
import { MAX_CAMERA_ZOOM_VALUE, MIN_CAMERA_ZOOM_VALUE, } from '@/flame/schema/flameSchema'
import { AutoCanvas } from '@/lib/AutoCanvas'
import { Root } from '@/lib/Root'
import { WheelZoomCamera2D } from '@/lib/WheelZoomCamera2D'
import { WheelZoomCamera3D } from '@/lib/WheelZoomCamera3D'
import { lastFinishedSession } from '@/recorder/recorder'
import { downloadBlob } from '@/utils/blob'
import { deepClone } from '@/utils/clone'
import { computeExportDimensions, DEFAULT_EXPORT_ASPECT, DEFAULT_EXPORT_RESOLUTION, } from '@/utils/exportDimensions'
import { embedStepsInExports, sessionForExport, setEmbedStepsInExports, snapshotExportSession, } from '@/utils/exportPreferences'
import { drivingTrackSeconds } from '@/utils/exportSound'
import { addFlameDataToPng } from '@/utils/flameInPng'
import { compressJsonQueryParam } from '@/utils/jsonQueryParam'
import { motionBlurSettings } from '@/utils/motionBlur'
import { persistentSignal } from '@/utils/persistentSignal'
import { saveRecentFlame } from '@/utils/recentFlames'
import { applyTimelineToFlameAtFrame, defaultConfig as defaultTimelineConfig, } from '@/utils/timeline'
import { Button } from '../Button/Button'
import { Checkbox } from '../Checkbox/Checkbox'
import { ColorPicker } from '../ColorPicker/ColorPicker'
import { useRequestModal } from '../Modal/ModalContext'
import { ModalTitleBar } from '../Modal/ModalTitleBar'
import { defaultPills, getNearestPresetKey, QualityPresets, qualityPresets, } from '../Quality/QualityPresets'
import { ExportFormatCard } from './ExportFormatCard'
import ui from './ExportPngDialog.module.css'
import { FramePreviewGallery } from './FramePreviewGallery'
import { commitChangedExportMetadata } from './metadataCommit'
import { pauseAfterCommand, pausePlayback } from './pausePlayback'
import { SoundRow } from './SoundRow'
import { createVideoRange } from './videoRange'
import type { Setter } from 'solid-js'
import type { v2f } from 'typegpu/data'
import type { Vec3 } from 'wgpu-matrix'
import type { ExportMetadataPatch } from './metadataCommit'
import type { SoundRowProps } from './SoundRow'
import type { Palette } from '@/flame/colorMap'
import type { ExportImageType } from '@/flame/exportImageType'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { AnimationExportConfig } from '@/utils/animationExport'
import type { ExportAspectKey } from '@/utils/exportDimensions'
import type { AnimationJobSpec, ImageJobSpec } from '@/utils/exportJobs'
import type { TimelineConfig, TimelineState, TimelineTrack, } from '@/utils/timeline'
import type { VideoEncoderConfig } from '@/utils/videoEncoder'

const QUALITY_MIN = 0.5
const QUALITY_MAX = 0.9999

type RenderDialogProps = SoundRowProps & {
  resolution: number
  aspect: ExportAspectKey
  viewportAspect: number
  quality: number
  embedFlame: boolean
  /** Whether a recorded session exists to offer at all. */
  hasSession: boolean
  embedSteps: boolean
  onEmbedStepsChange: (v: boolean) => void
  embedAnimation: boolean
  condenseHidden: boolean
  hasAnimation: boolean
  /** Keyframes, or music that moves the flame. */
  canRenderVideo: boolean
  tracks: TimelineTrack[]
  config: TimelineConfig
  /** Timeline frame the preview snapshot was taken at (animated flames). */
  previewFrame: number
  /** Re-snapshot the preview from the timeline's current frame. */
  onSyncFrame: () => void
  previewDescriptor: FlameDescriptor
  setPreviewDescriptor: (...args: unknown[]) => void
  selectedPalette: () => Palette | undefined
  blendFlame?: () => FlameDescriptor | undefined
  blendWeight?: () => number
  onResolutionChange: (v: number) => void
  onAspectChange: (v: ExportAspectKey) => void
  onQualityChange: (v: number) => void
  onEmbedFlameChange: (v: boolean) => void
  onEmbedAnimationChange: (v: boolean) => void
  onCondenseHiddenChange: (v: boolean) => void
  onCancel: () => void
  onExport: () => void
  exportTab: 'image' | 'animation'
  onExportTabChange: (tab: 'image' | 'animation') => void
  animationQuality: number
  onAnimationQualityChange: (v: number) => void
  frameStart: number
  onFrameStartChange: (v: number) => void
  frameEnd: number
  onFrameEndChange: (v: number) => void
  animFps: number
  onAnimFpsChange: (v: number) => void
  playCount: number
  onPlayCountChange: (v: number) => void
  codec: VideoEncoderConfig['codec']
  onCodecChange: (v: VideoEncoderConfig['codec']) => void
  embedMetadata: boolean
  onEmbedMetadataChange: (v: boolean) => void
  cameraDuringExport: boolean
  onCameraDuringExportChange: (v: boolean) => void
  motionBlurSamples: number
  onMotionBlurSamplesChange: (v: number) => void
  animationOffscreen: boolean
  onAnimationOffscreenChange: (v: boolean) => void
  onRenderAnimation: () => void
}

function RenderDialog(props: RenderDialogProps) {
  const [renderMode, setRenderMode] = createSignal<'auto' | 'manual'>('auto')
  const [renderKey, setRenderKey] = createSignal(0)
  // True while the animation frame-preview gallery is rendering — locks the
  // resolution/aspect controls so they can't be changed mid-render.
  const [previewsRendering, setPreviewsRendering] = createSignal(false)
  const [previewPoints, setPreviewPoints] = createSignal(0)
  const [previewLimitFn, setPreviewLimitFn] = createSignal<() => number>(
    () => 0,
  )

  const cameraPos = () => {
    const cam = props.previewDescriptor.renderSettings.camera
    const x = Number.isFinite(cam?.position?.[0]) ? cam.position[0] : 0
    const y = Number.isFinite(cam?.position?.[1]) ? cam.position[1] : 0
    return vec2f(x, y)
  }

  const is3D = () =>
    (props.previewDescriptor.renderSettings.dimensions ?? 2) === 3

  const updateCamera3D = (
    updater: (
      cam: NonNullable<FlameDescriptor['renderSettings']['camera3D']>,
    ) => void,
  ) => {
    const current = deepClone(
      props.previewDescriptor.renderSettings.camera3D ?? {
        theta: 0,
        phi: Math.PI / 2,
        radius: 5,
        target: [0, 0, 0],
        fov: 60,
      },
    )
    updater(current)
    props.setPreviewDescriptor('renderSettings', 'camera3D', current)
  }

  const setFlameTheta: Setter<number> = (v) => {
    const next =
      typeof v === 'function'
        ? v(props.previewDescriptor.renderSettings.camera3D?.theta ?? 0)
        : v
    updateCamera3D((c) => {
      c.theta = next
    })
    return next
  }
  const setFlamePhi: Setter<number> = (v) => {
    const next =
      typeof v === 'function'
        ? v(props.previewDescriptor.renderSettings.camera3D?.phi ?? Math.PI / 2)
        : v
    updateCamera3D((c) => {
      c.phi = next
    })
    return next
  }
  const setFlameRadius: Setter<number> = (v) => {
    const next =
      typeof v === 'function'
        ? v(props.previewDescriptor.renderSettings.camera3D?.radius ?? 5)
        : v
    updateCamera3D((c) => {
      c.radius = next
    })
    return next
  }
  const setFlameTarget3D = (v: Vec3 | ((prev: Vec3) => Vec3)) => {
    const next =
      typeof v === 'function'
        ? v(
            new Float32Array(
              props.previewDescriptor.renderSettings.camera3D?.target ?? [
                0, 0, 0,
              ],
            ),
          )
        : v
    updateCamera3D((c) => {
      c.target = [next[0] ?? 0, next[1] ?? 0, next[2] ?? 0]
    })
    return new Float32Array(next)
  }
  const setFlameFov: Setter<number> = (v) => {
    const next =
      typeof v === 'function'
        ? v(props.previewDescriptor.renderSettings.camera3D?.fov ?? 60)
        : v
    updateCamera3D((c) => {
      c.fov = next
    })
    return next
  }

  const setFlameZoom: Setter<number> = (value) => {
    const currentZoom =
      Number.isFinite(props.previewDescriptor.renderSettings.camera.zoom) &&
      props.previewDescriptor.renderSettings.camera.zoom > 0
        ? props.previewDescriptor.renderSettings.camera.zoom
        : 1
    const raw = typeof value === 'function' ? value(currentZoom) : value
    const safeRaw = Number.isFinite(raw) && raw > 0 ? raw : currentZoom
    const clampedZoom = clamp(
      safeRaw,
      MIN_CAMERA_ZOOM_VALUE,
      MAX_CAMERA_ZOOM_VALUE,
    )
    props.setPreviewDescriptor('renderSettings', 'camera', 'zoom', clampedZoom)
    return clampedZoom
  }

  const setFlamePosition: Setter<v2f> = (value) => {
    const rawPos = props.previewDescriptor.renderSettings.camera.position
    const curX = Number.isFinite(rawPos[0]) ? rawPos[0] : 0
    const curY = Number.isFinite(rawPos[1]) ? rawPos[1] : 0
    const currentPos = vec2f(curX, curY)
    const next = typeof value === 'function' ? value(currentPos) : value
    const safeX = Number.isFinite(next.x) ? next.x : curX
    const safeY = Number.isFinite(next.y) ? next.y : curY
    props.setPreviewDescriptor('renderSettings', 'camera', 'position', [
      safeX,
      safeY,
    ])
    return vec2f(safeX, safeY)
  }

  return (
    <>
      <ModalTitleBar onClose={props.onCancel}>Render Flame</ModalTitleBar>
      <div class={ui.tabBar}>
        <button
          type="button"
          class={ui.tab}
          classList={{ [ui.tabActive as string]: props.exportTab === 'image' }}
          onClick={() => {
            props.onExportTabChange('image')
          }}
        >
          Image
        </button>
        <button
          type="button"
          class={ui.tab}
          classList={{
            [ui.tabActive as string]: props.exportTab === 'animation',
            [ui.disabled as string]: !props.canRenderVideo,
          }}
          disabled={!props.canRenderVideo}
          onClick={() => {
            if (props.canRenderVideo) props.onExportTabChange('animation')
          }}
          title={
            !props.canRenderVideo
              ? 'Needs keyframes, or a track that moves the flame'
              : undefined
          }
        >
          Animation
        </button>
      </div>
      <Show when={props.exportTab === 'image'}>
        <div class={ui.dialogBody}>
          <div class={ui.previewPane}>
            <div class={ui.previewToolbar}>
              <button
                type="button"
                class={ui.renderModeToggle}
                classList={{
                  [ui.renderModeActive as string]: renderMode() === 'manual',
                }}
                onClick={() =>
                  setRenderMode((m) => (m === 'auto' ? 'manual' : 'auto'))
                }
                title={
                  renderMode() === 'auto'
                    ? 'Switch to manual render'
                    : 'Switch to auto render'
                }
              >
                {renderMode() === 'auto' ? 'Auto' : 'Manual'}
              </button>
              <Show when={renderMode() === 'manual'}>
                <button
                  type="button"
                  class={ui.renderPreviewButton}
                  onClick={() => setRenderKey((k) => k + 1)}
                >
                  Render Preview
                </button>
              </Show>
              {/* Animated flames: the preview is a snapshot of one timeline
                  frame — say which, and let the user re-sync while playback
                  or scrubbing moves the workspace canvas on without us. */}
              <Show when={props.hasAnimation}>
                <span
                  class={ui.frameChip}
                  title="The preview and the exported image use the flame state at this timeline frame"
                >
                  Frame {props.previewFrame}/{props.config.endFrame}
                </span>
                <button
                  type="button"
                  class={ui.frameSyncBtn}
                  onClick={() => {
                    props.onSyncFrame()
                    if (renderMode() === 'manual') setRenderKey((k) => k + 1)
                  }}
                  title="Re-snapshot the preview from the timeline's current frame"
                >
                  Sync frame
                </button>
              </Show>
            </div>
            <Root adapterOptions={{ powerPreference: 'high-performance' }}>
              <AutoCanvas pixelRatio={DEFAULT_PREVIEW_PIXEL_RATIO}>
                <Show
                  when={is3D()}
                  fallback={
                    <WheelZoomCamera2D
                      zoom={[
                        () =>
                          props.previewDescriptor.renderSettings.camera.zoom,
                        setFlameZoom,
                      ]}
                      position={[cameraPos, setFlamePosition]}
                      rotation={() =>
                        props.previewDescriptor.renderSettings.camera
                          .rotation ?? 0
                      }
                    >
                      <Show
                        when={
                          renderMode() === 'auto'
                            ? true
                            : renderKey() > 0
                              ? renderKey()
                              : false
                        }
                        keyed
                      >
                        <Flam3
                          quality={props.quality}
                          pointCountPerBatch={DEFAULT_POINT_COUNT}
                          adaptiveFilterEnabled={true}
                          animationEnabled={false}
                          flameDescriptor={props.previewDescriptor}
                          blendFlame={props.blendFlame?.()}
                          blendWeight={props.blendWeight?.()}
                          renderInterval={renderMode() === 'auto' ? 1 : 0}
                          edgeFadeColor={vec4f(0)}
                          palette={props.selectedPalette}
                          onAccumulatedPointCount={setPreviewPoints}
                          setQualityPointCountLimit={(fn) =>
                            setPreviewLimitFn(() => fn)
                          }
                        />
                      </Show>
                    </WheelZoomCamera2D>
                  }
                >
                  <WheelZoomCamera3D
                    theta={[
                      () =>
                        props.previewDescriptor.renderSettings.camera3D
                          ?.theta ?? 0,
                      setFlameTheta,
                    ]}
                    phi={[
                      () =>
                        props.previewDescriptor.renderSettings.camera3D?.phi ??
                        Math.PI / 2,
                      setFlamePhi,
                    ]}
                    radius={[
                      () =>
                        props.previewDescriptor.renderSettings.camera3D
                          ?.radius ?? 5,
                      setFlameRadius,
                    ]}
                    target={[
                      () =>
                        new Float32Array(
                          props.previewDescriptor.renderSettings.camera3D
                            ?.target ?? [0, 0, 0],
                        ),
                      setFlameTarget3D,
                    ]}
                    fov={[
                      () =>
                        props.previewDescriptor.renderSettings.camera3D?.fov ??
                        60,
                      setFlameFov,
                    ]}
                    roll={[
                      () =>
                        props.previewDescriptor.renderSettings.camera3D?.roll ??
                        0,
                      () => 0,
                    ]}
                  >
                    <Show
                      when={
                        renderMode() === 'auto'
                          ? true
                          : renderKey() > 0
                            ? renderKey()
                            : false
                      }
                      keyed
                    >
                      <Flam3
                        quality={props.quality}
                        pointCountPerBatch={DEFAULT_POINT_COUNT}
                        adaptiveFilterEnabled={true}
                        animationEnabled={false}
                        flameDescriptor={props.previewDescriptor}
                        blendFlame={props.blendFlame?.()}
                        blendWeight={props.blendWeight?.()}
                        renderInterval={renderMode() === 'auto' ? 1 : 0}
                        edgeFadeColor={vec4f(0)}
                        palette={props.selectedPalette}
                        onAccumulatedPointCount={setPreviewPoints}
                        setQualityPointCountLimit={(fn) =>
                          setPreviewLimitFn(() => fn)
                        }
                      />
                    </Show>
                  </WheelZoomCamera3D>
                </Show>
              </AutoCanvas>
            </Root>
          </div>
          <div class={ui.controlsPane}>
            <ExportFormatCard
              resolution={props.resolution}
              onResolutionChange={props.onResolutionChange}
              aspect={props.aspect}
              onAspectChange={props.onAspectChange}
              viewportAspect={props.viewportAspect}
            />

            <fieldset class={ui.field}>
              <span>Quality</span>
              <QualityPresets
                pills={defaultPills}
                selectedKey={getNearestPresetKey(props.quality)}
                onSelect={(key) => {
                  props.onQualityChange(
                    qualityPresets[key as keyof typeof qualityPresets],
                  )
                }}
                allPillsFill={true}
                currentPoints={previewPoints()}
                targetPoints={previewLimitFn()()}
              />
              <ScrubInput
                label="Quality"
                value={props.quality * 100}
                min={QUALITY_MIN * 100}
                max={QUALITY_MAX * 100}
                step={0.1}
                formatValue={(v) => `${v.toFixed(1)}%`}
                onInput={(v) => {
                  props.onQualityChange(v / 100)
                }}
              />
            </fieldset>

            <Show when={props.hasAnimation}>
              <div
                class={ui.frameAtHint}
                title="Slider values reflect the snapshotted timeline frame, not the base flame"
              >
                @ frame {props.previewFrame}
              </div>
            </Show>
            <div class={ui.sliderField}>
              <Slider
                label="Exposure"
                value={props.previewDescriptor.renderSettings.exposure}
                min={-4}
                max={4}
                step={0.001}
                onInput={(v) => {
                  props.setPreviewDescriptor('renderSettings', 'exposure', v)
                }}
              />
            </div>

            <div class={ui.sliderField}>
              <Slider
                label="Vibrancy"
                value={props.previewDescriptor.renderSettings.vibrancy}
                min={0}
                max={1}
                step={0.05}
                onInput={(v) => {
                  props.setPreviewDescriptor('renderSettings', 'vibrancy', v)
                }}
              />
            </div>

            <div class={ui.sliderField}>
              <Slider
                label="Contrast"
                value={props.previewDescriptor.renderSettings.contrast}
                min={0.1}
                max={10}
                step={0.01}
                onInput={(v) => {
                  props.setPreviewDescriptor('renderSettings', 'contrast', v)
                }}
              />
            </div>

            <div class={ui.sliderField}>
              <Slider
                label="Gamma"
                value={props.previewDescriptor.renderSettings.gamma}
                min={0.2}
                max={5}
                step={0.01}
                onInput={(v) => {
                  props.setPreviewDescriptor('renderSettings', 'gamma', v)
                }}
              />
            </div>

            <Show when={is3D()}>
              <div class={ui.sliderField}>
                <Slider
                  label="Depth Coloring"
                  value={
                    props.previewDescriptor.renderSettings.depthColorPower ??
                    0.0
                  }
                  min={0}
                  max={5}
                  step={0.05}
                  onInput={(v) => {
                    props.setPreviewDescriptor(
                      'renderSettings',
                      'depthColorPower',
                      v,
                    )
                  }}
                />
              </div>
              <div class={ui.sliderField}>
                <Slider
                  label="Light Power"
                  value={
                    props.previewDescriptor.renderSettings.lightPower ?? 0.0
                  }
                  min={0}
                  max={1.5}
                  step={0.01}
                  onInput={(v) => {
                    props.setPreviewDescriptor(
                      'renderSettings',
                      'lightPower',
                      v,
                    )
                  }}
                />
              </div>
            </Show>

            <label class={ui.field}>
              <span>Draw Mode</span>
              <select
                class={ui.select}
                value={props.previewDescriptor.renderSettings.drawMode}
                onChange={(e) => {
                  props.setPreviewDescriptor(
                    'renderSettings',
                    'drawMode',
                    e.currentTarget.value,
                  )
                }}
              >
                <option value="light">Light</option>
                <option value="paint">Paint</option>
              </select>
            </label>

            <label class={ui.field}>
              <span>Background</span>
              <div class={ui.bgColorRow}>
                <ColorPicker
                  value={(() => {
                    const bg =
                      props.previewDescriptor.renderSettings.backgroundColor
                    return bg ? vec3f(bg[0], bg[1], bg[2]) : undefined
                  })()}
                  setValue={(newBgColor) => {
                    props.setPreviewDescriptor(
                      'renderSettings',
                      'backgroundColor',
                      [newBgColor.x, newBgColor.y, newBgColor.z] as [
                        number,
                        number,
                        number,
                      ],
                    )
                  }}
                />
                {props.previewDescriptor.renderSettings.backgroundColor !==
                  undefined && (
                  <Button
                    onClick={() => {
                      props.setPreviewDescriptor(
                        'renderSettings',
                        'backgroundColor',
                        undefined,
                      )
                    }}
                  >
                    Auto
                  </Button>
                )}
              </div>
            </label>

            <label class={ui.field}>
              <span>Name</span>
              <input
                type="text"
                class={ui.numberInput}
                value={props.previewDescriptor.metadata?.name ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'name',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.field}>
              <span>Description</span>
              <textarea
                class={ui.textarea}
                value={props.previewDescriptor.metadata?.description ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'description',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.field}>
              <span>Author</span>
              <input
                type="text"
                class={ui.numberInput}
                value={props.previewDescriptor.metadata?.author ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'author',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.checkboxField}>
              <Checkbox
                checked={props.embedFlame}
                onChange={(checked) => {
                  props.onEmbedFlameChange(checked)
                }}
              />
              <span>Embed flame data</span>
            </label>

            <Show when={props.hasSession}>
              <label class={ui.checkboxField}>
                <Checkbox
                  checked={props.embedSteps}
                  onChange={(checked) => {
                    props.onEmbedStepsChange(checked)
                  }}
                />
                <span title="Embeds the recorded steps so the PNG can replay how this flame was made. It describes your whole editing session, so turn it off if you would rather not share that.">
                  Embed recorded steps
                </span>
              </label>
            </Show>

            <label
              class={ui.checkboxField}
              classList={{ [ui.disabled as string]: !props.hasAnimation }}
            >
              <Checkbox
                checked={props.embedAnimation && props.hasAnimation}
                onChange={(checked) => {
                  props.onEmbedAnimationChange(checked)
                }}
              />
              <span>Embed animation</span>
            </label>

            <label class={ui.checkboxField}>
              <Checkbox
                checked={props.condenseHidden}
                onChange={(checked) => {
                  props.onCondenseHiddenChange(checked)
                }}
              />
              <span>Remove hidden elements</span>
            </label>
          </div>
        </div>
      </Show>

      <Show when={props.exportTab === 'animation'}>
        <div class={ui.dialogBody}>
          <div class={ui.animationPreviewPane}>
            <FramePreviewGallery
              flameDescriptor={props.previewDescriptor}
              tracks={props.tracks}
              config={
                // The previews show keyframes, not the music: without any,
                // every frame is the same one.
                props.hasAnimation
                  ? props.config
                  : { ...props.config, endFrame: props.config.startFrame }
              }
              selectedPalette={props.selectedPalette}
              aspect={props.aspect}
              viewportAspect={props.viewportAspect}
              onGeneratingChange={setPreviewsRendering}
            />
          </div>
          <div class={ui.controlsPane}>
            <ExportFormatCard
              resolution={props.resolution}
              onResolutionChange={props.onResolutionChange}
              aspect={props.aspect}
              onAspectChange={props.onAspectChange}
              viewportAspect={props.viewportAspect}
              disabled={previewsRendering()}
            />

            <fieldset class={ui.field}>
              <span>Quality</span>
              <QualityPresets
                pills={defaultPills}
                selectedKey={getNearestPresetKey(props.animationQuality)}
                onSelect={(key) => {
                  props.onAnimationQualityChange(
                    qualityPresets[key as keyof typeof qualityPresets],
                  )
                }}
                allPillsFill={true}
                currentPoints={previewPoints()}
                targetPoints={previewLimitFn()()}
              />
              <ScrubInput
                label="Quality"
                value={props.animationQuality * 100}
                min={QUALITY_MIN * 100}
                max={QUALITY_MAX * 100}
                step={0.1}
                formatValue={(v) => `${v.toFixed(1)}%`}
                onInput={(v) => {
                  props.onAnimationQualityChange(v / 100)
                }}
              />
            </fieldset>

            <div class={ui.fieldRow}>
              <label class={ui.field}>
                <span>Start Frame</span>
                <input
                  type="number"
                  class={ui.numberInput}
                  value={props.frameStart}
                  onChange={(e) => {
                    const v = Number(e.currentTarget.value)
                    if (v < props.frameEnd) props.onFrameStartChange(v)
                  }}
                />
              </label>
              <label class={ui.field}>
                <span>End Frame</span>
                <input
                  type="number"
                  class={ui.numberInput}
                  value={props.frameEnd}
                  onChange={(e) => {
                    const v = Number(e.currentTarget.value)
                    if (v > props.frameStart) props.onFrameEndChange(v)
                  }}
                />
              </label>
            </div>

            <div class={ui.fieldRow}>
              <label class={ui.field}>
                <span>FPS</span>
                <input
                  type="number"
                  class={ui.numberInput}
                  min={12}
                  max={60}
                  value={props.animFps}
                  onChange={(e) => {
                    props.onAnimFpsChange(Number(e.currentTarget.value))
                  }}
                />
              </label>
              <label class={ui.field}>
                <span>Play Count</span>
                <input
                  type="number"
                  class={ui.numberInput}
                  min={1}
                  value={props.playCount}
                  onChange={(e) => {
                    props.onPlayCountChange(Number(e.currentTarget.value))
                  }}
                />
              </label>
            </div>

            <SoundRow {...props} />

            <label class={ui.field}>
              <span>Codec</span>
              <select
                class={ui.select}
                value={props.codec}
                onChange={(e) => {
                  props.onCodecChange(
                    e.currentTarget.value as VideoEncoderConfig['codec'],
                  )
                }}
              >
                <option value="avc">H.264 (AVC)</option>
                <option value="hevc">H.265 (HEVC)</option>
                <option value="vp9">VP9</option>
              </select>
            </label>

            <label class={ui.field}>
              <span>Motion Blur</span>
              <select
                class={ui.select}
                value={props.motionBlurSamples}
                onChange={(e) => {
                  props.onMotionBlurSamplesChange(Number(e.currentTarget.value))
                }}
              >
                <option value={1}>Off (Standard)</option>
                <option value={4}>Smooth (4x sub-sampling)</option>
                <option value={8}>High Quality (8x sub-sampling)</option>
                <option value={16}>Cinematic (16x sub-sampling)</option>
              </select>
            </label>

            <label class={ui.field}>
              <span>Name</span>
              <input
                type="text"
                class={ui.numberInput}
                value={props.previewDescriptor.metadata?.name ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'name',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.field}>
              <span>Description</span>
              <textarea
                class={ui.textarea}
                value={props.previewDescriptor.metadata?.description ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'description',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.field}>
              <span>Author</span>
              <input
                type="text"
                class={ui.numberInput}
                value={props.previewDescriptor.metadata?.author ?? ''}
                onInput={(e) => {
                  props.setPreviewDescriptor(
                    'metadata',
                    'author',
                    e.currentTarget.value,
                  )
                }}
              />
            </label>

            <label class={ui.checkboxField}>
              <Checkbox
                checked={props.embedMetadata}
                onChange={(checked) => {
                  props.onEmbedMetadataChange(checked)
                }}
              />
              <span>Embed metadata</span>
            </label>

            <label
              class={ui.checkboxField}
              title="Render the video offscreen as a background job so you can keep using the app. Progress + download appear in the top-right export tracker. Off = render on the main canvas (locks the workspace)."
            >
              <Checkbox
                checked={props.animationOffscreen}
                onChange={(checked) => {
                  props.onAnimationOffscreenChange(checked)
                }}
              />
              <span>Render in background (offscreen)</span>
            </label>

            <label
              class={ui.checkboxField}
              classList={{
                [ui.disabled as string]: props.animationOffscreen,
              }}
              title="Keep camera pan/scroll/zoom active while rendering — your live camera moves get baked into the video. Leave off for a deterministic export. (Main-canvas render only.)"
            >
              <Checkbox
                checked={props.cameraDuringExport && !props.animationOffscreen}
                onChange={(checked) => {
                  props.onCameraDuringExportChange(checked)
                }}
              />
              <span>Camera control during render (experimental)</span>
            </label>
          </div>
        </div>
      </Show>

      <footer class={ui.footer}>
        <Button onClick={props.onCancel}>Cancel</Button>
        <Button
          primary
          onClick={() => {
            if (props.exportTab === 'image') props.onExport()
            else props.onRenderAnimation()
          }}
          disabled={props.exportTab === 'animation' && !props.canRenderVideo}
        >
          {props.exportTab === 'image' ? 'Export Image' : 'Render Animation'}
        </Button>
      </footer>
    </>
  )
}

/** How long the flash export waits for the renderer before giving up. */
const QUICK_EXPORT_DEADLINE_MS = 20_000

export function createExportPngDialog(
  flameDescriptor: FlameDescriptor,
  /**
   * What the canvas is drawing: the authored flame with this frame of audio
   * modulation laid over it (MainWorkspace `renderedFlame`). Every export that
   * shows the user an image has to agree with it, so the file reproduces the
   * picture it carries; `flameDescriptor` stays the document, and is what
   * Recents is given.
   */
  getRenderedFlame: () => FlameDescriptor,
  getTimeline: () => TimelineState | undefined,
  getPixelRatio: () => number,
  setPixelRatio: Setter<number>,
  setOnExportImage: Setter<ExportImageType | undefined>,
  setMetadata: (patch: ExportMetadataPatch) => void,
  selectedPalette: () => Palette | undefined,
  getViewportAspect: () => number,
  enqueueImageJob: (spec: ImageJobSpec) => void,
  enqueueAnimationJob: (spec: AnimationJobSpec) => void,
  startAnimationExport?: (
    config: AnimationExportConfig,
    canvas: HTMLCanvasElement,
  ) => void,
  getBlendFlame?: () => FlameDescriptor | undefined,
  getBlendWeight?: () => number,
  getAudioBuffer?: () => AudioBuffer | undefined,
  /** The audio wiring: drives an animation export, and goes to Recents. */
  getAudioMapping?: () => AudioMapping,
  /** The loaded track's name, for the Animation tab's Sound row. */
  getAudioTrackName?: () => string | undefined,
  /**
   * Ends the partner gallery's hover preview (useWorkspaceBlendPick). Both
   * exports call it before anything reads the canvas, so a press inside the
   * gallery's leave delay exports the document and not a partner nobody
   * picked: the pixels, the flame they carry and Recents all agree.
   */
  endPreview: () => void = () => {},
) {
  const requestModal = useRequestModal()
  const { showToast } = useToast()
  const [exportModalIsOpen, setExportModalIsOpen] = createSignal(false)

  function quickExport() {
    endPreview()
    const timeline = getTimeline()
    const tracks = timeline?.tracks() ?? []
    const config = timeline?.config() ?? defaultTimelineConfig()
    const hasAnimation = tracks.some((track) => track.keyframes.length > 0)
    const currentRatio = getPixelRatio()
    const sessionSnapshot = snapshotExportSession(sessionForExport())

    // Every way this can fail ends in a toast: a tap that does nothing is
    // the one outcome a tester cannot report.
    const fail = (error: unknown) => {
      console.error('[quickExport] failed:', error)
      const reason = error instanceof Error ? error.message : String(error)
      showToast(`Flash export failed: ${reason}`)
    }
    // The renderer answers on its next tick. One that never ticks (a lost
    // device, a pipeline still compiling) would otherwise leave the tap
    // unanswered.
    const timer = setTimeout(() => {
      setOnExportImage(undefined)
      setPixelRatio(currentRatio)
      fail(new Error('the renderer produced no frame within 20 s'))
    }, QUICK_EXPORT_DEADLINE_MS)

    setPixelRatio(currentRatio)
    setOnExportImage(() => (canvas: HTMLCanvasElement) => {
      clearTimeout(timer)
      setOnExportImage(undefined)
      setPixelRatio(currentRatio)
      // The flame behind the frame that just landed on the canvas, frozen
      // here: the encode below is async and the audio loop publishes a new
      // overlay 30 times a second, so reading it later would embed a flame
      // from after the pixels were taken.
      const capturedFlame = deepClone(getRenderedFlame())
      canvas.toBlob(
        (blob) => {
          void (async () => {
            try {
              if (!blob) {
                throw new Error(
                  'the canvas gave no image (toBlob returned null)',
                )
              }
              const imgData = await blob.arrayBuffer()
              let pngBytes = new Uint8Array(imgData)
              const currentTracks = timeline?.tracks() ?? []
              // The artifact carries the flame that produced its pixels.
              // Embedding the document instead shipped a PNG that reproduced
              // a different flame than the one it shows, for anyone who
              // exported while a track was playing.
              const payload = hasAnimation
                ? {
                    flame: capturedFlame,
                    animation: { tracks: currentTracks, config },
                  }
                : capturedFlame
              const encoded = await compressJsonQueryParam(payload)
              // If a session was recorded for this flame, it rides along in a
              // second chunk, so a dropped PNG can offer to replay how it was
              // made (docs/plans/semantic-recorder-plan.md, M5).
              const encodedSteps = sessionSnapshot
                ? await compressJsonQueryParam(sessionSnapshot)
                : undefined
              pngBytes = new Uint8Array(
                await addFlameDataToPng(
                  encoded,
                  pngBytes,
                  encodedSteps,
                ).arrayBuffer(),
              )
              // Not forced: at the cap this declines rather than evicting
              // the oldest kept flame for one the user exported rather than
              // saved. The PNG carries the flame, so nothing is lost.
              //
              // The DOCUMENT, never `capturedFlame`. Recents holds the user's
              // work, and one frame of a song is not it.
              saveRecentFlame(flameDescriptor, {
                tracks: currentTracks,
                config,
                audio: getAudioMapping?.(),
              })
              downloadBlob(
                new Blob([pngBytes], { type: 'image/png' }),
                'flame.png',
              )
            } catch (error) {
              fail(error)
            }
          })()
        },
        'image/png',
        1,
      )
    })
  }

  async function showExportPngDialog(initialTab?: 'image' | 'animation') {
    endPreview()
    const timeline = getTimeline()
    pauseAfterCommand(timeline)
    const tracks = timeline?.tracks() ?? []
    const config = timeline?.config() ?? defaultTimelineConfig()
    const hasAnimation = tracks.some((track) => track.keyframes.length > 0)
    const currentFrame = timeline?.currentFrame() ?? 0
    const viewportAspect = getViewportAspect()

    const [resolution, setResolution] = persistentSignal(
      'export/resolution-px',
      DEFAULT_EXPORT_RESOLUTION,
    )
    const [aspect, setAspect] = persistentSignal<ExportAspectKey>(
      'export/aspect',
      DEFAULT_EXPORT_ASPECT,
    )
    const [quality, setQuality] = persistentSignal('export/quality', 0.9)
    const [embedFlame, setEmbedFlame] = persistentSignal(
      'export/embed-flame',
      true,
    )
    const [embedAnimation, setEmbedAnimation] = persistentSignal(
      'export/embed-animation',
      hasAnimation,
    )
    const [condenseHidden, setCondenseHidden] = persistentSignal(
      'export/condense-hidden',
      false,
    )
    const [exportTab, setExportTab] = persistentSignal<'image' | 'animation'>(
      'export/tab',
      'image',
    )

    if (initialTab) setExportTab(initialTab)

    // Music that moves the flame is a video without any keyframes.
    const musicSeconds = drivingTrackSeconds(
      getAudioBuffer?.(),
      getAudioMapping?.().mappings,
    )
    const canRenderVideo = hasAnimation || musicSeconds !== undefined

    // Force back to the image tab when nothing moves
    if (!canRenderVideo && exportTab() === 'animation') setExportTab('image')

    // Animation tab state
    const [animationQuality, setAnimationQuality] = persistentSignal(
      'export/animation-quality',
      0.9,
    )
    const range = createVideoRange(tracks, config, hasAnimation, musicSeconds)
    const { animFps, frameStart, frameEnd, playCount } = range
    const [codec, setCodec] = persistentSignal<VideoEncoderConfig['codec']>(
      'export/codec',
      'avc',
    )
    const [embedMetadata, setEmbedMetadata] = persistentSignal(
      'export/embed-metadata',
      true,
    )
    const [cameraDuringExport, setCameraDuringExport] = persistentSignal(
      'export/camera-during-export',
      ALLOW_CAMERA_DURING_EXPORT,
    )
    const [motionBlurSamples, setMotionBlurSamples] = persistentSignal<number>(
      'export/motion-blur-samples',
      1,
    )
    const [animationOffscreen, setAnimationOffscreen] = persistentSignal(
      'export/animation-offscreen',
      false,
    )

    // Seeded from what the canvas is drawing, not from the document. The
    // workspace canvas freezes the moment this modal opens (MainWorkspace
    // `finalRenderInterval`), so the modulated frame behind the dialog is the
    // last thing the user saw - and the dialog's own preview, and the render
    // the job runs, are both built from this snapshot. One snapshot, taken
    // once: the job re-renders offscreen for as long as the quality takes,
    // and must not chase an overlay that moves 30 times a second.
    const initialFlame = deepClone(getRenderedFlame())
    if (!initialFlame.renderSettings.camera) {
      initialFlame.renderSettings.camera = {
        zoom: 1,
        position: [0, 0],
        rotation: 0,
      }
    } else {
      const cam = initialFlame.renderSettings.camera
      if (!Number.isFinite(cam.zoom) || cam.zoom <= 0) cam.zoom = 1
      if (!Number.isFinite(cam.position[0])) cam.position[0] = 0
      if (!Number.isFinite(cam.position[1])) cam.position[1] = 0
    }
    if (!initialFlame.metadata) {
      initialFlame.metadata = { name: '', description: '', author: 'unknown' }
    } else {
      if (initialFlame.metadata.name === undefined)
        initialFlame.metadata.name = ''
      if (initialFlame.metadata.description === undefined)
        initialFlame.metadata.description = ''
      if (initialFlame.metadata.author === undefined)
        initialFlame.metadata.author = 'unknown'
    }
    if (timeline && hasAnimation) {
      applyTimelineToFlameAtFrame(timeline, initialFlame, currentFrame)
    }

    const [previewDescriptor, setPreviewDescriptor] = createStore(initialFlame)
    // Which timeline frame the snapshot above reflects. Playback/scrubbing
    // moves the workspace canvas on after the dialog opens — the chip in the
    // preview toolbar shows this frame and Sync re-snapshots on demand.
    const [previewFrame, setPreviewFrame] = createSignal(currentFrame)

    function syncPreviewToCurrentFrame() {
      const t = getTimeline()
      if (!t || !hasAnimation) return
      const frame = t.currentFrame()
      // Same source as the seed above: Sync re-snapshots the canvas, so the
      // preview keeps matching it rather than sliding back to the document.
      const fresh = deepClone(getRenderedFlame())
      applyTimelineToFlameAtFrame(t, fresh, frame)
      if (!fresh.renderSettings.camera) {
        fresh.renderSettings.camera = {
          zoom: 1,
          position: [0, 0],
          rotation: 0,
        }
      } else {
        const cam = fresh.renderSettings.camera
        if (!Number.isFinite(cam.zoom) || cam.zoom <= 0) cam.zoom = 1
        if (!Number.isFinite(cam.position[0])) cam.position[0] = 0
        if (!Number.isFinite(cam.position[1])) cam.position[1] = 0
      }
      // Keep the dialog's metadata edits — only the flame state re-snapshots.
      if (previewDescriptor.metadata) {
        fresh.metadata = { ...previewDescriptor.metadata }
      }
      setPreviewDescriptor(fresh)
      setPreviewFrame(frame)
    }

    function handleExport() {
      const dimensions = computeExportDimensions(
        resolution(),
        aspect(),
        viewportAspect,
      )

      // Persist the dialog's metadata edits back to the workspace flame (the
      // render-setting edits stay scoped to the export — they go into the job
      // snapshot below, not the workspace flame).
      commitChangedExportMetadata(
        flameDescriptor.metadata,
        previewDescriptor.metadata,
        setMetadata,
      )

      // Enqueue an offscreen background render job. The job owns a deep-cloned
      // snapshot of the dialog's edited flame, so workspace edits after this
      // point don't affect the in-flight render. Progress + download surface in
      // the top-right ExportJobTracker; the workspace stays usable meanwhile.
      enqueueImageJob({
        name: previewDescriptor.metadata?.name?.trim() || 'flame',
        flame: deepClone(previewDescriptor),
        // What Recents files when the job finishes. The flame above carries
        // the audio overlay that was on the canvas, which is right for the
        // PNG and wrong for the shelf: cloned after the metadata commit
        // above, so the name the user typed in this dialog travels with it.
        authoredFlame: deepClone(flameDescriptor),
        quality: quality(),
        dimensions,
        palette: selectedPalette(),
        blendFlame: getBlendFlame?.(),
        blendWeight: getBlendWeight?.() ?? 0,
        embedFlame: embedFlame(),
        embedAnimation: embedAnimation() && hasAnimation,
        condenseHidden: condenseHidden(),
        tracks: timeline?.tracks() ?? [],
        config: timeline?.config() ?? defaultTimelineConfig(),
        audio: getAudioMapping?.(),
        session: snapshotExportSession(sessionForExport()),
      })
    }

    function handleRenderAnimation() {
      // Space plays the timeline behind the open dialog.
      pausePlayback(timeline)
      // Sync only changed metadata through semantic workspace commands.
      commitChangedExportMetadata(
        flameDescriptor.metadata,
        previewDescriptor.metadata,
        setMetadata,
      )
      const dimensions = computeExportDimensions(
        resolution(),
        aspect(),
        viewportAspect,
      )
      const sessionSnapshot = snapshotExportSession(sessionForExport())

      // Offscreen: enqueue a background job (workspace stays usable). Renders the
      // RAW workspace flame; the job applies the timeline per frame.
      //
      // The document, deliberately - unlike the still image above. The runner
      // is handed the audio buffer and the mappings and settles them onto its
      // own per-frame clone (ExportJobs/OffscreenAnimationRender.tsx), so a
      // flame that already carried one frame's overlay would have it baked
      // under every frame the video renders.
      if (animationOffscreen()) {
        enqueueAnimationJob({
          name: previewDescriptor.metadata?.name?.trim() || 'flame',
          flame: deepClone(flameDescriptor),
          quality: animationQuality(),
          dimensions,
          fps: animFps(),
          frameStart: frameStart(),
          frameEnd: frameEnd(),
          playCount: playCount(),
          codec: codec(),
          embedMetadata: embedMetadata(),
          palette: selectedPalette(),
          blendFlame: getBlendFlame?.(),
          blendWeight: getBlendWeight?.() ?? 0,
          tracks: timeline?.tracks() ?? [],
          config: timeline?.config() ?? defaultTimelineConfig(),
          session: sessionSnapshot,
          audioBuffer: getAudioBuffer?.(),
          audioMapping: getAudioMapping?.().mappings,
          ...motionBlurSettings(motionBlurSamples()),
        })
        return
      }

      // Main-canvas path (default, unchanged).
      if (!startAnimationExport) return
      // Apply the opt-in before the export locks canvas interaction.
      setCameraDuringExportEnabled(cameraDuringExport())
      const audioBuf = getAudioBuffer?.()
      const exportConfig: AnimationExportConfig = {
        quality: animationQuality(),
        width: dimensions.width,
        height: dimensions.height,
        fps: animFps(),
        frameStart: frameStart(),
        frameEnd: frameEnd(),
        playCount: playCount(),
        codec: codec(),
        embedMetadata: embedMetadata(),
        session: sessionSnapshot,
        audioBuffer: audioBuf,
        audioMapping: getAudioMapping?.().mappings,
        ...motionBlurSettings(motionBlurSamples()),
      }
      // The canvas will be obtained from the Flam3 component in App.tsx
      // For now, we pass config and the factory calls startAnimationExport
      startAnimationExport(exportConfig, document.createElement('canvas'))
    }

    setExportModalIsOpen(true)
    await requestModal({
      class: ui.container,
      content: ({ respond }) => (
        <RenderDialog
          resolution={resolution()}
          aspect={aspect()}
          viewportAspect={viewportAspect}
          quality={quality()}
          embedFlame={embedFlame()}
          hasSession={lastFinishedSession() !== undefined}
          embedSteps={embedStepsInExports()}
          onEmbedStepsChange={setEmbedStepsInExports}
          embedAnimation={embedAnimation()}
          condenseHidden={condenseHidden()}
          hasAnimation={hasAnimation}
          canRenderVideo={canRenderVideo}
          tracks={tracks}
          config={config}
          previewFrame={previewFrame()}
          onSyncFrame={syncPreviewToCurrentFrame}
          previewDescriptor={previewDescriptor}
          setPreviewDescriptor={
            setPreviewDescriptor as (...args: unknown[]) => void
          }
          selectedPalette={selectedPalette}
          blendFlame={() => getBlendFlame?.()}
          blendWeight={() => getBlendWeight?.() ?? 0}
          onResolutionChange={setResolution}
          onAspectChange={setAspect}
          onQualityChange={setQuality}
          onEmbedFlameChange={setEmbedFlame}
          onEmbedAnimationChange={setEmbedAnimation}
          onCondenseHiddenChange={setCondenseHidden}
          onCancel={() => {
            respond()
          }}
          onExport={() => {
            handleExport()
            respond()
          }}
          exportTab={exportTab()}
          onExportTabChange={setExportTab}
          animationQuality={animationQuality()}
          onAnimationQualityChange={setAnimationQuality}
          frameStart={frameStart()}
          onFrameStartChange={range.setFrameStart}
          frameEnd={frameEnd()}
          onFrameEndChange={range.setFrameEnd}
          animFps={animFps()}
          onAnimFpsChange={range.changeAnimFps}
          playCount={playCount()}
          onPlayCountChange={range.setPlayCount}
          codec={codec()}
          onCodecChange={setCodec}
          embedMetadata={embedMetadata()}
          onEmbedMetadataChange={setEmbedMetadata}
          cameraDuringExport={cameraDuringExport()}
          onCameraDuringExportChange={setCameraDuringExport}
          motionBlurSamples={motionBlurSamples()}
          onMotionBlurSamplesChange={setMotionBlurSamples}
          animationOffscreen={animationOffscreen()}
          onAnimationOffscreenChange={setAnimationOffscreen}
          onRenderAnimation={() => {
            handleRenderAnimation()
            respond()
          }}
          soundTrack={getAudioBuffer?.()}
          soundName={getAudioTrackName?.()}
        />
      ),
    })
    setExportModalIsOpen(false)
  }

  return { showExportPngDialog, quickExport, exportModalIsOpen }
}
