/**
 * What the editor does about a person's take when the page goes: the
 * question before leaving for a page of the app's own, and the save that
 * comes before the tab leaves.
 */
import '@/commands/builtins'
import { cleanup, render, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModalContext } from '@/components/Modal/ModalContext'
import { examples } from '@/flame/examples'
import { personTakeRunning, startPersonTake } from '@/recorder/personTake'
import { cancelSessionRecording, isSessionRecording } from '@/recorder/recorder'
import { closeTakeDraft } from '@/recorder/takeDraft'
import { openExplorer } from '@/routing/pageLinks'
import { deepClone } from '@/utils/clone'
import { useWorkspaceTake } from './useWorkspaceTake'
import type { RequestModalFn } from '@/components/Modal/ModalContext'

const { storeSessionMock } = vi.hoisted(() => ({
  storeSessionMock: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/utils/sessionsDB', () => ({
  storeSession: storeSessionMock,
  storeImportedSession: vi.fn(),
  loadStoredSessions: vi.fn().mockResolvedValue([]),
  deleteStoredSession: vi.fn().mockResolvedValue([]),
  renameStoredSession: vi.fn().mockResolvedValue([]),
  putTakeDraft: vi.fn().mockResolvedValue(undefined),
  putTakeDraftNow: vi.fn().mockResolvedValue(undefined),
  deleteTakeDraft: vi.fn().mockResolvedValue(undefined),
  takeDraftIds: vi.fn().mockResolvedValue([]),
  adoptTakeDraft: vi.fn().mockResolvedValue(undefined),
}))

/** The hook as the workspace mounts it. The leave question is answered with
 *  `setLeaveAnswer`'s value, yes until told otherwise. */
function mountTake() {
  const toast = vi.fn()
  const asked: string[] = []
  let leaveAnswer = true
  const requestModal = (() => {
    asked.push('leave')
    return Promise.resolve(leaveAnswer)
  }) as unknown as RequestModalFn

  function Host() {
    useWorkspaceTake({
      flameDescriptor: deepClone(examples.example1),
      showToast: toast,
      onLibraryChanged: () => {},
    })
    return null
  }
  render(() => (
    <ModalContext.Provider value={requestModal}>
      <Host />
    </ModalContext.Provider>
  ))
  return {
    toast,
    asked,
    setLeaveAnswer: (value: boolean) => {
      leaveAnswer = value
    },
  }
}

function startTake() {
  expect(
    startPersonTake({
      flame: deepClone(examples.example1),
      showToast: () => {},
    }),
  ).toBe(true)
}

beforeEach(() => {
  storeSessionMock.mockReset().mockResolvedValue([])
})

afterEach(async () => {
  cleanup()
  cancelSessionRecording()
  await closeTakeDraft()
  vi.unstubAllGlobals()
})

describe('leaving the editor for a page of its own', () => {
  it('asks while a take runs, and saves the take before it goes', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const { asked } = mountTake()
    startTake()
    openExplorer?.()
    await waitFor(() => {
      expect(assign).toHaveBeenCalledOnce()
    })
    expect(asked).toEqual(['leave'])
    expect(storeSessionMock).toHaveBeenCalledOnce()
    expect(isSessionRecording()).toBe(false)
  })

  it('keeps the take recording when the person stays', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const world = mountTake()
    world.setLeaveAnswer(false)
    startTake()
    openExplorer?.()
    await waitFor(() => {
      expect(world.asked).toEqual(['leave'])
    })
    await Promise.resolve()
    expect(assign).not.toHaveBeenCalled()
    expect(storeSessionMock).not.toHaveBeenCalled()
    expect(personTakeRunning()).toBe(true)
  })

  it('asks nothing with no take running', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const { asked } = mountTake()
    openExplorer?.()
    await waitFor(() => {
      expect(assign).toHaveBeenCalledOnce()
    })
    expect(asked).toEqual([])
  })
})
