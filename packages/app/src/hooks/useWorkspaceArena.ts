import { createEffect, createSignal, on, onCleanup, untrack } from 'solid-js'
import { setArenaShowing } from '@/arcade/editorCover'
import { mutateFlame } from '@/flame/randomize'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { calculateGroundedStats } from '@/flame/stats'
import { MAX_ORIGIN_DETAIL_CHARS, snapshotOrigin, } from '@/recorder/snapshotOrigin'
import { deepClone } from '@/utils/clone'
import { calculateFlameStats } from '@/webmcp/tools/scoreFlame'
import type { Accessor, Setter } from 'solid-js'
import type { ArenaFighterStats } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { SnapshotOrigin } from '@/recorder/snapshotOrigin'

type Fighter = ArenaFighterStats | null

export interface UseWorkspaceArenaParams {
  flameDescriptor: FlameDescriptor
  showSidebar: Accessor<boolean>
  setShowSidebar: Setter<boolean>
  showTimeline: Accessor<boolean>
  setShowTimeline: Setter<boolean>
  /** The workspace's whole-document load (`executeFlameLoad`): one undo
   *  entry, and one step in a running take that carries the flame. */
  loadFlame: (flame: FlameDescriptor, origin: SnapshotOrigin) => void
  showToast: (message: string) => void
}

export function useWorkspaceArena(params: UseWorkspaceArenaParams) {
  const {
    flameDescriptor,
    showSidebar,
    setShowSidebar,
    showTimeline,
    setShowTimeline,
    loadFlame,
    showToast,
  } = params

  const [showArena, setShowArena] = createSignal(false)
  // Mirrored for code outside the workspace that must not cover the Arena's
  // own top bar, such as the auto-save question (arcade/editorCover.ts).
  createEffect(() => {
    setArenaShowing(showArena())
  })
  onCleanup(() => setArenaShowing(false))
  const [arenaP1Stats, writeArenaP1Stats] =
    createSignal<ArenaFighterStats | null>(null)
  // A player 1 written while the Arena is closed is a fighter chosen for the
  // next open: open_arena seats the agent's fighters and then opens. That open
  // keeps it; every other open seats the editor's flame, so a fighter left
  // from an earlier clash never stands in for what the user is editing.
  let p1ChosenForOpen = false
  const setArenaP1Stats = ((value: Fighter | ((prev: Fighter) => Fighter)) => {
    if (!untrack(showArena)) p1ChosenForOpen = true
    return writeArenaP1Stats(value)
  }) as Setter<Fighter>
  const [arenaP2Stats, setArenaP2Stats] =
    createSignal<ArenaFighterStats | null>(null)
  const [arenaCommentary, setArenaCommentary] = createSignal<string | null>(
    null,
  )
  const [arenaEventBanner, setArenaEventBanner] = createSignal<string | null>(
    null,
  )
  const [arenaStance, setArenaStance] = createSignal<string>('balanced')

  let preArenaSidebar = true
  let preArenaTimeline = false

  createEffect(
    on(
      showArena,
      (isOpen) => {
        if (isOpen) {
          preArenaSidebar = showSidebar()
          preArenaTimeline = showTimeline()
          setShowSidebar(false)
          setShowTimeline(false)
        } else {
          setShowSidebar(preArenaSidebar)
          setShowTimeline(preArenaTimeline)
        }
      },
      { defer: true },
    ),
  )

  let isArenaModalOpen = false

  function openFlameClashUI() {
    if (isArenaModalOpen) return
    isArenaModalOpen = true
    const current = deepClone(flameDescriptor)
    if (!p1ChosenForOpen) {
      const p1Stats = calculateFlameStats(current)
      const p1Grounded = calculateGroundedStats(current)
      writeArenaP1Stats({
        name: current.metadata?.name || 'Cyan Guardian',
        type: p1Stats.type,
        school: p1Grounded.school,
        powerLevel: p1Grounded.powerLevel,
        flame: current,
        groundedStats: p1Grounded,
        metrics: p1Stats.metrics,
      })
    }
    p1ChosenForOpen = false

    const p2 = arenaP2Stats()
    if (!p2) {
      const opponent = mutateFlame(
        current,
        {
          strength: 0.45,
          minTransforms: 2,
          maxTransforms: 6,
          minVariations: 1,
          maxVariations: 3,
          allowedVariations: [],
          dimensions: current.renderSettings.dimensions ?? 2,
        },
        {
          mutateAffine: true,
          affineMode: 'smart',
          mutateVariations: 'all',
          mutateColors: true,
        },
      )
      const p2Stats = calculateFlameStats(opponent)
      const p2Grounded = calculateGroundedStats(opponent)
      setArenaP2Stats({
        name: 'Crimson Nemesis',
        type: p2Stats.type,
        school: p2Grounded.school,
        powerLevel: p2Grounded.powerLevel,
        flame: opponent,
        groundedStats: p2Grounded,
        metrics: p2Stats.metrics,
      })
    }
    setShowArena(true)
    isArenaModalOpen = true
  }

  createEffect(() => {
    if (!showArena()) {
      isArenaModalOpen = false
    }
  })

  createEffect(() => {
    if (showArena() && !isArenaModalOpen) {
      openFlameClashUI()
    }
  })

  /**
   * Load a fighter into the editor, as Load Candidate loads an Art Director
   * candidate: only a flame the schema accepts, since a fighter can come from
   * an agent (open_arena) and its skipIters is the renderer's loop bound.
   */
  const selectFighter = (player: 1 | 2) => {
    const fighter = player === 1 ? arenaP1Stats() : arenaP2Stats()
    if (!fighter?.flame) return
    const name = (fighter.name?.trim() || `Player ${player}`).slice(
      0,
      MAX_ORIGIN_DETAIL_CHARS,
    )
    const flame = tryValidateFlame(deepClone(fighter.flame))
    if (!flame) {
      showToast(`Arena: ${name} is not a flame the editor can open.`)
      return
    }
    loadFlame(flame, snapshotOrigin('flame.arena', name))
    showToast(`Arena: Loaded ${name} into editor.`)
  }

  return {
    showArena,
    setShowArena,
    arenaP1Stats,
    setArenaP1Stats,
    arenaP2Stats,
    setArenaP2Stats,
    arenaCommentary,
    setArenaCommentary,
    arenaEventBanner,
    setArenaEventBanner,
    arenaStance,
    setArenaStance,
    openFlameClashUI,
    selectFighter,
  }
}

export type WorkspaceArenaHandle = {
  showArena: Accessor<boolean>
  setShowArena: Setter<boolean>
  arenaP1Stats: Accessor<ArenaFighterStats | null>
  setArenaP1Stats: Setter<ArenaFighterStats | null>
  arenaP2Stats: Accessor<ArenaFighterStats | null>
  setArenaP2Stats: Setter<ArenaFighterStats | null>
  arenaCommentary: Accessor<string | null>
  setArenaCommentary: Setter<string | null>
  arenaEventBanner: Accessor<string | null>
  setArenaEventBanner: Setter<string | null>
  arenaStance: Accessor<string>
  setArenaStance: Setter<string>
  openFlameClashUI: () => void
  selectFighter: (player: 1 | 2) => void
}
