/**
 * The menu handlers that open a page of its own: on the web each one opens
 * its page in this tab. The native build, where they are undefined, is a
 * build-time constant these tests do not rebuild.
 */
import { DEFAULT_LOCATION, formatExplorerHash } from '@chaos-master/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BENCHMARKS_PATH, EXPLORER_PATH, FLAME_ATLAS_PATH } from './appPath'
import { askBeforeLeaving, guardRunningTake, openBenchmarkLab, openExplorer, openExplorerAt, openFlameAtlas, } from './pageLinks'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('page links', () => {
  it.each([
    ['the Benchmark Lab', openBenchmarkLab, BENCHMARKS_PATH],
    ['the explorer', openExplorer, EXPLORER_PATH],
    ['the flame atlas', openFlameAtlas, FLAME_ATLAS_PATH],
  ])('opens %s in this tab', (_, open, path) => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    expect(open).toBeTypeOf('function')
    open?.()
    expect(assign).toHaveBeenCalledExactlyOnceWith(path)
  })

  it('opens the explorer at a location in this tab', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const julia = { ...DEFAULT_LOCATION, kind: 'julia' as const }
    await openExplorerAt?.(julia)
    expect(assign).toHaveBeenCalledExactlyOnceWith(
      `${EXPLORER_PATH}${formatExplorerHash(julia)}`,
    )
  })
})

describe('leaving for a page of its own while the editor has a say', () => {
  const julia = { ...DEFAULT_LOCATION, kind: 'julia' as const }
  const disposers: (() => void)[] = []
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose()
  })
  const editorSays = (answer: boolean) => {
    const ask = vi.fn((_page: string) => Promise.resolve(answer))
    disposers.push(askBeforeLeaving(ask))
    return ask
  }

  it.each([
    [
      'the Benchmark Lab link',
      () => openBenchmarkLab?.(),
      'benchmarks',
      BENCHMARKS_PATH,
    ],
    ['the explorer link', () => openExplorer?.(), 'explorer', EXPLORER_PATH],
    [
      'the atlas link',
      () => openFlameAtlas?.(),
      'flameAtlas',
      FLAME_ATLAS_PATH,
    ],
    [
      'a dropped picture',
      () => openExplorerAt?.(julia),
      'explorer',
      `${EXPLORER_PATH}${formatExplorerHash(julia)}`,
    ],
  ])('leaves by %s once the editor agrees', async (_, leave, page, url) => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const ask = editorSays(true)
    await leave()
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledExactlyOnceWith(url)
    })
    // The editor is told where to, so its question can name the page.
    expect(ask).toHaveBeenCalledExactlyOnceWith(page)
  })

  it.each([
    ['the Benchmark Lab link', () => openBenchmarkLab?.()],
    ['the explorer link', () => openExplorer?.()],
    ['the atlas link', () => openFlameAtlas?.()],
    ['a dropped picture', () => openExplorerAt?.(julia)],
  ])('stays when the editor says no, by %s', async (_, leave) => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const ask = editorSays(false)
    await leave()
    await vi.waitFor(() => {
      expect(ask).toHaveBeenCalledOnce()
    })
    await Promise.resolve()
    expect(assign).not.toHaveBeenCalled()
  })

  it('asks nothing once the editor has gone, and keeps a newer editor', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    const older = vi.fn(() => Promise.resolve(false))
    const newer = vi.fn(() => Promise.resolve(false))
    const disposeOlder = askBeforeLeaving(older)
    disposers.push(askBeforeLeaving(newer))
    // The older one letting go must not take the newer one with it.
    disposeOlder()
    openExplorer?.()
    expect(newer).toHaveBeenCalledOnce()
    expect(older).not.toHaveBeenCalled()
    disposers.splice(0).forEach((dispose) => {
      dispose()
    })
    openBenchmarkLab?.()
    openExplorer?.()
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledTimes(2)
    })
    expect(assign.mock.calls).toEqual([[BENCHMARKS_PATH], [EXPLORER_PATH]])
  })
})

/**
 * A person's take records in the editor: leaving asks about it first, and
 * the take is saved only once every question has been answered with a yes,
 * so Stay at any of them leaves it recording.
 */
describe('leaving for a page of its own while a take records', () => {
  const julia = { ...DEFAULT_LOCATION, kind: 'julia' as const }
  const disposers: (() => void)[] = []
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose()
  })

  function world(take: 'none' | 'stay' | 'leave', editor: boolean) {
    const order: string[] = []
    const assign = vi.fn(() => order.push('assign'))
    vi.stubGlobal('location', { assign })
    const saveTake = vi.fn(async () => {
      order.push('save take')
      await Promise.resolve()
      order.push('take saved')
    })
    disposers.push(
      guardRunningTake((page) => {
        order.push(`take asked ${page}`)
        if (take === 'none') return Promise.resolve(undefined)
        return Promise.resolve(take === 'stay' ? false : saveTake)
      }),
    )
    disposers.push(
      askBeforeLeaving(() => {
        order.push('editor asked')
        return Promise.resolve(editor)
      }),
    )
    return { order, assign, saveTake }
  }

  it.each([
    ['the Benchmark Lab link', () => openBenchmarkLab?.(), 'benchmarks'],
    ['the explorer link', () => openExplorer?.(), 'explorer'],
    ['the atlas link', () => openFlameAtlas?.(), 'flameAtlas'],
    ['a dropped picture', () => openExplorerAt?.(julia), 'explorer'],
  ])('saves the take, then leaves, by %s', async (_, leave, page) => {
    const { order, assign } = world('leave', true)
    await leave()
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledOnce()
    })
    expect(order).toEqual([
      `take asked ${page}`,
      'editor asked',
      'save take',
      'take saved',
      'assign',
    ])
  })

  it('stays, with the take recording, when the person answers Stay', async () => {
    const { order, assign, saveTake } = world('stay', true)
    openExplorer?.()
    await vi.waitFor(() => {
      expect(order).toEqual(['take asked explorer'])
    })
    await Promise.resolve()
    expect(saveTake).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('keeps the take recording when a later question is answered with Stay', async () => {
    const { order, assign, saveTake } = world('leave', false)
    openExplorer?.()
    await vi.waitFor(() => {
      expect(order).toEqual(['take asked explorer', 'editor asked'])
    })
    await Promise.resolve()
    expect(saveTake).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('asks only the editor when no take records', async () => {
    const { order, assign } = world('none', true)
    openBenchmarkLab?.()
    await vi.waitFor(() => {
      expect(assign).toHaveBeenCalledOnce()
    })
    expect(order).toEqual(['take asked benchmarks', 'editor asked', 'assign'])
  })
})
