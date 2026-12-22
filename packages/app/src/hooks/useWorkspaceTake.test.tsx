/**
 * Where the recorder lives outside the desktop dock, and what the editor does
 * about a take when the page goes: the More menu's Record and Stop on the
 * phone rail, Show and Hide recorder on the tablet deck, nothing while an
 * agent's take runs, the question before leaving for a page of the app's own,
 * the tablet's dock, and Stop over Home and the Arcade.
 */
import '@/commands/builtins'
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi, } from 'vitest'
import { installLeaveSitePrompt } from '@/arcade/leaveSitePrompt'
import { resetPilot, startPilot } from '@/arcade/pilot'
import { ModalContext } from '@/components/Modal/ModalContext'
import { deckRecorderVisible, recorderVisible, setDeckRecorderVisible, setRecorderVisible, } from '@/components/SessionRecorder/recorderUi'
import { TakeRunningChip } from '@/components/SessionRecorder/TakeRunningChip'
import { DeckRecorder } from '@/components/SessionRecorder/WorkspaceRecorderDock'
import { buildMoreMenu } from '@/components/Shell/moreMenuItems'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { setGlideRuntime } from '@/flame/glide/runtime'
import { activeTab, setActiveTab } from '@/lib/activeTab'
import { personTakeRunning } from '@/recorder/personTake'
import { cancelSessionRecording, isSessionRecording, startSessionRecording, } from '@/recorder/recorder'
import { closeTakeDraft } from '@/recorder/takeDraft'
import { openExplorer } from '@/routing/pageLinks'
import { setTouchLayoutPreference } from '@/stores/workspaceLayoutStore'
import { deepClone } from '@/utils/clone'
import { useWorkspaceTake } from './useWorkspaceTake'
import type { RequestModalFn } from '@/components/Modal/ModalContext'
import type { WorkspaceRecorderBinding } from '@/components/SessionRecorder/WorkspaceRecorderDock'
import type { GlideRuntime } from '@/flame/glide/runtime'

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

function resizeTo(width: number, height: number) {
  window.innerWidth = width
  window.innerHeight = height
  window.dispatchEvent(new Event('resize'))
}

/** The hook as the workspace mounts it. The leave question is answered with
 *  `setLeaveAnswer`'s value, yes until told otherwise. */
function mountTake() {
  const toast = vi.fn()
  const pause = vi.fn()
  const asked: string[] = []
  let leaveAnswer = true
  const requestModal = (() => {
    asked.push('leave')
    return Promise.resolve(leaveAnswer)
  }) as unknown as RequestModalFn
  let take!: ReturnType<typeof useWorkspaceTake>

  function Host() {
    take = useWorkspaceTake({
      flameDescriptor: deepClone(examples.example1),
      startExtras: () => ({}),
      timeline: { isPlaying: () => true, pause },
      blocked: () => false,
      showToast: toast,
      onLibraryChanged: () => {},
      openReplaySession: () => {},
    })
    return null
  }
  render(() => (
    <ModalContext.Provider value={requestModal}>
      <Host />
    </ModalContext.Provider>
  ))
  return {
    take: () => take,
    toast,
    pause,
    asked,
    setLeaveAnswer: (value: boolean) => {
      leaveAnswer = value
    },
  }
}

const labels = (take: ReturnType<typeof useWorkspaceTake>) =>
  buildMoreMenu({ recorderItem: take.recorderItem }).map((item) => item.label)

beforeEach(() => {
  storeSessionMock.mockReset().mockResolvedValue([])
  setDeckRecorderVisible(false)
  setRecorderVisible(true)
})

afterEach(async () => {
  cleanup()
  cancelSessionRecording()
  await closeTakeDraft()
  resetPilot()
  setActiveTab('workspace')
  resizeTo(1024, 768)
  vi.unstubAllGlobals()
})

describe('the More menu on the phone rail', () => {
  beforeEach(() => {
    resizeTo(412, 915)
  })

  it('offers Record, then Stop and save while the take runs', async () => {
    const { take, toast, pause } = mountTake()
    expect(labels(take())).toEqual(['Record', 'Lumen Arcade'])

    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    expect(personTakeRunning()).toBe(true)
    // The same start as the dock's: wall-clock playback freezes.
    expect(pause).toHaveBeenCalledOnce()
    expect(toast).toHaveBeenCalledWith('Recording started', 2500)
    expect(labels(take())).toEqual(['Stop and save', 'Lumen Arcade'])

    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    await waitFor(() => {
      expect(storeSessionMock).toHaveBeenCalledOnce()
    })
    expect(isSessionRecording()).toBe(false)
    expect(labels(take())).toEqual(['Record', 'Lumen Arcade'])
  })

  it('offers nothing while an agent takes the recorder', () => {
    const { take } = mountTake()
    startPilot({
      mode: 'cinema',
      title: 'Animating your flame',
      stepBudget: 25,
      allowed: ['timeline.'],
      qualityRankAtStart: 1,
      seatId: 'player',
      lock: 'screen',
    })
    expect(labels(take())).toEqual(['Lumen Arcade'])
  })

  it('does not offer Stop for a take that did not start from Record', () => {
    const { take } = mountTake()
    startSessionRecording(deepClone(examples.example1))
    expect(labels(take())).toEqual(['Lumen Arcade'])
  })
})

describe('the More menu on the tablet deck', () => {
  beforeEach(() => {
    // A touch tablet: a mouse window this wide is the desktop layout.
    setTouchLayoutPreference('touch')
    resizeTo(1180, 820)
  })
  afterEach(() => {
    setTouchLayoutPreference('auto')
  })

  it('shows and hides the recorder on its own preference', () => {
    const { take } = mountTake()
    expect(labels(take())).toEqual(['Show recorder', 'Lumen Arcade'])
    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    expect(deckRecorderVisible()).toBe(true)
    expect(labels(take())).toEqual(['Hide recorder', 'Lumen Arcade'])
    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    expect(deckRecorderVisible()).toBe(false)
    // The desktop window's choice is untouched either way.
    expect(recorderVisible()).toBe(true)
  })

  it('shows the recorder in the editor, whichever page is in front', () => {
    const { take } = mountTake()
    const run = () =>
      buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    // The rail stays beside Home and the hub, and the dock is the editor's:
    // shown from there, it opened behind the page.
    setActiveTab('home')
    run()
    expect(deckRecorderVisible()).toBe(true)
    expect(activeTab()).toBe('workspace')
    // Hiding it needs no trip.
    setActiveTab('home')
    run()
    expect(deckRecorderVisible()).toBe(false)
    expect(activeTab()).toBe('home')
  })
})

describe('leaving the editor for a page of its own', () => {
  it('asks while a take runs, and saves the take before it goes', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    resizeTo(412, 915)
    const { take, asked } = mountTake()
    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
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
    resizeTo(412, 915)
    const world = mountTake()
    world.setLeaveAnswer(false)
    buildMoreMenu({ recorderItem: world.take().recorderItem })[0]?.run()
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

describe('reloading or closing the tab', () => {
  /** Would leaving now ask first? */
  function asks(): boolean {
    const ev = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(ev)
    return ev.defaultPrevented
  }

  it('asks through the browser while a take a person started records', async () => {
    onTestFinished(installLeaveSitePrompt())
    resizeTo(412, 915)
    const { take } = mountTake()
    expect(asks()).toBe(false)

    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    expect(asks()).toBe(true)

    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    await waitFor(() => {
      expect(storeSessionMock).toHaveBeenCalledOnce()
    })
    expect(asks()).toBe(false)
  })
})

function binding(): WorkspaceRecorderBinding {
  return {
    flameDescriptor: deepClone(examples.example1),
    startExtras: () => ({}),
    onRecordingStarted: () => {},
    replayTarget: { loadInitial: () => {}, execute: () => true },
    replaySession: () => undefined,
    openReplaySession: () => {},
    libraryRevision: () => 0,
    setReplayPresentation: () => {},
    isPlaying: () => false,
  }
}

describe('the tablet deck recorder', () => {
  const mountDeck = () =>
    render(() => (
      <ToastProvider>
        <DeckRecorder binding={binding()} />
      </ToastProvider>
    ))

  it('is hidden until shown, and up while a take runs whatever the choice', () => {
    mountDeck()
    expect(screen.queryByRole('region', { name: 'Step recorder' })).toBeNull()
    setDeckRecorderVisible(true)
    expect(screen.getByRole('region', { name: 'Step recorder' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Record steps' }))
    expect(isSessionRecording()).toBe(true)
    setDeckRecorderVisible(false)
    // Nothing hides a running take's Stop.
    expect(deckRecorderVisible()).toBe(true)
    expect(screen.getByRole('button', { name: /Stop/ })).toBeTruthy()
  })

  it('hides to its own preference, not the desktop one', () => {
    setDeckRecorderVisible(true)
    mountDeck()
    fireEvent.click(screen.getByRole('button', { name: 'Hide recorder' }))
    expect(deckRecorderVisible()).toBe(false)
    expect(recorderVisible()).toBe(true)
    expect(screen.queryByRole('region', { name: 'Step recorder' })).toBeNull()
  })

  it('stays down while an agent records', () => {
    setDeckRecorderVisible(true)
    startPilot({
      mode: 'cinema',
      title: 'Animating your flame',
      stepBudget: 25,
      allowed: ['timeline.'],
      qualityRankAtStart: 1,
      seatId: 'player',
      lock: 'screen',
    })
    mountDeck()
    expect(screen.queryByRole('region', { name: 'Step recorder' })).toBeNull()
  })
})

describe('Stop over Home and the Arcade', () => {
  it('shows only while a person records behind them, and stops the take', async () => {
    resizeTo(412, 915)
    const { take } = mountTake()
    render(() => <TakeRunningChip />)
    setActiveTab('home')
    expect(screen.queryByRole('button', { name: 'Stop and save' })).toBeNull()

    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    fireEvent.click(screen.getByRole('button', { name: 'Stop and save' }))
    await waitFor(() => {
      expect(storeSessionMock).toHaveBeenCalledOnce()
    })
    expect(screen.queryByRole('button', { name: 'Stop and save' })).toBeNull()
  })

  it('stays off the editor itself', () => {
    resizeTo(412, 915)
    const { take } = mountTake()
    render(() => <TakeRunningChip />)
    buildMoreMenu({ recorderItem: take().recorderItem })[0]?.run()
    expect(screen.queryByRole('button', { name: 'Stop and save' })).toBeNull()
    setActiveTab('arcade')
    expect(screen.getByRole('button', { name: 'Stop and save' })).toBeTruthy()
  })
})

describe("an agent's take", () => {
  it('lands a glide in flight before it reads its first flame', () => {
    const { take } = mountTake()
    const order: string[] = []
    setGlideRuntime({
      finish: () =>
        order.push(`glide landed, recording ${isSessionRecording()}`),
    } as unknown as GlideRuntime)
    onTestFinished(() => {
      setGlideRuntime(undefined)
    })

    expect(take().agentRecorder.start()).toEqual({ ok: true })
    expect(order).toEqual(['glide landed, recording false'])
    expect(isSessionRecording()).toBe(true)
  })
})

describe('a take recovered at the next start', () => {
  it('is announced in words that also hold for a take whose save failed', async () => {
    // Its draft may come from a page that closed or crashed mid-take, or from
    // a Stop whose save storage refused. "Was still recording" was wrong for
    // the second: that person stopped the take and has its steps as a file.
    const db = await import('@/utils/sessionsDB')
    vi.mocked(db.takeDraftIds).mockResolvedValueOnce(['orphan'])
    vi.mocked(db.adoptTakeDraft).mockResolvedValueOnce('Waltz')
    const { toast } = mountTake()
    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(
        `"Waltz" had not been saved. It's in Recordings now.`,
        6000,
      )
    })
  })
})
