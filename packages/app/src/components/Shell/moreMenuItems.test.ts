import { afterEach, describe, expect, it, vi } from 'vitest'
import { activeTab, setActiveTab } from '@/lib/activeTab'
import { buildMoreMenu } from './moreMenuItems'

const LABELS = [
  'Save for later',
  'Export options',
  'Share link',
  'Advanced tools',
  'Lumen Arcade',
  'Documentation',
  'Quick GPU benchmark',
  'Benchmark Lab',
  'Deep zoom',
  'Flame atlas',
  'Settings and more',
  'Desktop layout',
]

describe('buildMoreMenu', () => {
  afterEach(() => {
    setActiveTab('workspace')
  })

  it('offers nothing a host cannot do, bar the Arcade', () => {
    // The Arcade is reachable from every touch surface and is the one
    // destination this phase does not put in the bar, so it defaults here
    // rather than being restated by each host - and the tablet's rail, the
    // host that did not restate it, was a dead end because of that.
    const items = buildMoreMenu({})
    expect(items.map((item) => item.label)).toEqual(['Lumen Arcade'])

    items[0]?.run()
    expect(activeTab()).toBe('arcade')
  })

  it('lists every item the host can do, in one order', () => {
    const handlers = {
      onSaveForLater: vi.fn(),
      onOpenExportModal: vi.fn(),
      onShare: vi.fn(),
      onOpenDrawer: vi.fn(),
      onOpenArcade: vi.fn(),
      onOpenDocs: vi.fn(),
      onOpenBenchmark: vi.fn(),
      onOpenBenchmarkLab: vi.fn(),
      onOpenExplorer: vi.fn(),
      onOpenFlameAtlas: vi.fn(),
      onOpenSettings: vi.fn(),
      onDesktopLayout: vi.fn(),
    }
    const items = buildMoreMenu(handlers)
    expect(items.map((item) => item.label)).toEqual(LABELS)

    for (const item of items) item.run()
    for (const handler of Object.values(handlers)) {
      expect(handler).toHaveBeenCalledTimes(1)
    }
  })

  it('opens the advanced tools in the editor, whichever page is in front', () => {
    // Their drawer is part of the editor's layout: from Home or the hub, both
    // beside the tablet's rail, it opened behind the page.
    const openedOn: string[] = []
    const onOpenDrawer = () => openedOn.push(activeTab())
    for (const tab of ['home', 'arcade'] as const) {
      setActiveTab(tab)
      buildMoreMenu({ onOpenDrawer })
        .find((item) => item.label === 'Advanced tools')
        ?.run()
    }
    expect(openedOn).toEqual(['workspace', 'workspace'])
  })

  it('gives every item an icon of its own', () => {
    // The Quick GPU benchmark wore the Arcade's Zap, so two rows of the same
    // list looked like one thing offered twice.
    const handlers = Object.fromEntries(
      [
        'onSaveForLater',
        'onOpenExportModal',
        'onShare',
        'onOpenDrawer',
        'onOpenArcade',
        'onOpenDocs',
        'onOpenBenchmark',
        'onOpenBenchmarkLab',
        'onOpenExplorer',
        'onOpenFlameAtlas',
        'onOpenSettings',
        'onDesktopLayout',
      ].map((name) => [name, () => {}]),
    )
    const icons = buildMoreMenu(handlers).map((item) => item.Icon)
    expect(new Set(icons).size).toBe(icons.length)
  })

  it('keeps the order when only some handlers are there', () => {
    const items = buildMoreMenu({
      onDesktopLayout: () => {},
      onShare: () => {},
    })
    expect(items.map((item) => item.label)).toEqual([
      'Share link',
      'Lumen Arcade',
      'Desktop layout',
    ])
  })

  it('offers the save the restore notice tells the user to make', () => {
    // The notice a launch shows when Recents could not take the restored
    // flame says to save it for later. That control lived on the desktop
    // layout's floating bar alone, and the draft it is about is only ever
    // read on native - so on the device the notice is written for there was
    // nothing to tap, and the same notice came back every launch.
    const onSaveForLater = vi.fn()
    const items = buildMoreMenu({ onSaveForLater })
    expect(items.map((item) => item.label)).toEqual([
      'Save for later',
      'Lumen Arcade',
    ])
    items[0]?.run()
    expect(onSaveForLater).toHaveBeenCalledTimes(1)
  })

  it('puts the recorder row right after Save for later, and nothing when it has none', () => {
    const Icon = () => null
    const run = vi.fn()
    const slot: {
      row?: { label: string; Icon: typeof Icon; run: () => void }
    } = {}
    const recorderItem = () => slot.row
    expect(
      buildMoreMenu({ onSaveForLater: () => {}, recorderItem }).map(
        (item) => item.label,
      ),
    ).toEqual(['Save for later', 'Lumen Arcade'])

    slot.row = { label: 'Stop and save', Icon, run }
    const items = buildMoreMenu({
      onSaveForLater: () => {},
      onShare: () => {},
      recorderItem,
    })
    expect(items.map((item) => item.label)).toEqual([
      'Save for later',
      'Stop and save',
      'Share link',
      'Lumen Arcade',
    ])
    items[1]?.run()
    expect(run).toHaveBeenCalledOnce()
    // With no Save for later it leads the list.
    expect(buildMoreMenu({ recorderItem })[0]?.label).toBe('Stop and save')
  })
})
