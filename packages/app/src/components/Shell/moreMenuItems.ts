import { Book, Bookmark, DeepZoom, Download, GaugeMax, Globe, Info, Menu, Share, SidebarPanel, Stopwatch, Zap, } from '@/icons'
import { setActiveTab } from '@/lib/activeTab'
import type { Component } from 'solid-js'

/**
 * The one More list. Every surface that offers More renders it - the editor's
 * top bar, the phone's shell bar, the tablet's navigation rail - so an item
 * added here shows up wherever More is offered. An item whose handler is
 * absent is not offered: the host decides what this device can do (the
 * Benchmark Lab and the deep-zoom explorer are pages of their own and web
 * only, the desktop layout is not a native option).
 *
 * The Arcade is the exception, and defaults. It is reachable from every touch
 * surface and is the one destination this phase does not put in the bar, so
 * three hosts were restating the same one-line handler - and the rail, which
 * did not, was a dead end on a landscape tablet.
 *
 * So the list is never empty, and no surface guards against an empty More:
 * `buildMoreMenu({})` is the Arcade alone, which is exactly what the bar over
 * Home offers and its only way in.
 *
 * The names are the props `TouchHUDProps` already carries, so a surface can
 * pass its own props straight in.
 */
export interface MoreMenuHandlers {
  /** The user's own save: the one write allowed to replace a flame they
   *  kept, because it asks first. First in the list because the notice a
   *  launch shows when Recents could not take a restored flame tells the
   *  user to make it, and on a touch layout there was nothing to tap. */
  onSaveForLater?: () => void
  onOpenExportModal?: () => void
  onShare?: () => void
  onOpenDrawer?: () => void
  onOpenArcade?: () => void
  onOpenDocs?: () => void
  onOpenBenchmark?: () => void
  onOpenBenchmarkLab?: () => void
  onOpenExplorer?: () => void
  onOpenFlameAtlas?: () => void
  onOpenSettings?: () => void
  onDesktopLayout?: () => void
  /**
   * The recorder's row, read each time the list is built because it follows
   * the take: Record, Stop and save, or Show and Hide recorder
   * (hooks/useWorkspaceTake.tsx). Undefined, or returning undefined, offers
   * nothing.
   */
  recorderItem?: () => MoreMenuItem | undefined
}

export interface MoreMenuItem {
  readonly label: string
  readonly Icon: Component<{ class?: string }>
  readonly run: () => void
}

export function buildMoreMenu(
  handlers: MoreMenuHandlers,
): readonly MoreMenuItem[] {
  const { onOpenDrawer } = handlers
  const table: readonly {
    label: string
    Icon: Component<{ class?: string }>
    run: (() => void) | undefined
  }[] = [
    { label: 'Save for later', Icon: Bookmark, run: handlers.onSaveForLater },
    {
      label: 'Export options',
      Icon: Download,
      run: handlers.onOpenExportModal,
    },
    { label: 'Share link', Icon: Share, run: handlers.onShare },
    {
      label: 'Advanced tools',
      Icon: SidebarPanel,
      // The drawer is part of the editor's layout: opened from Home or the
      // Arcade hub, beside the tablet's rail, it would lie behind the page.
      run:
        onOpenDrawer &&
        (() => {
          setActiveTab('workspace')
          onOpenDrawer()
        }),
    },
    {
      label: 'Lumen Arcade',
      Icon: Zap,
      run:
        handlers.onOpenArcade ??
        (() => {
          setActiveTab('arcade')
        }),
    },
    { label: 'Documentation', Icon: Book, run: handlers.onOpenDocs },
    {
      label: 'Quick GPU benchmark',
      // Its own icon: it shared the Zap with the Arcade two rows up.
      Icon: Stopwatch,
      run: handlers.onOpenBenchmark,
    },
    {
      label: 'Benchmark Lab',
      Icon: GaugeMax,
      run: handlers.onOpenBenchmarkLab,
    },
    { label: 'Deep zoom', Icon: DeepZoom, run: handlers.onOpenExplorer },
    { label: 'Flame atlas', Icon: Globe, run: handlers.onOpenFlameAtlas },
    { label: 'Settings and more', Icon: Info, run: handlers.onOpenSettings },
    { label: 'Desktop layout', Icon: Menu, run: handlers.onDesktopLayout },
  ]
  const items = table.filter(
    (item): item is MoreMenuItem => item.run !== undefined,
  )
  // Right after Save for later, which keeps its first place: the one row a
  // take adds is where the eye goes next.
  const recorder = handlers.recorderItem?.()
  if (recorder === undefined) return items
  const at = handlers.onSaveForLater === undefined ? 0 : 1
  return [...items.slice(0, at), recorder, ...items.slice(at)]
}
