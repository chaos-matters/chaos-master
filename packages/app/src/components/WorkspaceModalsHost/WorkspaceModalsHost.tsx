import { createEffect, createMemo, createSignal, lazy, Show, Suspense, } from 'solid-js'
import { endDuelOnLoadFailure } from '@/arcade/duelActions'
import { PilotOverlay } from '@/components/Arcade/PilotOverlay'
import { SoftwareVersion } from '@/components/SoftwareVersion/SoftwareVersion'
import { SpotlightTour } from '@/components/SpotlightTour/SpotlightTour'
import { windowReady } from '@/lib/lazyWindow'
import { withStyles } from '@/lib/withStyles'
import type { Accessor, Signal } from 'solid-js'
import type { v2f } from 'typegpu/data'
import type { CommandContext } from '@/commands/types'
import type { TourContext } from '@/components/SpotlightTour/tourTypes'
import type { ReplayFocusPreparationHandler } from '@/recorder/focusPreparation'
import type { Seat3DCamera } from '@/seats/seat'
import type { TouchLayoutPreference } from '@/stores/workspaceLayoutStore'
import type { HardwareTier } from '@/utils/hardwareTier'
import type { RenderedFlame } from '@/utils/renderedFlame'

const loadDuelStage = withStyles(() => import('@/components/Duel/DuelStage'))
const DuelStage = lazy(() =>
  loadDuelStage().then((m) => ({ default: m.DuelStage })),
)

const loadArena = () => import('@/components/ArenaOverlay')
const ArenaOverlay = lazy(() =>
  loadArena().then((m) => ({ default: m.ArenaOverlay })),
)

export interface WorkspaceModalsHostProps {
  tourContext: TourContext
  cmdContext: CommandContext
  prepareReplayFocus: ReplayFocusPreparationHandler
  showBenchmark: () => void
  showDocs: () => void
  showHelp: () => void
  devCrashTest: Accessor<boolean>
  duelShowing: Accessor<boolean>
  playerFlame: RenderedFlame
  playerZoom: Signal<number>
  playerPosition: Signal<v2f>
  playerCamera3D: Seat3DCamera
  quality: number
  adaptiveFilter: boolean
  stochasticFilter: boolean
  sidebarWidthRem: Accessor<number>
  showArena: Accessor<boolean>
  arena: NonNullable<CommandContext['arena']>
  hardwareTier?: HardwareTier | null
  onCloseArena: () => void
  setTouchLayoutPreference?: (pref: TouchLayoutPreference) => void
  /** True on every touch layout: each one already carries this list in its
   *  own More menu (Shell/moreMenuItems.ts). See SoftwareVersion. */
  hideVersionTrigger?: () => boolean
  onPickGallery?: () => void
}

export function WorkspaceModalsHost(props: WorkspaceModalsHostProps) {
  // Both put themselves over the editor from a state the workspace holds, so
  // it is that state that ends when their code does not come.
  const [arenaLoaded, setArenaLoaded] = createSignal(false)
  const arenaReady = windowReady('Flame Clash Arena', loadArena)
  createEffect(() => {
    if (!props.showArena()) return
    void arenaReady().then((loaded) => {
      if (loaded) setArenaLoaded(true)
      else props.onCloseArena()
    })
  })
  // The duel has no dialog for this: an agent holds the screen.
  const [duelLoaded, setDuelLoaded] = createSignal(false)
  // Once per duel, not once per phase of it: the state behind this changes
  // while it shows, and each run asks for the code again.
  const duelShowing = createMemo(() => props.duelShowing())
  createEffect(() => {
    if (!duelShowing()) return
    loadDuelStage().then(
      () => setDuelLoaded(true),
      (err: unknown) => endDuelOnLoadFailure(props.cmdContext, err),
    )
  })

  return (
    <>
      <SpotlightTour tourContext={props.tourContext} />
      <SoftwareVersion
        showBenchmark={props.showBenchmark}
        showDocs={props.showDocs}
        showHelp={props.showHelp}
        setTouchLayoutPreference={props.setTouchLayoutPreference}
        hideTrigger={props.hideVersionTrigger}
        onPickGallery={props.onPickGallery}
      />
      <Show when={props.devCrashTest()}>
        {(() => {
          throw new Error('[DEV] Injected crash from About panel')
        })()}
      </Show>

      <PilotOverlay
        ctx={props.cmdContext}
        onPrepareFocus={props.prepareReplayFocus}
      />

      <Show when={duelShowing() && duelLoaded()}>
        <Suspense>
          <DuelStage
            ctx={props.cmdContext}
            playerFlame={props.playerFlame}
            playerZoom={props.playerZoom}
            playerPosition={props.playerPosition}
            playerCamera3D={props.playerCamera3D}
            quality={props.quality}
            adaptiveFilter={props.adaptiveFilter}
            stochasticFilter={props.stochasticFilter}
            sidebarWidthRem={props.sidebarWidthRem}
          />
        </Suspense>
      </Show>

      <Show when={props.showArena() && arenaLoaded()}>
        <Suspense>
          <ArenaOverlay
            arena={props.arena}
            hardwareTier={props.hardwareTier}
            onClose={props.onCloseArena}
          />
        </Suspense>
      </Show>
    </>
  )
}
