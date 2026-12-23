import { createEffect, createMemo, createSignal, For, onCleanup, Show, } from 'solid-js'
import { ChevronDown, Cross } from '@/icons'
import { IS_NATIVE } from '@/lib/platform'
import { isTouchLayout } from '@/stores/workspaceLayoutStore'
import { downloadBlob } from '@/utils/blob'
import { dismissJob, exportJobs, markJobDownloaded, requestJobForceExport, } from '@/utils/exportJobs'
import { formatEta } from '@/utils/formatEta'
import { formatPointCount } from '@/utils/formatPointCount'
import { ExportActions } from './ExportActions'
import ui from './ExportJobTracker.module.css'
import type { ExportJob } from '@/utils/exportJobs'

/**
 * Popup tracking background export jobs (see utils/exportJobs.ts +
 * ExportJobHost). Shows live progress + Stop/Cancel while rendering, and a
 * thumbnail + Download once a job finishes. Positioned top-right on desktop,
 * and top-left on touch/tablet layouts.
 */
export function ExportJobTracker() {
  const [collapsed, setCollapsed] = createSignal(false)
  const jobs = exportJobs
  let trackerRef: HTMLDivElement | undefined

  // The toast column occupies the same top corner. Publish this
  // popup's height so the toasts stack below it instead of covering the
  // collapse control and the first job's Download button. Measured rather
  // than hard-coded because the height depends on job count and collapse
  // state. Cleared whenever the tracker isn't showing.
  createEffect(() => {
    const visible = jobs().length > 0
    // Re-measure when the job list or collapse state changes.
    collapsed()
    const root = document.documentElement
    if (!visible) {
      root.style.removeProperty('--toast-stack-offset')
      return
    }
    // After layout: the ref is populated and sized by the time this runs.
    requestAnimationFrame(() => {
      if (!trackerRef) return
      root.style.setProperty(
        '--toast-stack-offset',
        `${trackerRef.offsetHeight + 8}px`,
      )
    })
  })

  onCleanup(() => {
    document.documentElement.style.removeProperty('--toast-stack-offset')
  })

  return (
    <Show when={jobs().length > 0}>
      <div
        class={ui.tracker}
        classList={{ [ui.trackerTouch as string]: isTouchLayout() }}
        ref={trackerRef}
      >
        <button
          type="button"
          class={ui.headerBar}
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed() ? 'Expand' : 'Collapse'}
        >
          <span class={ui.headerTitle}>Exports</span>
          <span class={ui.headerCount}>{jobs().length}</span>
          <span
            class={ui.chevron}
            classList={{ [ui.chevronUp as string]: collapsed() }}
          >
            <ChevronDown aria-hidden="true" />
          </span>
        </button>
        <Show when={!collapsed()}>
          <div class={ui.list}>
            <For each={jobs()}>{(job) => <JobCard job={job} />}</For>
          </div>
        </Show>
      </div>
    </Show>
  )
}

function JobCard(props: { job: ExportJob }) {
  const job = props.job

  const pct = createMemo(() => {
    if (job.status === 'done') return 100
    if (job.type === 'animation') {
      if (job.progress.phase === 'encoding') return 100
      const total = job.progress.totalFrames
      return total <= 0 ? 0 : Math.min(99.5, (job.progress.frame / total) * 100)
    }
    const target = job.progress.target
    if (target <= 0) return 0
    return Math.min(99.5, Math.max(0, (job.progress.current / target) * 100))
  })

  const stats = createMemo(() => {
    if (job.type === 'animation') {
      return job.progress.phase === 'encoding'
        ? 'Encoding video…'
        : `frame ${Math.min(job.progress.frame + 1, job.progress.totalFrames)} / ${job.progress.totalFrames}`
    }
    return `${formatPointCount(job.progress.current)} / ${formatPointCount(job.progress.target)} pts`
  })

  const eta = createMemo(() => {
    if (job.status !== 'rendering') return ''
    const elapsed = (globalThis.performance.now() - job.startedAt) / 1000
    if (job.type === 'animation') {
      const done = job.progress.frame
      if (job.progress.phase === 'encoding' || done <= 0) return ''
      const remaining = (job.progress.totalFrames - done) * (elapsed / done)
      return formatEta(remaining)
    }
    const speed = elapsed > 0 ? job.progress.current / elapsed : 0
    const remaining = job.progress.target - job.progress.current
    if (speed <= 0 || remaining <= 0) return ''
    return formatEta(remaining / speed)
  })

  // Per-frame point progress for animation, so a long single frame still shows
  // movement (mirrors the live render's points readout).
  const framePts = createMemo(() => {
    if (job.type !== 'animation' || job.status !== 'rendering') return null
    const { currentPoints, targetPoints, phase } = job.progress
    // Shown for the whole rendering phase (even at a frame boundary when the
    // counts momentarily reset to 0) so the line stays put instead of flickering
    // in and out between frames. Hidden only once during the final encode.
    if (phase !== 'rendering') return null
    return {
      current: currentPoints,
      target: targetPoints,
      pct:
        targetPoints > 0
          ? Math.min(100, (currentPoints / targetPoints) * 100)
          : 0,
    }
  })

  // Capturing the still / encoding the video after the render finishes. While
  // this runs the stop action is hidden (shown as "Finalizing…") so it can't be
  // clicked again and there's clear feedback that work is still happening.
  const isFinalizing = createMemo(
    () =>
      job.forceExport ||
      (job.type === 'animation'
        ? job.progress.phase === 'encoding'
        : !!job.finalizing),
  )

  const isAnim = job.type === 'animation'
  const is3D = (job.flame.renderSettings.dimensions ?? 2) === 3
  const fileName = () =>
    `${job.name?.trim() || 'flame'}.${isAnim ? 'mp4' : 'png'}`

  return (
    <div class={ui.card}>
      <div class={ui.cardHeader}>
        <span class={ui.cardName} title={job.name || 'Untitled'}>
          {job.name || 'Untitled'}
        </span>
        <button
          type="button"
          class={ui.dismiss}
          onClick={() => {
            dismissJob(job.id)
          }}
          title={job.status === 'rendering' ? 'Cancel and discard' : 'Dismiss'}
          aria-label="Dismiss"
        >
          <Cross aria-hidden="true" />
        </button>
      </div>

      <Show when={job.status === 'queued'}>
        <span class={ui.muted}>Queued…</span>
      </Show>

      <Show when={job.status === 'rendering'}>
        <div class={ui.stats}>
          <span>{stats()}</span>
          <span>{pct().toFixed(0)}%</span>
        </div>
        <Show when={framePts()}>
          {(fp) => (
            <div class={ui.subStats}>
              <span>
                {formatPointCount(fp().current)} /{' '}
                {formatPointCount(fp().target)} pts
              </span>
              <span>{fp().pct.toFixed(0)}% frame</span>
            </div>
          )}
        </Show>
        <div class={ui.track}>
          <div class={ui.fill} style={{ width: `${pct()}%` }} />
        </div>
        <div class={ui.footer}>
          <Show
            when={isFinalizing()}
            fallback={
              <>
                <span class={ui.eta}>{eta()}</span>
                <ExportActions
                  onStop={() => {
                    requestJobForceExport(job.id)
                  }}
                  stopLabel={isAnim ? 'Stop & Save' : 'Stop & Export'}
                  stopTitle={
                    isAnim
                      ? 'Stop and save the video with the frames rendered so far'
                      : 'Stop rendering and export at the current quality'
                  }
                  onCancel={() => {
                    dismissJob(job.id)
                  }}
                  cancelTitle="Cancel and discard this export"
                />
              </>
            }
          >
            <span class={ui.muted}>Finalizing…</span>
          </Show>
        </div>
      </Show>

      <Show when={job.status === 'done' && job.result} keyed>
        {(result) => (
          <div class={ui.doneRow}>
            <Show
              when={isAnim}
              fallback={
                <img class={ui.thumb} src={result.blobUrl} alt={job.name} />
              }
            >
              <video
                class={ui.thumb}
                src={result.blobUrl}
                poster={result.posterUrl}
                preload="metadata"
                muted
                playsinline
              />
            </Show>
            <div class={ui.doneInfo}>
              <div class={ui.metaLine}>
                <span class={ui.badge}>{is3D ? '3D' : '2D'}</span>
                <span class={ui.badge}>{isAnim ? 'MP4' : 'PNG'}</span>
                <span class={ui.muted}>
                  {result.width} &times; {result.height}
                  {isAnim ? '' : ' px'}
                  <Show when={isAnim && result.frames}>
                    {' · '}
                    {result.frames}f
                  </Show>
                  <Show when={result.soundless}>{' · No sound'}</Show>
                </span>
              </div>
              <a
                class={ui.download}
                href={result.blobUrl}
                download={fileName()}
                onClick={(event) => {
                  markJobDownloaded(job.id)
                  if (IS_NATIVE) {
                    // The WebView ignores `download`; the app saves the file.
                    event.preventDefault()
                    void fetch(result.blobUrl)
                      .then((response) => response.blob())
                      .then((blob) => {
                        downloadBlob(blob, fileName())
                      })
                      .catch((error: unknown) => {
                        console.error('Saving the export failed:', error)
                      })
                  }
                }}
              >
                Download
              </a>
            </div>
          </div>
        )}
      </Show>

      <Show when={job.status === 'error'}>
        <span class={ui.error}>{job.error ?? 'Export failed'}</span>
      </Show>
    </div>
  )
}
