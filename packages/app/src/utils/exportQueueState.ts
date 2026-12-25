export type ExportJobStatus = 'queued' | 'rendering' | 'done' | 'error'

/** One job, summarised small enough to sit in a tool result. */
export type ExportJobSummary = {
  id: string
  name: string
  type: 'image' | 'animation'
  status: ExportJobStatus
  /** 0..1 over the job's own work: frames for an animation, points for an
   *  image. 0 before the host has reported anything. */
  progress: number
  /** Animation only: frames a full render will encode, from the queued spec. */
  totalFrames?: number
}

/** What a finished job left behind, including how to recognise its file. */
export type FinishedExportJobSummary = ExportJobSummary & {
  width: number
  height: number
  /** Animation only: frames actually encoded (fewer after Stop & Save). */
  frames?: number
  /** True once the tracker's Download link has been used. */
  downloaded: boolean
}

/**
 * The export queue as a script sees it.
 *
 * A driver that queues a render has no window to look at: it needs to know
 * that something is still rendering, which job was the last one it queued, and
 * whether the finished file is the size and length it asked for. That is the
 * whole of this shape — `export.jobStatus` returns it verbatim.
 */
export type ExportQueueState = {
  total: number
  /** Queued plus rendering. */
  pending: number
  /** `hasPendingExportJobs()`: also true for a finished, undownloaded job. */
  hasPending: boolean
  /** The job the host is rendering right now, if any. */
  active?: ExportJobSummary
  /** The most recently enqueued job, whatever its status. */
  latest?: ExportJobSummary
  /** The most recent job that finished successfully. */
  lastFinished?: FinishedExportJobSummary
  /** The most recent failure, so a poller can stop instead of spinning. */
  error?: { id: string; name: string; message: string }
}
