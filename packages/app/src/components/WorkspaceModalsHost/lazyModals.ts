import { createSignal, lazy } from 'solid-js'
import { lazyWindow, windowReady } from '@/lib/lazyWindow'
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

export function createLazyShowBenchmark() {
  const instance = lazyWindow(
    'Benchmark',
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
    'Documentation',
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
    'Settings and more',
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
    'Custom Variation Editor',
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
    'Icon Generator',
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
    'Share Link',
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
    'Share to Discord',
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
    'Migration Toolbox',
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
    'Custom variations included',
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
    'Share custom variation',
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
    'Shared custom variation',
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

// Dialogs the workspace puts up itself, each inside a <Suspense>. It asks for
// the code first, through createDialogLoaders, so none of them can fail there.
const loadAncestryTree = () =>
  import('@/components/AncestryTreeModal/AncestryTreeModal')
const loadDiffView = () => import('@/components/DiffViewModal/DiffViewModal')
const loadPopulationSimulator = () =>
  import('@/components/PopulationSimulator/PopulationSimulator')

export const AncestryTreeModal = lazy(() =>
  loadAncestryTree().then((m) => ({ default: m.AncestryTreeModal })),
)
export const DiffViewModal = lazy(() =>
  loadDiffView().then((m) => ({ default: m.DiffViewModal })),
)
export const PopulationSimulator = lazy(() =>
  loadPopulationSimulator().then((m) => ({ default: m.PopulationSimulator })),
)

/** Each resolves to whether its dialog can be put up. */
export const createDialogLoaders = () => ({
  ancestryTree: windowReady('Ancestry Tree', loadAncestryTree),
  diffView: windowReady('Flame Diff', loadDiffView),
  populationSimulator: windowReady(
    'Population Simulator',
    loadPopulationSimulator,
  ),
})
