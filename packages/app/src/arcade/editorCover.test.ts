// What counts as a view over the editor, for questions that must wait for the viewer to come back.
import { afterEach, describe, expect, it } from 'vitest'
import { setActiveTab } from '@/lib/activeTab'
import { openDuel } from '@/test/openDuel'
import { closeDuelView, setDuelSidebarOpen } from './duel'
import { duelFillsScreen, editorCovered, pageOverEditor, setArenaShowing, } from './editorCover'
import { resetPilot } from './pilot'

afterEach(() => {
  setArenaShowing(false)
  setActiveTab('workspace')
  closeDuelView()
  resetPilot()
})

describe('editorCovered', () => {
  it('is false in the editor with nothing over it', () => {
    expect(editorCovered()).toBe(false)
  })

  it('is true while the Arena is open', () => {
    setArenaShowing(true)
    expect(editorCovered()).toBe(true)
  })

  it('is true on Home and in the Arcade hub', () => {
    setActiveTab('home')
    expect(editorCovered()).toBe(true)
    setActiveTab('arcade', 'cinema')
    expect(editorCovered()).toBe(true)
  })
})

describe('a page over the whole editor', () => {
  const over = () => ({ page: pageOverEditor(), duel: duelFillsScreen() })

  it('is Home or the Arcade hub, not the Arena', () => {
    expect(over()).toEqual({ page: false, duel: false })
    setActiveTab('home')
    expect(over()).toEqual({ page: true, duel: false })
    setActiveTab('arcade')
    expect(over()).toEqual({ page: true, duel: false })
    // The Arena plays in the editor's own layout, over a live canvas.
    setActiveTab('workspace')
    setArenaShowing(true)
    expect(over()).toEqual({ page: false, duel: false })
  })

  it('is a duel too, until its stage steps aside for the sidebar', () => {
    openDuel()
    expect(over()).toEqual({ page: true, duel: true })
    setDuelSidebarOpen(true)
    expect(over()).toEqual({ page: false, duel: false })
    // The question that waits for the viewer goes on waiting.
    expect(editorCovered()).toBe(true)
    setDuelSidebarOpen(false)
    expect(over()).toEqual({ page: true, duel: true })
    closeDuelView()
    expect(over()).toEqual({ page: false, duel: false })
  })
})
