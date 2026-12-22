// Owns the object URLs of a preview's snapshot: each one lives until its image has loaded or failed, and the shown one until it is replaced or the preview goes away.

/**
 * A preview turns its finished canvas into a blob and shows it through an
 * object URL, as the tile's CSS background. That URL has two owners in turn:
 * the load that decodes it, and then the tile that shows it. Revoking it from
 * the effect that made the blob was wrong both ways: when the effect re-ran
 * while the image was still loading, the load failed with
 * ERR_FILE_NOT_FOUND, and when it re-ran after the snapshot was shown, it
 * revoked the URL the background still pointed at.
 *
 * So the URL is revoked by whoever holds it last: by the load when it fails
 * or is no longer wanted, and otherwise by `clear`, the next snapshot, or
 * `dispose`. A URL the page has been given is revoked RETIRE_AFTER_MS later
 * rather than at once. The background's own fetch cannot be observed, and a
 * tile that unmounted 4ms after its snapshot appeared still had that fetch in
 * flight: revoked in the same task, it failed with ERR_FILE_NOT_FOUND
 * (measured in the timeline-fit scenario, a production build in Chrome).
 */
export type SnapshotUrls = {
  /**
   * Decode the blob and show it once it has loaded. The returned function
   * withdraws the request: the image is not shown, and its URL is revoked as
   * soon as the load settles.
   */
  load: (blob: Blob) => () => void
  /** Stop showing the snapshot and retire its URL. */
  clear: () => void
  /** Withdraw every pending load and clear the snapshot, for good. */
  dispose: () => void
}

/** How long a URL the page was shown outlives its last use. */
export const RETIRE_AFTER_MS = 1000

function retire(url: string): void {
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, RETIRE_AFTER_MS)
}

export function createSnapshotUrls(
  show: (url: string | undefined) => void,
): SnapshotUrls {
  let shown: string | undefined
  let disposed = false
  const pending = new Set<() => void>()

  function replace(url: string | undefined): void {
    const previous = shown
    shown = url
    show(url)
    if (previous !== undefined) retire(previous)
  }

  function load(blob: Blob): () => void {
    if (disposed) return () => {}
    const url = URL.createObjectURL(blob)
    let wanted = true
    const withdraw = (): void => {
      wanted = false
      pending.delete(withdraw)
    }
    pending.add(withdraw)

    const image = new Image()
    image.onload = () => {
      pending.delete(withdraw)
      if (wanted) replace(url)
      else URL.revokeObjectURL(url)
    }
    image.onerror = () => {
      pending.delete(withdraw)
      URL.revokeObjectURL(url)
    }
    image.src = url
    return withdraw
  }

  return {
    load,
    clear: () => {
      replace(undefined)
    },
    dispose: () => {
      disposed = true
      for (const withdraw of [...pending]) withdraw()
      // The preview is going away with its element, so nothing to re-show.
      if (shown !== undefined) retire(shown)
      shown = undefined
    },
  }
}
