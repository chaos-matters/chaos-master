import { createSignal, getOwner, lazy, runWithOwner } from 'solid-js'
import { useOptionalToast } from '@/contexts/ToastContext'
import { withStyles } from '@/lib/withStyles'
import type { createDiscordShareModal } from '@/components/DiscordShareModal/DiscordShareModal'
import type { SidebarLayoutMode } from '@/components/HelpModal/HelpModal'
import type { QuickPickerMode } from '@/components/QuickVariationPicker/QuickVariationPicker'
import type { Theme } from '@/contexts/ThemeContext'
import type { Palette } from '@/flame/colorMap'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { CustomVariationDef } from '@/flame/variations/custom'
import type { HardwareTier } from '@/utils/hardwareTier'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

/** What a click on a window that did not load says. */
export const WINDOW_NOT_LOADED_MESSAGE =
  'That window did not load. Check your connection, or reload the page.'

/**
 * One window's code, fetched on the first use and kept after that.
 *
 * The fetch can fail: the connection is gone, or a new release replaced the
 * files this page still asks for. The person who clicked is told, the caller
 * gets undefined (nothing opened), and the failed fetch is not kept, so the
 * next click tries again. A browser that remembers a failed module for the life
 * of the page (Chrome and Firefox before 155) needs the reload.
 */
function lazyWindow<M, T>(load: () => Promise<M>, create: (module: M) => T) {
  const owner = getOwner()
  const toast = useOptionalToast()
  const fetchWindow = withStyles(load)
  let kept: Promise<T> | undefined

  return async function instance(): Promise<T | undefined> {
    const loading = (kept ??= fetchWindow().then((module) =>
      runWithOwner(owner, () => create(module))!,
    ))
    try {
      return await loading
    } catch (err) {
      console.error('[modal] could not load the window', err)
      if (kept === loading) kept = undefined
      toast?.showToast(WINDOW_NOT_LOADED_MESSAGE, 8000)
      return undefined
    }
  }
}

export function createLazyShowBenchmark() {
  const instance = lazyWindow(
    () => import('@/components/BenchmarkModal/BenchmarkModal'),
    (m) => m.createShowBenchmark(),
  )

  return async function showBenchmark(options?: { autoStart?: boolean }) {
    const show = await instance()
    return show?.(options)
  }
}

export function createLazyShowDocumentation(opts: {
  hardwareTier: () => HardwareTier | null
}) {
  const instance = lazyWindow(
    () => import('@/components/DocumentationModal/DocumentationModal'),
    (m) => m.createShowDocumentation(opts),
  )

  return async function showDocumentation() {
    const show = await instance()
    return show?.()
  }
}

export function createLazyShowHelp(
  quickPickerMode: () => QuickPickerMode,
  onQuickPickerModeChange: (mode: QuickPickerMode) => void,
  sidebarLayoutMode: () => SidebarLayoutMode,
  onSidebarLayoutModeChange: (mode: SidebarLayoutMode) => void,
  isCompact: () => boolean,
  setCompact: (value: boolean) => void,
  theme: () => Theme,
  onThemeChange: (theme: Theme) => void,
  onInjectCrash: (() => void) | undefined,
  hardwareTier: () => HardwareTier | null,
  onHardwareTierChange: ((tier: HardwareTier) => void) | undefined,
  hapticsEnabled: () => boolean,
  onHapticsEnabledChange: (enabled: boolean) => void,
) {
  const instance = lazyWindow(
    () => import('@/components/HelpModal/HelpModal'),
    (m) =>
      m.createShowHelp(
        quickPickerMode,
        onQuickPickerModeChange,
        sidebarLayoutMode,
        onSidebarLayoutModeChange,
        isCompact,
        setCompact,
        theme,
        onThemeChange,
        onInjectCrash,
        hardwareTier,
        onHardwareTierChange,
        hapticsEnabled,
        onHapticsEnabledChange,
      ),
  )

  return async function showHelp() {
    const show = await instance()
    return show?.()
  }
}

export function createLazyShowCustomVariationEditor() {
  const [isOpen, setIsOpen] = createSignal(false)
  const instance = lazyWindow(
    () => import('@/components/CustomVariationEditor/CustomVariationEditor'),
    (m) => m.createShowCustomVariationEditor(),
  )

  return {
    customVariationEditorIsOpen: isOpen,
    showCustomVariationEditor: async (existingDef?: CustomVariationDef) => {
      setIsOpen(true)
      try {
        const editor = await instance()
        return await editor?.showCustomVariationEditor(existingDef)
      } finally {
        setIsOpen(false)
      }
    },
  }
}

export function createLazyLogoFaviconGenerator(
  flameDescriptor: FlameDescriptor,
  selectedPalette: () => Palette | undefined,
  loadIntoMainView: (flame: FlameDescriptor) => void,
) {
  const instance = lazyWindow(
    () => import('@/components/LogoFaviconGenerator/LogoFaviconGenerator'),
    (m) =>
      m.createLogoFaviconGenerator(
        flameDescriptor,
        selectedPalette,
        loadIntoMainView,
      ),
  )

  return {
    showLogoFaviconGenerator: async () => {
      const generator = await instance()
      return generator?.showLogoFaviconGenerator()
    },
  }
}

export function createLazyShareLinkModal(
  flameDescriptor: FlameDescriptor,
  getTracks: () => TimelineTrack[],
  getConfig: () => TimelineConfig,
  captureOgImage?: () => Promise<Blob | null>,
  /** Ends the gallery's hover preview, before the modal captures the canvas
   *  for the link's preview card. */
  endPreview?: () => void,
  /** The audio wiring the dialog offers to send along. */
  getAudioWiring?: () => AudioMapping,
) {
  const instance = lazyWindow(
    () => import('@/components/ShareLinkModal/ShareLinkModal'),
    (m) =>
      m.createShareLinkModal(
        flameDescriptor,
        getTracks,
        getConfig,
        captureOgImage,
        getAudioWiring,
      ),
  )

  return {
    showShareLinkModal: async () => {
      endPreview?.()
      const modal = await instance()
      return modal?.showShareLinkModal()
    },
  }
}

export function createLazyDiscordShareModal() {
  const instance = lazyWindow(
    () => import('@/components/DiscordShareModal/DiscordShareModal'),
    (m) => m.createDiscordShareModal(),
  )

  return {
    showDiscordShareModal: async (
      opts: Parameters<
        ReturnType<typeof createDiscordShareModal>['showDiscordShareModal']
      >[0],
    ) => {
      const modal = await instance()
      return modal?.showDiscordShareModal(opts)
    },
  }
}

export function createLazyMigrationModal(
  loadIntoMainView: (flame: FlameDescriptor) => void,
) {
  const instance = lazyWindow(
    () => import('@/components/Migration/Migration'),
    (m) => m.createMigrationModal(loadIntoMainView),
  )

  return {
    showMigrationModal: async (currentFlame: FlameDescriptor) => {
      const modal = await instance()
      return modal?.showMigrationModal(currentFlame)
    },
  }
}

export function createLazyImportVariationsModal() {
  const instance = lazyWindow(
    () => import('@/components/ImportVariationsModal/ImportVariationsModal'),
    (m) => m.createImportVariationsModal(),
  )

  return {
    showImportVariationsModal: async (
      imported: CustomVariationDef[],
      alreadyOwned: CustomVariationDef[] = [],
    ) => {
      const modal = await instance()
      return modal?.showImportVariationsModal(imported, alreadyOwned)
    },
  }
}

export function createLazyShareVariationLinkModal() {
  const instance = lazyWindow(
    () => import('@/components/ShareVariationModal/ShareVariationModal'),
    (m) => m.createShareVariationLinkModal(),
  )

  return {
    showShareVariationLinkModal: async (def: CustomVariationDef) => {
      const modal = await instance()
      return modal?.showShareVariationLinkModal(def)
    },
  }
}

export function createLazyShareVariationLoadModal() {
  const instance = lazyWindow(
    () => import('@/components/ShareVariationModal/ShareVariationModal'),
    (m) => m.createShareVariationLoadModal(),
  )

  return {
    showShareVariationLoadModal: async (
      def: CustomVariationDef,
      alreadyOwned: boolean,
    ) => {
      const modal = await instance()
      return modal?.showShareVariationLoadModal(def, alreadyOwned)
    },
  }
}

// Dialogs the workspace puts up itself, each inside a <Suspense>: a dialog's
// code loads the first time it opens.
export const AncestryTreeModal = lazy(() =>
  import('@/components/AncestryTreeModal/AncestryTreeModal').then((m) => ({
    default: m.AncestryTreeModal,
  })),
)
export const DiffViewModal = lazy(() =>
  import('@/components/DiffViewModal/DiffViewModal').then((m) => ({
    default: m.DiffViewModal,
  })),
)
export const PopulationSimulator = lazy(() =>
  import('@/components/PopulationSimulator/PopulationSimulator').then((m) => ({
    default: m.PopulationSimulator,
  })),
)
export const ConfirmDeleteVariationModal = lazy(() =>
  import('@/components/CustomVariationEditor/ConfirmDeleteVariationModal').then(
    (m) => ({
      default: m.ConfirmDeleteVariationModal,
    }),
  ),
)
export const ConfirmOverwriteRecentModal = lazy(() =>
  import('@/components/LoadFlameModal/ConfirmOverwriteRecentModal').then(
    (m) => ({
      default: m.ConfirmOverwriteRecentModal,
    }),
  ),
)
export const ConfirmDiscardUnsavedModal = lazy(() =>
  import('@/components/LoadFlameModal/ConfirmDiscardUnsavedModal').then(
    (m) => ({
      default: m.ConfirmDiscardUnsavedModal,
    }),
  ),
)
