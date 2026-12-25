// Version menu disclosure, navigation links and host visibility behavior.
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

    const atlasLink = screen.getByRole('menuitem', {
      name: 'Open the flame atlas',
    })
    expect(atlasLink.getAttribute('href')).toBe('/flame-atlas')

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

describe('the version menu from the keyboard', () => {
  afterEach(cleanup)

  function openMenu(actions: { showDocs?: () => void } = {}) {
    render(() => (
      <SoftwareVersion
        showHelp={vi.fn()}
        showDocs={actions.showDocs ?? vi.fn()}
        showBenchmark={vi.fn()}
        onPickGallery={vi.fn()}
      />
    ))
    const pill = screen.getByRole('button', { name: /lumen apeiron.*menu/i })
    pill.focus()
    fireEvent.click(pill)
    return { pill, items: screen.getAllByRole('menuitem') }
  }

  /** A key where the focus is, and whether the page got to hear it. */
  function press(key: string, init: KeyboardEventInit = {}) {
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    const ev = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    })
    document.activeElement!.dispatchEvent(ev)
    document.removeEventListener('keydown', heard)
    return { heard: heard.mock.calls.length > 0, spent: ev.defaultPrevented }
  }

  it('opens on its first item', () => {
    const { items } = openMenu()
    expect(items.length).toBeGreaterThan(3)
    expect(document.activeElement).toBe(items[0])
  })

  it('moves with Up, Down, Home and End, round both ends', () => {
    const { items } = openMenu()
    const last = items.length - 1
    const walk = [
      ['ArrowDown', 1],
      ['ArrowDown', 2],
      ['ArrowUp', 1],
      ['End', last],
      ['ArrowDown', 0],
      ['ArrowUp', last],
      ['Home', 0],
    ] as const
    for (const [key, index] of walk) {
      // Spent and kept: the editor listens for keys on the document.
      expect(press(key), key).toEqual({ heard: false, spent: true })
      expect(document.activeElement, key).toBe(items[index])
    }
  })

  it('chooses nothing with the Enter that opened it, held down', () => {
    const { items } = openMenu()
    // A browser clicks the item in focus on every Enter that is not spent.
    for (const key of ['Enter', ' ']) {
      expect(press(key, { repeat: true }), key).toEqual({
        heard: false,
        spent: true,
      })
    }
    expect(document.activeElement).toBe(items[0])
    expect(press('Enter').spent).toBe(false)
  })

  it('closes on Escape and gives the focus back to the pill', () => {
    const { pill } = openMenu()
    expect(press('Escape')).toEqual({ heard: false, spent: true })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(pill)
  })

  it('closes on Tab and lets it go on from the pill', () => {
    const { pill } = openMenu()
    expect(press('Tab').spent).toBe(false)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(pill)
  })

  it('has given the focus back when an item acts, so what it opens can take it', () => {
    let focused: Element | null = null
    const { pill, items } = openMenu({
      showDocs: () => {
        focused = document.activeElement
      },
    })
    items.find((item) => item.textContent.includes('Documentation'))!.focus()
    expect(press(' ')).toEqual({ heard: false, spent: true })
    expect(focused).toBe(pill)
    expect(screen.queryByRole('menu')).toBeNull()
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
  ['Flame atlas', 'Open the flame atlas', '/flame-atlas', 'flameAtlas'],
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
