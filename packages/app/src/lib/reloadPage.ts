/**
 * "Reload page", for a window whose code the page can no longer get.
 *
 * A reload takes the open flame with it, so the flame goes into Recents first,
 * as an entry of its own: no older one is written over and none gives way. If
 * that can't be done, or nobody would answer the reload, the page stays.
 */
import type { FlushOutcome } from '@/lib/documentLoad'

/** Why the page stayed: nothing answers, Recents is full, or the device
 *  refused to store the flame. */
export type ReloadStopped = 'offline' | 'full' | 'refused'

type KeepOpenFlame = () => { outcome: FlushOutcome; name: string }
let keepOpenFlame: KeepOpenFlame | undefined

/** The open editor's way to keep its flame. @returns the end of it. */
export function keepFlameOnReload(keep: KeepOpenFlame): () => void {
  keepOpenFlame = keep
  return () => {
    if (keepOpenFlame === keep) keepOpenFlame = undefined
  }
}

/** Whether the app still answers, so a reload would not end on the browser's
 *  own offline page. `navigator.onLine` says yes on any network at all. */
export function appAnswers(): Promise<boolean> {
  return fetch(window.location.pathname, {
    method: 'HEAD',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  }).then(
    (response) => response.status < 500,
    () => false,
  )
}

const KEPT_KEY = 'chaos-master-reload-kept-flame'

/** Keeps the flame and reloads, or says why it did not. */
export async function reloadPage(
  reload = () => {
    window.location.reload()
  },
): Promise<ReloadStopped | undefined> {
  if (!(await appAnswers())) return 'offline'
  let kept: ReturnType<KeepOpenFlame> | undefined
  try {
    kept = keepOpenFlame?.()
  } catch (err) {
    console.error('[reload] could not keep the flame', err)
    return 'refused'
  }
  if (kept?.outcome === 'full' || kept?.outcome === 'refused') {
    return kept.outcome
  }
  if (kept?.outcome === 'saved') {
    try {
      sessionStorage.setItem(KEPT_KEY, kept.name)
    } catch {
      // Only the line after the reload is lost; the flame is in Recents.
    }
  }
  reload()
}

/**
 * What the page says after a reload that put the edited flame into Recents:
 * one line, or none. Once, so the tab's next reload does not say it again.
 */
export function takeKeptNotice(): string[] {
  try {
    const name = sessionStorage.getItem(KEPT_KEY)
    sessionStorage.removeItem(KEPT_KEY)
    return name === null ? [] : [`Your edited flame "${name}" is in Recents.`]
  } catch {
    return []
  }
}
