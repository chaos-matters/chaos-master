import { describe, expect, it } from 'vitest'
import { createMusicWatch, zooms } from './musicFrame'
import type { MusicFrame } from './musicFrame'

const sets = (exposure: number, zoom?: number, own?: number): MusicFrame => [
  { target: { kind: 'renderSetting', param: 'exposure' }, value: exposure },
  ...(zoom === undefined
    ? []
    : [
        {
          target: { kind: 'renderSetting', param: 'zoom' } as const,
          value: zoom,
          ...(own === undefined ? {} : { own }),
        },
      ]),
]

describe('a change the music made', () => {
  it('is one that came with a new frame of music', () => {
    let frame: MusicFrame | undefined
    const byMusic = createMusicWatch(() => () => frame)
    expect(byMusic()).toBe(false)
    frame = sets(1)
    expect(byMusic()).toBe(true)
    expect(byMusic()).toBe(false)
    // Paused, and on again with the same frame.
    const held = frame
    frame = undefined
    expect(byMusic()).toBe(false)
    frame = held
    expect(byMusic()).toBe(false)
    frame = sets(1)
    expect(byMusic()).toBe(true)
  })

  it('is never one of a canvas that gets no music', () => {
    expect(createMusicWatch(() => undefined)()).toBe(false)
  })

  it('is one of the camera only where the music changes the zoom', () => {
    let frame = sets(1, 2)
    const byMusic = createMusicWatch(() => () => frame, zooms)
    byMusic()
    frame = sets(1.1, 2)
    expect(byMusic()).toBe(false)
    frame = sets(1.1, 2.1)
    expect(byMusic()).toBe(true)
    expect(byMusic()).toBe(false)
    frame = sets(1.1)
    expect(byMusic()).toBe(true)
    frame = sets(1.2)
    expect(byMusic()).toBe(false)
  })

  it('is none of the camera where the flame is zoomed by hand under a factor that stands', () => {
    let frame = sets(1, 2 * 1.02, 2)
    const byMusic = createMusicWatch(() => () => frame, zooms)
    byMusic()
    frame = sets(1, 3.7 * 1.02, 3.7)
    expect(byMusic()).toBe(false)
    frame = sets(1, 3.7 * 1.03, 3.7)
    expect(byMusic()).toBe(true)
  })
})
