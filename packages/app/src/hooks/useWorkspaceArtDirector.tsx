import { createEffect, createSignal, Suspense } from 'solid-js'
import { createDirectorSessionId } from '@/arcade/tasteStore'
import { DirectorOverlay } from '@/components/DirectorOverlay'
import { useRequestModal } from '@/components/Modal/ModalContext'
import { scoreFlame as evaluateFlameFitness } from '@/flame/fitness'
import { mutateFlame } from '@/flame/randomize'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { snapshotOrigin } from '@/recorder/snapshotOrigin'
import { deepClone } from '@/utils/clone'
import type { Accessor, Setter } from 'solid-js'
import type { DirectorState } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { SnapshotOrigin } from '@/recorder/snapshotOrigin'
import type { HardwareTier } from '@/utils/hardwareTier'

export interface UseWorkspaceArtDirectorParams {
  flameDescriptor: FlameDescriptor
  /** The workspace's whole-document load (`executeFlameLoad`): one undo
   *  entry, and one step in a running take that carries the flame. */
  loadFlame: (flame: FlameDescriptor, origin: SnapshotOrigin) => void
  showToast: (message: string) => void
  hardwareTier?: (() => HardwareTier | null | undefined) | HardwareTier | null
}

export function useWorkspaceArtDirector(params: UseWorkspaceArtDirectorParams) {
  const { flameDescriptor, loadFlame, showToast, hardwareTier } = params

  const [directorOpen, setDirectorOpen] = createSignal(false)
  const [directorState, setDirectorState] = createSignal<DirectorState | null>(
    null,
  )
  const requestModal = useRequestModal()

  const selectCandidate = (index: number) => {
    const s = directorState()
    if (s && s.candidates[index]?.flame) {
      // The document takes only a flame the editor could have loaded itself:
      // a candidate reaches the state from an agent, and its skipIters is the
      // renderer's loop bound.
      const candidateFlame = tryValidateFlame(
        deepClone(s.candidates[index].flame),
      )
      if (!candidateFlame) {
        showToast(
          `Art Director: Candidate ${index + 1} is not a flame the editor can open.`,
        )
        return
      }
      loadFlame(
        candidateFlame,
        snapshotOrigin('flame.director', `Candidate ${index + 1}`),
      )
      setDirectorState({
        ...s,
        lastFeedback: {
          ...s.lastFeedback,
          selectedIndex: index,
          candidates: s.candidates.map((c, i) => ({
            index: i,
            reaction: c.reaction ?? null,
            tags: c.tags ?? [],
            rationale: c.rationale,
          })),
        },
      })
      showToast(`Art Director: Loaded candidate ${index + 1} into workspace.`)
    }
  }

  let isDirectorModalOpen = false

  function openArtDirectorUI() {
    if (isDirectorModalOpen) return
    isDirectorModalOpen = true
    const s = directorState()
    if (!s || s.candidates.length === 0) {
      const current = deepClone(flameDescriptor)
      const presets = ['Subtle', 'Moderate', 'Chaotic', 'Structural'] as const
      const candidates = presets.map((_, i) => {
        const mutated = mutateFlame(
          current,
          {
            strength: 0.2 + i * 0.1,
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
            mutateVariations: 'modify',
            mutateColors: true,
          },
        )
        return {
          fitness: evaluateFlameFitness(mutated).composite,
          flame: mutated,
        }
      })
      setDirectorState({
        sessionId: createDirectorSessionId(),
        generation: 1,
        candidates,
      })
    }
    setDirectorOpen(true)
    void requestModal({
      content: ({ respond }) => (
        <Suspense>
          <DirectorOverlay
            director={{
              open: directorOpen,
              setOpen: setDirectorOpen,
              state: directorState,
              setState: setDirectorState,
              selectCandidate,
            }}
            hardwareTier={
              typeof hardwareTier === 'function' ? hardwareTier() : hardwareTier
            }
            respond={() => {
              isDirectorModalOpen = false
              setDirectorOpen(false)
              respond()
            }}
          />
        </Suspense>
      ),
    }).finally(() => {
      isDirectorModalOpen = false
      setDirectorOpen(false)
    })
  }

  createEffect(() => {
    if (directorOpen() && !isDirectorModalOpen) {
      openArtDirectorUI()
    }
  })

  return {
    directorOpen,
    setDirectorOpen,
    directorState,
    setDirectorState,
    selectCandidate,
    openArtDirectorUI,
  }
}

export type WorkspaceArtDirectorHandle = {
  directorOpen: Accessor<boolean>
  setDirectorOpen: Setter<boolean>
  directorState: Accessor<DirectorState | null>
  setDirectorState: Setter<DirectorState | null>
  selectCandidate: (index: number) => void
  openArtDirectorUI: () => void
}
