import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeDuelView } from '@/arcade/duel'
import { setActiveTab } from '@/lib/activeTab'
import { askBeforeLeaving } from '@/routing/pageLinks'
import { openDuel } from '@/test/openDuel'
import workspaceSource from '../../MainWorkspace.tsx?raw'
import { openSettings } from './settingsOpener'
import { SoftwareVersion } from './SoftwareVersion'

describe('SoftwareVersion component', () => {
  afterEach(cleanup)

  it('renders collapsed version trigger and expands upward menu on click', () => {
    const showHelp = vi.fn()
    const showDocs = vi.fn()
    const showBenchmark = vi.fn()
    const setPref = vi.fn()

    render(() => (
      <SoftwareVersion
        showHelp={showHelp}
        showDocs={showDocs}
        showBenchmark={showBenchmark}
        setTouchLayoutPreference={setPref}
      />
    ))

    const trigger = screen.getByRole('button', { name: /lumen apeiron.*menu/i })
    expect(trigger).toBeTruthy()
    expect(screen.queryByRole('menu')).toBeNull()

    // Open menu
    fireEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeTruthy()

    const labLink = screen.getByRole('menuitem', { name: 'Open Benchmark Lab' })
    expect(labLink).toBeTruthy()
    expect(labLink.getAttribute('href')).toBe('/benchmarks')

    const arcadeLink = screen.getByRole('menuitem', {
      name: 'Open Lumen Arcade',
    })
    expect(arcadeLink).toBeTruthy()

    const docsBtn = screen.getByText('Documentation')
    expect(docsBtn).toBeTruthy()
    fireEvent.click(docsBtn)
    expect(showDocs).toHaveBeenCalled()

    // Reopen menu to click About
    fireEvent.click(trigger)
    const aboutBtn = screen.getByText('Settings and more')
    expect(aboutBtn).toBeTruthy()
    fireEvent.click(aboutBtn)
    expect(showHelp).toHaveBeenCalled()

    // Reopen menu to click Touch
    fireEvent.click(trigger)
    const touchBtn = screen.getByText('Switch to Touch Studio')
    expect(touchBtn).toBeTruthy()
    fireEvent.click(touchBtn)
    expect(setPref).toHaveBeenCalledWith('touch')
  })

  it('triggers quick benchmark, docs, and help from the menu', () => {
    const showHelp = vi.fn()
    const showDocs = vi.fn()
    const showBenchmark = vi.fn()

    render(() => (
      <SoftwareVersion
        showHelp={showHelp}
        showDocs={showDocs}
        showBenchmark={showBenchmark}
      />
    ))

    const trigger = screen.getByRole('button', { name: /lumen apeiron.*menu/i })

    // Benchmark
    fireEvent.click(trigger)
    screen.getByText('Quick GPU Benchmark').click()
    expect(showBenchmark).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()

    // Docs
    fireEvent.click(trigger)
    screen.getByText('Documentation').click()
    expect(showDocs).toHaveBeenCalled()

    // Help
    fireEvent.click(trigger)
    screen.getByText('Settings and more').click()
    expect(showHelp).toHaveBeenCalled()
  })

  it('closes the menu on Escape key', () => {
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
      />
    ))

    const trigger = screen.getByRole('button', { name: /lumen apeiron.*menu/i })
    fireEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeTruthy()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('the version menu for assistive tech', () => {
  afterEach(cleanup)

  it('announces every entry of the menu as a menu item', () => {
    // The Arcade, Benchmark Lab and Deep zoom links sat in the menu without
    // the role, so a screen reader announced a menu that left them out.
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
      />
    ))
    fireEvent.click(
      screen.getByRole('button', { name: /lumen apeiron.*menu/i }),
    )
    const menu = screen.getByRole('menu')
    const entries = menu.querySelectorAll('a, button')
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) {
      expect(entry.getAttribute('role')).toBe('menuitem')
    }
  })
})

describe('opening Settings and more from outside the menu', () => {
  afterEach(cleanup)

  it("runs the menu's own opener", () => {
    // The welcome screen's version pill clicked a class name that 77f9ed5d
    // removed, so it closed the welcome screen and opened nothing.
    const showHelp = vi.fn()
    render(() => (
      <SoftwareVersion
        showHelp={showHelp}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
        hideTrigger={() => true}
      />
    ))
    openSettings()
    expect(showHelp).toHaveBeenCalledOnce()
  })
})

describe('where the version menu is offered', () => {
  it('renders no trigger at all where the host hides it', () => {
    // A host that says it carries these items elsewhere is answering for the
    // whole component. The debug panel beside them is unconditional and is
    // not this menu, so the trigger is looked for by name.
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
        hideTrigger={() => true}
      />
    ))

    expect(screen.queryByRole('button', { name: /lumen apeiron/i })).toBeNull()
  })

  it('is hidden by the editor on every touch layout', () => {
    // Gated on `railLayout` this hid on the phone and on a narrow tablet, and
    // showed on the one layout that also mounts the NavRail - a 36px hamburger
    // at 8,8, directly over the rail's Create and Library, opening a second
    // copy of the More list the rail already carries. Read out of the source
    // because mounting the editor is mounting the whole app.
    expect(workspaceSource.replace(/\s+/g, ' ')).toContain(
      'hideVersionTrigger={isTouchLayout}',
    )
  })
})

describe.each([
  ['Deep zoom', 'Open the deep-zoom explorer', '/explore', 'explorer'],
  ['Benchmark Lab', 'Open Benchmark Lab', '/benchmarks', 'benchmarks'],
])('the %s link', (_, label, href, page) => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const openMenu = () => {
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
      />
    ))
    fireEvent.click(
      screen.getByRole('button', { name: /lumen apeiron.*menu/i }),
    )
    return screen.getByRole('menuitem', { name: label })
  }

  it('leaves by the same way as the touch menu, so the editor can ask first', async () => {
    const ask = vi.fn((_page: string) => Promise.resolve(false))
    const dispose = askBeforeLeaving(ask)
    try {
      const assign = vi.fn()
      vi.stubGlobal('location', { assign })
      const link = openMenu()
      expect(link.getAttribute('href')).toBe(href)
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      link.dispatchEvent(click)
      // The browser's own navigation would leave without asking.
      expect(click.defaultPrevented).toBe(true)
      await vi.waitFor(() => {
        expect(ask).toHaveBeenCalledExactlyOnceWith(page)
      })
      expect(assign).not.toHaveBeenCalled()
    } finally {
      dispose()
    }
  })

  it('leaves a click for a new tab to the browser', () => {
    const ask = vi.fn(() => Promise.resolve(false))
    const dispose = askBeforeLeaving(ask)
    try {
      const link = openMenu()
      const click = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
      })
      link.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(false)
      expect(ask).not.toHaveBeenCalled()
    } finally {
      dispose()
    }
  })
})

describe('SoftwareVersion under a page', () => {
  afterEach(() => {
    cleanup()
    closeDuelView()
    setActiveTab('workspace')
  })

  const mount = () =>
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={vi.fn()}
        showBenchmark={vi.fn()}
      />
    ))

  it('takes the stats panel out of the tab order with it', () => {
    mount()
    const toggle = screen.getByTitle(/(collapse|expand) stats/i)
    expect(toggle.closest('[inert]')).toBeNull()
    setActiveTab('home')
    expect(toggle.closest('[inert]')).not.toBeNull()
    setActiveTab('workspace')
    expect(toggle.closest('[inert]')).toBeNull()
  })

  it('takes the pill out of the tab order while a page covers it', () => {
    mount()
    const trigger = screen.getByRole('button', { name: /lumen apeiron.*menu/i })
    const covered = () => trigger.closest('[inert]') !== null
    expect(covered()).toBe(false)

    // The pill sits inside the editor's layout, which isolates its stacking:
    // its z-index cannot lift it over a page, so each of them covers it.
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open Lumen Arcade' }))
    expect(covered()).toBe(true)

    setActiveTab('home')
    expect(covered()).toBe(true)

    setActiveTab('workspace')
    expect(covered()).toBe(false)

    openDuel()
    expect(covered()).toBe(true)
  })
})
