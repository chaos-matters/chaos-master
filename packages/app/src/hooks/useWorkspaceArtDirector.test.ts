/**
 * Load Candidate writes a Director candidate into the user's document, so it
 * writes only a flame the schema accepts. director_propose validates what an
 * agent sends; this is the second gate, for a state set any other way. It goes
 * through the workspace's whole-document load with an origin of its own, so a
 * running take records the candidate's flame as a step.
 */
import { createRoot } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { snapshotOrigin } from '@/recorder/snapshotOrigin'
import { deepClone } from '@/utils/clone'
import { createTestFlame } from '@/webmcp/testUtils'
import { useWorkspaceArtDirector } from './useWorkspaceArtDirector'

// The overlay renders previews through WebGPU; Load Candidate needs neither.
vi.mock('@/components/Modal/ModalContext', () => ({
  useRequestModal: () => () => Promise.resolve(),
}))
vi.mock('@/components/DirectorOverlay', () => ({
  DirectorOverlay: () => null,
}))

let dispose: (() => void) | undefined

function mountDirector() {
  const loadFlame = vi.fn()
  const showToast = vi.fn()
  const director = createRoot((d) => {
    dispose = d
    return useWorkspaceArtDirector({
      flameDescriptor: createTestFlame(),
      loadFlame,
      showToast,
    })
  })
  return { director, loadFlame, showToast }
}

afterEach(() => {
  dispose?.()
  dispose = undefined
})

describe('useWorkspaceArtDirector Load Candidate', () => {
  it('loads a candidate as the schema reads it, named for the take', () => {
    const { director, loadFlame } = mountDirector()
    const flame = createTestFlame()
    director.setDirectorState({
      sessionId: 's',
      generation: 1,
      candidates: [
        { flame: createTestFlame(), fitness: 0.4 },
        { flame, fitness: 0.5 },
      ],
    })

    director.selectCandidate(1)

    expect(loadFlame.mock.calls).toEqual([
      [
        tryValidateFlame(deepClone(flame)),
        snapshotOrigin('flame.director', 'Candidate 2'),
      ],
    ])
    expect(director.directorState()?.lastFeedback?.selectedIndex).toBe(1)
  })

  it('leaves the document alone for a candidate the schema rejects', () => {
    const { director, loadFlame, showToast } = mountDirector()
    const hostile = createTestFlame()
    hostile.renderSettings.skipIters = 1_000_000_000
    director.setDirectorState({
      sessionId: 's',
      generation: 1,
      candidates: [{ flame: hostile, fitness: 0.5 }],
    })

    director.selectCandidate(0)

    expect(loadFlame).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith(
      'Art Director: Candidate 1 is not a flame the editor can open.',
    )
    expect(director.directorState()?.lastFeedback).toBeUndefined()
  })
})
