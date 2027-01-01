import { createMemo, createResource, createSignal, For, onMount, Show, Suspense, } from 'solid-js'
import { vec2f, vec4f } from 'typegpu/data'
import { DEFAULT_POINT_COUNT } from '@/defaults'
import { examples } from '@/flame/examples'
import { Flam3 } from '@/flame/Flam3'
import { AutoCanvas } from '@/lib/AutoCanvas'
import { shareNative } from '@/lib/nativeSave'
import { IS_NATIVE } from '@/lib/platform'
import { Root } from '@/lib/Root'
import { getWebgpuComponents } from '@/lib/WebgpuAdapter'
import { WheelZoomCamera2D } from '@/lib/WheelZoomCamera2D'
import { downloadBlob } from '@/utils/blob'
import { createCopyFeedback } from '@/utils/createCopyFeedback'
import { getWebglRenderer } from '@/utils/deviceInfo'
import { formatBytes } from '@/utils/formatBytes'
import { GIT_SHA, VERSION } from '@/version'
import { useDialogTitle, useRequestModal } from '../Modal/ModalContext'
import ui from './BenchmarkModal.module.css'

const BENCHMARK_SECONDS = 10

// The native app shares the card instead: in a WebView the image clipboard
// write resolves on Android, but nothing reaches the system clipboard.
const COPY_IMAGE_LABEL = IS_NATIVE ? 'Share Image' : 'Copy Image'

// Selectable benchmark workloads of increasing per-point cost, so users can
// measure different regimes (light vs transform/variation-heavy flames).
const BENCHMARK_FLAMES = [
  {
    id: 'small',
    label: 'Small',
    meta: '2 transforms',
    flame: examples.example2,
  },
  {
    id: 'medium',
    label: 'Medium',
    meta: '4 transforms',
    flame: examples.example1,
  },
  {
    id: 'large',
    label: 'Large',
    meta: '6 tf · 14 var',
    flame: examples.benchmark,
  },
] as const

type BenchmarkFlameId = (typeof BENCHMARK_FLAMES)[number]['id']

function getAchievementBadge(bps: number): { label: string; cssClass: string } {
  if (bps >= 100) return { label: '100B+', cssClass: 'badgeCosmic' }
  if (bps >= 50) return { label: '50B+', cssClass: 'badgeMythic' }
  if (bps >= 10) return { label: '10B+', cssClass: 'badgeLegend' }
  if (bps >= 5) return { label: '5B+', cssClass: 'badgeUltra' }
  if (bps >= 3) return { label: '3B+', cssClass: 'badgeElite' }
  if (bps >= 1) return { label: '1B+', cssClass: 'badgePro' }
  return { label: 'SPARK', cssClass: 'badgeSpark' }
}

async function getGPUDeviceInformation() {
  const { adapter } = await getWebgpuComponents({
    powerPreference: 'high-performance',
  })
  const { info, limits } = adapter
  const heaps = info.memoryHeaps?.map((m) => m.size)

  return {
    description: info.description,
    vendor: info.vendor,
    architecture: info.architecture,
    // Fallback for browsers (Firefox) that return empty adapter.info.
    renderer: getWebglRenderer(),
    maxBufferSize: limits.maxBufferSize,
    heaps,
  }
}

function gatherBenchmarkLog(
  bps: number,
  totalPoints: number,
  gpuInfo?: Awaited<ReturnType<typeof getGPUDeviceInformation>>,
): string {
  const lines: string[] = []
  const { navigator: n } = globalThis

  lines.push('**Lumen Apeiron Benchmark**')
  lines.push(`Version  : ${VERSION}${GIT_SHA ? ` (${GIT_SHA})` : ''}`)

  if (gpuInfo) {
    const gpuName = gpuInfo.description || gpuInfo.renderer
    if (gpuName) lines.push(`GPU      : ${gpuName}`)
    if (gpuInfo.vendor) lines.push(`Vendor   : ${gpuInfo.vendor}`)
    if (gpuInfo.architecture) lines.push(`Arch     : ${gpuInfo.architecture}`)
    if (gpuInfo.heaps) {
      lines.push(
        `VRAM     : ${gpuInfo.heaps.map((s) => formatBytes(s)).join(' + ')}`,
      )
    }
  }

  if (n.hardwareConcurrency) {
    lines.push(`CPU      : ${n.hardwareConcurrency} cores`)
  }
  const deviceMemory = n.deviceMemory
  if (deviceMemory !== undefined) {
    lines.push(`RAM      : ~${deviceMemory} GB`)
  }
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  lines.push(`Platform : ${n.platform}`)
  lines.push(`MPS      : ${(bps * 1000).toFixed(1)}`)
  lines.push(`BPS      : ${bps.toFixed(3)}`)
  lines.push(`Points   : ${totalPoints.toLocaleString()}`)

  return lines.join('\n')
}

type BenchmarkState = 'idle' | 'running' | 'complete'

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: 'green' | 'blue',
) {
  ctx.font = '11px Inter, system-ui, sans-serif'
  const tw = ctx.measureText(text).width
  const pw = tw + 16
  const ph = 22

  if (color === 'green') {
    ctx.fillStyle = 'rgba(72,199,142,0.12)'
    ctx.strokeStyle = 'rgba(72,199,142,0.25)'
  } else {
    ctx.fillStyle = 'rgba(72,156,255,0.12)'
    ctx.strokeStyle = 'rgba(72,156,255,0.25)'
  }
  roundRect(ctx, x, y, pw, ph, 11)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = color === 'green' ? '#7fdfb8' : '#7fb8ff'
  ctx.fillText(text, x + 8, y + 15)
}

function drawAchievementBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  cssClass: string,
) {
  ctx.font = 'bold 10px Inter, system-ui, sans-serif'
  const tw = ctx.measureText(label).width
  const pw = tw + 16
  const ph = 22

  let grad: CanvasGradient
  switch (cssClass) {
    case 'badgeCosmic':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#00f5d4')
      grad.addColorStop(0.25, '#00bbf9')
      grad.addColorStop(0.5, '#9b5de5')
      grad.addColorStop(0.75, '#f15bb5')
      grad.addColorStop(1, '#fee440')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(155,93,229,0.6)'
      ctx.shadowBlur = 14
      break
    case 'badgeMythic':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#ff006e')
      grad.addColorStop(0.5, '#fb5607')
      grad.addColorStop(1, '#ffbe0b')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(255,0,110,0.5)'
      ctx.shadowBlur = 12
      break
    case 'badgeLegend':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#48cae4')
      grad.addColorStop(0.5, '#5e60ce')
      grad.addColorStop(1, '#7400b8')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(94,96,206,0.45)'
      ctx.shadowBlur = 10
      break
    case 'badgeUltra':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#c47fff')
      grad.addColorStop(0.35, '#ff7eb6')
      grad.addColorStop(0.65, '#f7c948')
      grad.addColorStop(1, '#7fdfb8')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(196,127,255,0.4)'
      ctx.shadowBlur = 8
      break
    case 'badgeElite':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#f7c948')
      grad.addColorStop(1, '#d4a832')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(247,201,72,0.35)'
      ctx.shadowBlur = 6
      break
    case 'badgePro':
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#7fb8ff')
      grad.addColorStop(1, '#5a8fd4')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(127,184,255,0.3)'
      ctx.shadowBlur = 5
      break
    default: // badgeSpark
      grad = ctx.createLinearGradient(x, y, x + pw, y + ph)
      grad.addColorStop(0, '#e8995e')
      grad.addColorStop(1, '#c47a3a')
      ctx.fillStyle = grad
      ctx.shadowColor = 'rgba(232,153,94,0.25)'
      ctx.shadowBlur = 4
      break
  }
  roundRect(ctx, x, y, pw, ph, 11)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0

  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, x + 8, y + 15)
}

function BenchmarkModal(props: { respond: () => void; autoStart?: boolean }) {
  const titleId = useDialogTitle()
  const [gpuDeviceInfo] = createResource(getGPUDeviceInformation)
  const [state, setState] = createSignal<BenchmarkState>('idle')
  const [totalPoints, setTotalPoints] = createSignal(0)
  const [liveBps, setLiveBps] = createSignal(0)
  const [progress, setProgress] = createSignal(0)
  const [finalBps, setFinalBps] = createSignal(0)
  const { copied, copy } = createCopyFeedback(1500)
  const { copied: imageCopied, copy: copyImage } = createCopyFeedback(1500)
  // Default to the standardized "large" benchmark flame (preserves prior
  // behavior and leaderboard comparability).
  const [selectedFlameId, setSelectedFlameId] =
    createSignal<BenchmarkFlameId>('large')
  const selectedFlame = () =>
    BENCHMARK_FLAMES.find((f) => f.id === selectedFlameId()) ??
    BENCHMARK_FLAMES[2]
  let startTime = 0
  let running = false

  function handleStart() {
    // Frame the chosen flame with its own camera before the canvas mounts.
    const cam = selectedFlame().flame.renderSettings.camera
    cameraPosition[1](vec2f(cam.position[0], cam.position[1]))
    cameraZoom[1](cam.zoom)
    setTotalPoints(0)
    setLiveBps(0)
    setProgress(0)
    setFinalBps(0)
    startTime = 0
    running = true
    setState('running')
  }

  // `?benchmark=auto` starts the run as soon as the dialog mounts. The elapsed
  // timer only begins on the first accumulated points (see handleAccumulatedPoints),
  // so starting before the GPU is warm doesn't skew the measurement.
  onMount(() => {
    if (props.autoStart) {
      handleStart()
    }
  })

  function handleCancel() {
    running = false
    setState('idle')
    startTime = 0
    setTotalPoints(0)
  }

  function handleAccumulatedPoints(count: number) {
    if (!running) return

    if (count === 0) return

    if (startTime === 0) {
      startTime = globalThis.performance.now()
    }

    const elapsed = (globalThis.performance.now() - startTime) / 1000
    setTotalPoints(count)
    setLiveBps(count / elapsed / 1e9)
    setProgress(Math.min((elapsed / BENCHMARK_SECONDS) * 100, 100))

    if (elapsed >= BENCHMARK_SECONDS) {
      running = false
      setFinalBps(count / elapsed / 1e9)
      setState('complete')
    }
  }

  function copyBenchmarkLog() {
    const text = gatherBenchmarkLog(finalBps(), totalPoints(), gpuDeviceInfo())
    void copy(text, { title: 'Copy this log' })
  }

  function drawCardBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    versionText: string,
  ): void {
    // Background
    const bgGrad = ctx.createLinearGradient(0, 0, width, height)
    bgGrad.addColorStop(0, '#0f0f1a')
    bgGrad.addColorStop(1, '#1a1025')
    ctx.fillStyle = bgGrad
    roundRect(ctx, 0, 0, width, height, 16)
    ctx.fill()

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.02)'
    ctx.lineWidth = 0.5
    for (let x = 0; x < width; x += 30) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
    for (let y = 0; y < height; y += 30) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }

    // Top accent line
    const accentGrad = ctx.createLinearGradient(0, 0, width, 0)
    accentGrad.addColorStop(0, '#ff6b35')
    accentGrad.addColorStop(0.5, '#f7c948')
    accentGrad.addColorStop(1, '#ff6b35')
    ctx.fillStyle = accentGrad
    roundRect(ctx, 20, 16, width - 40, 3, 2)
    ctx.fill()

    // Title
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 22px Inter, system-ui, sans-serif'
    ctx.fillText('Lumen Apeiron Benchmark', 28, 54)

    // Version pill
    ctx.font = '11px Inter, system-ui, sans-serif'
    const vw = ctx.measureText(versionText).width
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    roundRect(ctx, width - vw - 44, 36, vw + 16, 20, 10)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fillText(versionText, width - vw - 36, 50)
  }

  function drawCardDeviceInfo(
    ctx: CanvasRenderingContext2D,
    info: Awaited<ReturnType<typeof getGPUDeviceInformation>> | undefined,
  ): void {
    let y = 90
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.font = '10px Inter, system-ui, sans-serif'
    ctx.fillText('DEVICE', 28, y)
    y += 22

    const devices: { label: string; value: string; color: 'green' | 'blue' }[] =
      []
    const gpuName = info?.description || info?.renderer
    if (gpuName) devices.push({ label: 'GPU', value: gpuName, color: 'green' })
    if (info?.vendor)
      devices.push({ label: 'Vendor', value: info.vendor, color: 'blue' })
    if (info?.architecture)
      devices.push({ label: 'Arch', value: info.architecture, color: 'blue' })
    if (info?.heaps) {
      devices.push({
        label: 'VRAM',
        value: info.heaps.map((s: number) => formatBytes(s)).join(' + '),
        color: 'green',
      })
    }
    for (const d of devices) {
      drawPill(ctx, 28, y, d.value, d.color)
      y += 28
    }

    // CPU/RAM
    const sysParts: string[] = []
    if (globalThis.navigator.hardwareConcurrency) {
      sysParts.push(`${globalThis.navigator.hardwareConcurrency} CPU cores`)
    }
    const deviceMemory = globalThis.navigator.deviceMemory
    if (deviceMemory !== undefined) {
      sysParts.push(`~${deviceMemory} GB RAM`)
    }
    if (sysParts.length > 0) {
      drawPill(ctx, 28, y, sysParts.join('  ·  '), 'green')
    }
  }

  function formatPointsCompact(tp: number): string {
    if (tp >= 1e9) return `${(tp / 1e9).toFixed(2)}B`
    if (tp >= 1e6) return `${(tp / 1e6).toFixed(1)}M`
    return `${(tp / 1e3).toFixed(0)}K`
  }

  function drawCardResults(
    ctx: CanvasRenderingContext2D,
    rx: number,
    workload: { label: string; meta: string },
    mps: number,
    bps: number,
    tp: number,
    badge: { label: string; cssClass: string },
  ): void {
    let ry = 75
    drawPill(ctx, rx, ry, `${workload.label}  ·  ${workload.meta}`, 'blue')
    ry += 44

    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.font = '10px Inter, system-ui, sans-serif'
    ctx.fillText('MILLIONS / SECOND', rx, ry)
    ry += 44

    const mpsGrad = ctx.createLinearGradient(rx, ry - 32, rx + 100, ry + 8)
    mpsGrad.addColorStop(0, '#ff8a5e')
    mpsGrad.addColorStop(0.5, '#ff6b35')
    mpsGrad.addColorStop(1, '#e84428')
    ctx.fillStyle = mpsGrad
    ctx.font = 'bold 34px Inter, system-ui, sans-serif'
    ctx.fillText(mps.toFixed(1), rx, ry)
    ry += 36

    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.font = '12px Inter, system-ui, sans-serif'
    ctx.fillText(`${bps.toFixed(3)} B/s`, rx, ry)
    ry += 22

    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.font = '10px Inter, system-ui, sans-serif'
    ctx.fillText(`${formatPointsCompact(tp)} pts`, rx, ry)
    ry += 22

    drawAchievementBadge(ctx, rx, ry, badge.label, badge.cssClass)
  }

  function drawCardFooterAndBorder(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const platform = globalThis.navigator.platform || 'Unknown'
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.font = '10px Inter, system-ui, sans-serif'
    ctx.fillText(
      `${platform}  ·  ${new Date().toISOString().split('T')[0]}`,
      28,
      height - 24,
    )

    ctx.fillStyle = 'rgba(255,255,255,0.15)'
    ctx.fillText('lumenapeiron.com', width - 110, height - 24)

    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    roundRect(ctx, 0.5, 0.5, width - 1, height - 1, 16)
    ctx.stroke()
  }

  function renderBenchmarkCard(): HTMLCanvasElement {
    const W = 600
    const H = 320
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!

    const versionText = `v${VERSION}${GIT_SHA ? ` (${GIT_SHA})` : ''}`
    drawCardBackground(ctx, W, H, versionText)
    drawCardDeviceInfo(ctx, gpuDeviceInfo())
    drawCardResults(
      ctx,
      360,
      selectedFlame(),
      finalMps(),
      finalBps(),
      totalPoints(),
      achievementBadge(),
    )
    drawCardFooterAndBorder(ctx, W, H)

    return canvas
  }

  const benchmarkImageName = () =>
    `chaos-master-benchmark-${finalBps().toFixed(2)}Bps.png`

  function copyBenchmarkImage() {
    const canvas = renderBenchmarkCard()
    canvas.toBlob((blob) => {
      if (!blob) return
      if (IS_NATIVE) {
        void shareNative(blob, benchmarkImageName())
        return
      }
      // A refused image write claims nothing; Download is beside it.
      void copyImage(async () => {
        const item = new ClipboardItem({ 'image/png': blob })
        await globalThis.navigator.clipboard.write([item])
        return true
      })
    }, 'image/png')
  }

  // Clipboard image writes are unreliable on Safari/iOS and some apps won't let
  // you paste from the clipboard — a direct download always works.
  function downloadBenchmarkImage() {
    const canvas = renderBenchmarkCard()
    canvas.toBlob((blob) => {
      if (!blob) return
      downloadBlob(blob, benchmarkImageName())
    }, 'image/png')
  }

  const finalMps = createMemo(() => finalBps() * 1000)
  const achievementBadge = createMemo(() => getAchievementBadge(finalBps()))

  const cameraZoom = createSignal(1)
  const cameraPosition = createSignal(vec2f(0, 0))

  return (
    <>
      <div class={ui.heroSection}>
        <h1 id={titleId} class={ui.heroTitle}>
          Benchmark
        </h1>
        <button
          class={ui.closeBtn}
          onClick={() => {
            props.respond()
          }}
          title="Close"
        >
          <svg viewBox="0 0 24 24" width="14" height="14">
            <path
              fill="currentColor"
              d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"
            />
          </svg>
        </button>
      </div>

      <Show when={state() === 'idle'}>
        <div class={ui.stateSection}>
          <p class={ui.descText}>
            Run a standardized IFS fractal render for {BENCHMARK_SECONDS}{' '}
            seconds to measure your GPU's performance in Billions of Points Per
            Second (BPS). The result can be shared on Discord for leaderboard
            challenges.
          </p>
          <div class={ui.flamePills} role="group" aria-label="Benchmark flame">
            <For each={BENCHMARK_FLAMES}>
              {(f) => (
                <button
                  type="button"
                  class={ui.flamePill}
                  classList={{
                    [ui.flamePillActive as string]: selectedFlameId() === f.id,
                  }}
                  aria-pressed={selectedFlameId() === f.id}
                  onClick={() => setSelectedFlameId(f.id)}
                >
                  {f.label}
                  <span class={ui.flamePillMeta}>{f.meta}</span>
                </button>
              )}
            </For>
          </div>
          <button class={ui.runBtn} onClick={handleStart}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              width="16"
              height="16"
            >
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            Run Benchmark
          </button>
        </div>
      </Show>

      <Show when={state() === 'running'}>
        <div class={ui.runningSection}>
          <div class={ui.progressWrap}>
            <div class={ui.progressBar}>
              <div
                class={ui.progressFill}
                style={{ width: `${progress()}%` }}
              />
            </div>
            <div class={ui.progressStats}>
              <span class={ui.liveBps}>
                {(liveBps() * 1000).toFixed(1)} M/s
              </span>
              <span class={ui.progressPct}>{progress().toFixed(0)}%</span>
            </div>
          </div>
          <button class={ui.cancelBtn} onClick={handleCancel}>
            Cancel
          </button>
        </div>
        <div class={ui.previewCanvas}>
          <Root adapterOptions={{ powerPreference: 'high-performance' }}>
            <AutoCanvas
              // 1024² keeps the average bucket well under the per-bucket
              // saturation cap over the 10s unbounded run, so the benchmark
              // measures real throughput instead of inflating once hot buckets
              // stop taking atomic adds (only the extreme hot tail clamps). Also
              // closer to a real render resolution than 256².
              fixedResolution={{ width: 1024, height: 1024 }}
              alphaMode="opaque"
            >
              <WheelZoomCamera2D
                zoom={cameraZoom}
                position={cameraPosition}
                rotation={() =>
                  selectedFlame().flame.renderSettings.camera.rotation ?? 0
                }
                interactive={() => false}
              >
                <Flam3
                  quality={0.999}
                  pointCountPerBatch={DEFAULT_POINT_COUNT}
                  adaptiveFilterEnabled={false}
                  animationEnabled={false}
                  flameDescriptor={selectedFlame().flame}
                  renderInterval={0}
                  disableQualityLimit={true}
                  edgeFadeColor={vec4f(0)}
                  palette={() => undefined}
                  outputAlpha={false}
                  onAccumulatedPointCount={handleAccumulatedPoints}
                />
              </WheelZoomCamera2D>
            </AutoCanvas>
          </Root>
        </div>
      </Show>

      <Show when={state() === 'complete'}>
        <div class={ui.completeSection}>
          <div class={ui.workloadBadge}>
            <span>{selectedFlame().label}</span>
            <span class={ui.workloadBadgeMeta}>{selectedFlame().meta}</span>
          </div>
          <div class={ui.resultCard}>
            <div class={ui.resultGrid}>
              <div class={ui.resultRow}>
                <div class={ui.resultNumber}>{finalMps().toFixed(1)}</div>
                <div class={ui.resultLabel}>Millions of Points / Second</div>
              </div>
              <div class={ui.resultRow}>
                <div class={ui.resultNumber}>
                  {finalBps().toFixed(3)}
                  <span class={ui.resultUnit}> B/s</span>
                </div>
                <Show when={achievementBadge()} keyed>
                  {(badge) => (
                    <span
                      class={ui.achievementBadge}
                      classList={{ [ui[badge.cssClass]!]: true }}
                    >
                      {badge.label}
                    </span>
                  )}
                </Show>
              </div>
              <div class={ui.resultRow}>
                <div class={ui.resultNumber}>
                  {totalPoints().toLocaleString()}
                  <span class={ui.resultUnit}> pts</span>
                </div>
                <div class={ui.resultLabel}>
                  Total Points in {BENCHMARK_SECONDS}s
                </div>
              </div>
            </div>
          </div>
        </div>
      </Show>

      <div class={ui.deviceHeader}>
        <h2 class={ui.sectionTitle}>Device Info</h2>
      </div>
      <div class={ui.deviceSection}>
        <Suspense
          fallback={<span class={ui.deviceLoading}>Querying GPU...</span>}
        >
          <Show when={gpuDeviceInfo()} keyed>
            {(deviceInfo) => {
              const rows: {
                label: string
                value: string
                color: 'green' | 'blue'
              }[] = []
              const deviceName = deviceInfo.description || deviceInfo.renderer
              if (deviceName) {
                rows.push({
                  label: 'Device',
                  value: deviceName,
                  color: 'green',
                })
              }
              if (deviceInfo.vendor !== '')
                rows.push({
                  label: 'Vendor',
                  value: deviceInfo.vendor,
                  color: 'blue',
                })
              if (deviceInfo.architecture !== '') {
                rows.push({
                  label: 'Architecture',
                  value: deviceInfo.architecture,
                  color: 'blue',
                })
              }
              if (deviceInfo.heaps) {
                rows.push({
                  label: 'VRAM',
                  value: deviceInfo.heaps
                    .map((size) => formatBytes(size))
                    .join(' + '),
                  color: 'green',
                })
              }
              return (
                <div class={ui.deviceGrid}>
                  {rows.map((row) => (
                    <>
                      <span class={ui.deviceLabel}>{row.label}</span>
                      <span class={ui.deviceValue}>
                        <span
                          class={ui.devicePill}
                          classList={{
                            [ui.devicePillBlue!]: row.color === 'blue',
                          }}
                        >
                          {row.value}
                        </span>
                      </span>
                    </>
                  ))}
                </div>
              )
            }}
          </Show>
        </Suspense>
      </div>

      <Show when={state() === 'complete'}>
        <div class={ui.footer}>
          <button
            class={ui.copyBtn}
            classList={{ [ui.copyBtnCopied!]: copied() }}
            onClick={copyBenchmarkLog}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
              {copied() ? (
                <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z" />
              ) : (
                <path d="M4 2a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1v-1H4V3h7v2h1V3a1 1 0 0 0-1-1H4zm3 4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1H7zm0 1h7v7H7V7z" />
              )}
            </svg>
            {copied() ? 'Copied!' : 'Copy Log'}
          </button>
          <button
            class={ui.copyBtn}
            classList={{ [ui.copyBtnCopied!]: imageCopied() }}
            onClick={copyBenchmarkImage}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
              {imageCopied() ? (
                <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z" />
              ) : (
                <>
                  <path d="M1 2.5a.5.5 0 0 1 .5-.5h13a.5.5 0 0 1 .5.5v11a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-11zm1 8.8 2.8-2.8a.5.5 0 0 1 .7 0l2 2 2.8-2.3a.5.5 0 0 1 .6 0L14 11V3H2v8.3z" />
                  <circle cx="4.5" cy="5.5" r="1.2" />
                </>
              )}
            </svg>
            {imageCopied() ? 'Copied!' : COPY_IMAGE_LABEL}
          </button>
          <button
            class={ui.copyBtn}
            onClick={downloadBenchmarkImage}
            title="Download the benchmark image as a PNG"
          >
            <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
              <path d="M8 1a.75.75 0 0 1 .75.75v6.69l2.22-2.22a.75.75 0 1 1 1.06 1.06l-3.5 3.5a.75.75 0 0 1-1.06 0l-3.5-3.5a.75.75 0 0 1 1.06-1.06l2.22 2.22V1.75A.75.75 0 0 1 8 1z" />
              <path d="M2.5 10.5a.75.75 0 0 1 .75.75V13h9.5v-1.75a.75.75 0 0 1 1.5 0v2.5a.75.75 0 0 1-.75.75h-11a.75.75 0 0 1-.75-.75v-2.5a.75.75 0 0 1 .75-.75z" />
            </svg>
            Download
          </button>
        </div>
        <div class={ui.caveatSection}>
          Share your result in the #benchmarks channel on Discord. Scores
          measured across different GPUs and browsers are not directly
          comparable — this is for fun!
        </div>
      </Show>
    </>
  )
}

export function createShowBenchmark() {
  const requestModal = useRequestModal()
  return async function showBenchmark(options?: { autoStart?: boolean }) {
    await requestModal({
      class: ui.benchmarkModal,
      content: ({ respond }) => (
        <BenchmarkModal respond={respond} autoStart={options?.autoStart} />
      ),
    })
  }
}
