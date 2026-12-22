import { createEffect, createMemo, createSignal, onCleanup, Show, Suspense, } from 'solid-js'
import { vec2f, vec4f } from 'typegpu/data'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_POINT_COUNT } from '@/defaults'
import { Flam3 } from '@/flame/Flam3'
import { condenseFlameDescriptor } from '@/flame/schema/flameSchema'
import { AutoCanvas } from '@/lib/AutoCanvas'
import { Root } from '@/lib/Root'
import { WheelZoomCamera2D } from '@/lib/WheelZoomCamera2D'
import { WheelZoomCamera3D } from '@/lib/WheelZoomCamera3D'
import { downloadBlob } from '@/utils/blob'
import { exportJobs, hasPendingExportJobs, jobExists, setImageJobProgress, setJobError, setJobFinalizing, setJobResult, setJobStatus, } from '@/utils/exportJobs'
import { addFlameDataToPng } from '@/utils/flameInPng'
import { compressJsonQueryParam } from '@/utils/jsonQueryParam'
import { MAX_RECENT_FLAMES, saveRecentFlame } from '@/utils/recentFlames'
import ui from './ExportJobHost.module.css'
import { OffscreenAnimationRender } from './OffscreenAnimationRender'
import type { Vec3 } from 'wgpu-matrix'
import type { ExportImageType } from '@/flame/exportImageType'
import type { ImageJob, ImageJobSpec } from '@/utils/exportJobs'
import type { RecentWriteOutcome } from '@/utils/recentFlames'

/**
 * Renders the current image export job OFFSCREEN, at its exact dimensions, in a
 * dedicated WebGPU Root so the main workspace renderer keeps running and the app
 * stays usable. Jobs render one at a time (the first queued/rendering job);
 * capturing one lets the next mount. See utils/exportJobs.ts + ExportJobTracker.
 */
export function ExportJobHost() {
  // The first job that still needs rendering. Stays referentially stable across
  // progress updates (it only reads `.status`), so the keyed <Show> below does
  // NOT remount the renderer mid-render — only when the job actually changes.
  const current = createMemo(() =>
    exportJobs().find((j) => j.status === 'queued' || j.status === 'rendering'),
  )

  createEffect(() => {
    const job = current()
    if (job && job.status === 'queued') {
      setJobStatus(job.id, 'rendering')
    }
  })

  // Warn before leaving if exports are still rendering or finished-but-not-yet
  // downloaded — the results live only in memory and would be lost on reload.
  const beforeUnload = (e: BeforeUnloadEvent) => {
    // preventDefault() is the modern way to trigger the browser's "leave site?"
    // prompt (the legacy event.returnValue is deprecated).
    if (hasPendingExportJobs()) {
      e.preventDefault()
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  onCleanup(() => {
    window.removeEventListener('beforeunload', beforeUnload)
  })

  return (
    <div class={ui.host} aria-hidden="true">
      {/* A job reads its GPU device as a resource. Without a boundary of its
          own that suspends the workspace's, which takes every panel off the
          page and puts it back: scroll positions, focus and open menus go. */}
      <Suspense>
        <Show when={current()} keyed>
          {(job) =>
            job.type === 'animation' ? (
              <OffscreenAnimationRender job={job} />
            ) : (
              <OffscreenRender job={job} />
            )
          }
        </Show>
      </Suspense>
    </div>
  )
}

/**
 * File a finished image export in Recents, the way every other write there
 * keeps a flame: with its animation and the audio wiring it was exported
 * under. Not forced: at the cap this declines rather than dropping the oldest
 * kept flame for a flame the user exported rather than saved
 * (utils/recentFlames.ts). `authoredFlame`, never `job.flame`: the rendered
 * one carries the audio overlay that was on the canvas when Export was
 * pressed, and filing that would make one frame of a track the flame the user
 * comes back to.
 */
export function saveImageJobToRecents(job: ImageJobSpec): RecentWriteOutcome {
  return saveRecentFlame(job.authoredFlame, {
    tracks: job.tracks,
    config: job.config,
    audio: job.audio,
  })
}

function OffscreenRender(props: { job: ImageJob }) {
  const { job } = props
  const { showToast } = useToast()
  const is3D = (job.flame.renderSettings.dimensions ?? 2) === 3

  const cam = job.flame.renderSettings.camera
  const safeZoom =
    Number.isFinite(cam?.zoom) && (cam?.zoom ?? 0) > 0 ? cam.zoom : 1
  const safeX = Number.isFinite(cam?.position?.[0]) ? cam.position[0] : 0
  const safeY = Number.isFinite(cam?.position?.[1]) ? cam.position[1] : 0
  const zoom = createSignal(safeZoom)
  const position = createSignal(vec2f(safeX, safeY))

  const c3d = job.flame.renderSettings.camera3D ?? {
    theta: 0,
    phi: Math.PI / 2,
    radius: 5,
    target: [0, 0, 0] as [number, number, number],
    fov: 60,
    roll: 0,
  }
  const safeTheta = Number.isFinite(c3d.theta) ? c3d.theta : 0
  const safePhi = Number.isFinite(c3d.phi) ? c3d.phi : Math.PI / 2
  const safeRadius =
    Number.isFinite(c3d.radius) && c3d.radius > 0 ? c3d.radius : 5
  const safeTarget = new Float32Array([
    Number.isFinite(c3d.target?.[0]) ? c3d.target[0] : 0,
    Number.isFinite(c3d.target?.[1]) ? c3d.target[1] : 0,
    Number.isFinite(c3d.target?.[2]) ? c3d.target[2] : 0,
  ])
  const safeFov = Number.isFinite(c3d.fov) && c3d.fov > 0 ? c3d.fov : 60
  const safeRoll =
    typeof c3d.roll === 'number' && Number.isFinite(c3d.roll) ? c3d.roll : 0
  const theta = createSignal(safeTheta)
  const phi = createSignal(safePhi)
  const radius = createSignal(safeRadius)
  const target = createSignal<Vec3>(safeTarget)
  const fov = createSignal(safeFov)
  const roll = createSignal(safeRoll)

  let limitAccessor: () => number = () => 0
  let accumulated = 0
  let captured = false
  let lastProgressMs = 0

  async function finalize(canvas: HTMLCanvasElement) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png', 1)
    })
    if (!blob) {
      setJobError(job.id, 'Failed to capture the rendered image')
      return
    }
    let bytes = new Uint8Array(await blob.arrayBuffer())
    if (job.embedFlame) {
      const flame = job.condenseHidden
        ? condenseFlameDescriptor(job.flame)
        : job.flame
      const payload =
        job.embedAnimation && job.tracks.length > 0
          ? { flame, animation: { tracks: job.tracks, config: job.config } }
          : flame
      const encoded = await compressJsonQueryParam(payload)
      // The session snapshotted at enqueue time rides along in a second chunk,
      // so a dropped PNG can offer to replay how it was made (M5). Same
      // condition as the flame itself: with no flame chunk there is nothing for
      // a replay to start from.
      const encodedSteps = job.session
        ? await compressJsonQueryParam(job.session)
        : undefined
      bytes = new Uint8Array(
        await addFlameDataToPng(encoded, bytes, encodedSteps).arrayBuffer(),
      )
    }
    // Declining costs nothing WHEN the PNG carries the flame, because the
    // file is then a copy of it - which is exactly the condition above, and
    // with "Embed flame" off it does not hold. That export writes a plain
    // image, so the refused entry was the only record this flame ever had,
    // and saying nothing loses it without a trace.
    const stored = saveImageJobToRecents(job)
    if (stored === 'full' && !job.embedFlame) {
      showToast(
        `Recents is full (${MAX_RECENT_FLAMES} flames), so this flame was not added to it - and the PNG carries no flame data. Delete one in Library, or use Save for Later.`,
        12000,
      )
    }
    // The user may have cancelled (job removed) while we were encoding.
    if (!jobExists(job.id)) return
    const png = new Blob([bytes], { type: 'image/png' })
    setJobResult(job.id, {
      blobUrl: URL.createObjectURL(png),
      width: job.dimensions.width,
      height: job.dimensions.height,
    })
    downloadBlob(png, `${job.name?.trim() || 'flame'}.png`)
  }

  const handleExport: ExportImageType = (canvas, info) => {
    if (captured) return
    // Throttle store writes — the export loop ticks every few ms; re-rendering
    // the tracker that often would compete with the render itself.
    const now = globalThis.performance.now()
    if (now - lastProgressMs >= 100) {
      lastProgressMs = now
      setImageJobProgress(job.id, accumulated, limitAccessor())
    }
    // Capture once the final color-graded image is on the canvas (quality
    // reached), or immediately on a "Stop & Export" request.
    if (!props.job.forceExport && info?.finalImageReady !== true) return
    captured = true
    setJobFinalizing(job.id)
    void (async () => {
      try {
        if (info?.fence) {
          await info.fence
        }
        await finalize(canvas)
      } catch (err: unknown) {
        setJobError(job.id, err instanceof Error ? err.message : String(err))
      }
    })()
  }

  return (
    <Root adapterOptions={{ powerPreference: 'high-performance' }}>
      <AutoCanvas fixedResolution={job.dimensions} alphaMode="opaque">
        <Show
          when={is3D}
          fallback={
            <WheelZoomCamera2D
              zoom={zoom}
              position={position}
              rotation={() => cam.rotation ?? 0}
              interactive={() => false}
            >
              <Flam3
                quality={job.quality}
                pointCountPerBatch={DEFAULT_POINT_COUNT}
                adaptiveFilterEnabled={true}
                animationEnabled={false}
                exportDriver
                flameDescriptor={job.flame}
                blendFlame={job.blendFlame}
                blendWeight={job.blendWeight}
                renderInterval={0}
                edgeFadeColor={vec4f(0)}
                palette={() => job.palette}
                onExportImage={handleExport}
                onAccumulatedPointCount={(c) => {
                  accumulated = c
                }}
                setQualityPointCountLimit={(fn) => {
                  limitAccessor = fn
                }}
              />
            </WheelZoomCamera2D>
          }
        >
          <WheelZoomCamera3D
            theta={theta}
            phi={phi}
            radius={radius}
            target={target}
            fov={fov}
            roll={roll}
            interactive={() => false}
          >
            <Flam3
              quality={job.quality}
              pointCountPerBatch={DEFAULT_POINT_COUNT}
              adaptiveFilterEnabled={true}
              animationEnabled={false}
              exportDriver
              flameDescriptor={job.flame}
              blendFlame={job.blendFlame}
              blendWeight={job.blendWeight}
              renderInterval={0}
              edgeFadeColor={vec4f(0)}
              palette={() => job.palette}
              onExportImage={handleExport}
              onAccumulatedPointCount={(c) => {
                accumulated = c
              }}
              setQualityPointCountLimit={(fn) => {
                limitAccessor = fn
              }}
            />
          </WheelZoomCamera3D>
        </Show>
      </AutoCanvas>
    </Root>
  )
}
