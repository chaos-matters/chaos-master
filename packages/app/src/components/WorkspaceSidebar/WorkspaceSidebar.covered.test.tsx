/**
 * The desktop sidebar leaves the tab order while Home, the Arcade or a duel
 * covers the editor, and comes back with everything it held when the editor
 * does, or when the duel raises it over its stage.
 *
 * The pages are full-screen layers over an editor that stays mounted, so
 * without `inert` a keyboard user tabbing past the page's own controls went
 * on through every card of the sidebar underneath it, with no focus ring in
 * sight, and a screen reader read them out.
 */
import { render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeDuelView, setDuelSidebarOpen } from '@/arcade/duel'
import { ThemeContextProvider } from '@/contexts/ThemeContext'
import { setActiveTab } from '@/lib/activeTab'
import { openDuel } from '@/test/openDuel'
import { WorkspaceSidebar } from './WorkspaceSidebar'
import type { WorkspaceSidebarProps } from './WorkspaceSidebar'

vi.mock('@/lib/Root', () => ({ Root: () => null }))
// The sections are the sidebar's content, not what this test is about.
vi.mock('./AffineEditorSection', () => ({ AffineEditorSection: () => null }))
vi.mock('./ColorAndPaletteSection', () => ({
  ColorAndPaletteSection: () => null,
}))
vi.mock('./CustomVariationsSection', () => ({
  CustomVariationsSection: () => null,
}))
vi.mock('./RandomizerSection', () => ({
  RandomizerSection: () => <button type="button">Randomize</button>,
}))
vi.mock('./RenderSettingsSection', () => ({
  RenderSettingsSection: () => null,
}))
vi.mock('./TransformsSection', () => ({ TransformsSection: () => null }))

afterEach(() => {
  closeDuelView()
  setActiveTab('workspace')
})

function renderSidebar() {
  const [showSidebar] = createSignal(true)
  const props: Partial<WorkspaceSidebarProps> = {
    showSidebar,
    isPlaying: () => false,
    sidebarHidden: () => false,
    setSidebarHidden: () => {},
    duelShowing: () => false,
    duelSidebarOpen: () => false,
    sidebarWidth: () => 20,
    animationExportRunning: () => false,
    animationExportCancel: () => undefined,
    isMobile: () => false,
    sidebarDiffView: () => null,
    closeSidebarDiff: () => {},
    showBlendGallery: () => false,
    setShowBlendGallery: () => {},
    showAudioPanel: () => false,
    showSonificationPanel: () => false,
    blendIntent: () => 'blend',
    quickPickState: () => null,
    history: {},
    affineSectionProps: {} as WorkspaceSidebarProps['affineSectionProps'],
    colorAndPaletteSectionProps:
      {} as WorkspaceSidebarProps['colorAndPaletteSectionProps'],
    customVariationsSectionProps:
      {} as WorkspaceSidebarProps['customVariationsSectionProps'],
    randomizerSectionProps:
      {} as WorkspaceSidebarProps['randomizerSectionProps'],
    transformsSectionProps:
      {} as WorkspaceSidebarProps['transformsSectionProps'],
    renderSettingsSectionProps:
      {} as WorkspaceSidebarProps['renderSettingsSectionProps'],
  }
  const view = render(() => (
    <ThemeContextProvider>
      <WorkspaceSidebar {...(props as WorkspaceSidebarProps)} />
    </ThemeContextProvider>
  ))
  const sidebar = () => {
    const el = view.container.querySelector('[data-tour-target="sidebar"]')
    if (!(el instanceof HTMLElement)) throw new Error('no sidebar')
    return el
  }
  return { ...view, sidebar }
}

describe('WorkspaceSidebar under a page', () => {
  it('is inert while a page covers the editor', () => {
    const { sidebar } = renderSidebar()
    expect(sidebar().hasAttribute('inert')).toBe(false)

    setActiveTab('home')
    expect(sidebar().hasAttribute('inert')).toBe(true)

    setActiveTab('workspace')
    expect(sidebar().hasAttribute('inert')).toBe(false)

    setActiveTab('arcade', 'duel')
    expect(sidebar().hasAttribute('inert')).toBe(true)

    // Out of reach, not gone: the content is still mounted underneath.
    expect(screen.getByRole('button', { name: 'Randomize' })).toBeTruthy()
    setActiveTab('workspace')
    expect(sidebar().hasAttribute('inert')).toBe(false)
  })

  it('is inert under a duel, and live while the duel raises it', () => {
    const { sidebar } = renderSidebar()
    openDuel()
    expect(sidebar().hasAttribute('inert')).toBe(true)
    setDuelSidebarOpen(true)
    expect(sidebar().hasAttribute('inert')).toBe(false)
    closeDuelView()
    expect(sidebar().hasAttribute('inert')).toBe(false)
  })
})
