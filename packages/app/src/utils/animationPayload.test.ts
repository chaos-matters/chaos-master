// Every way a flame comes in from outside reads its animation the same way: a
// link, a dropped JSON or PNG, a picked file. A damaged animation is left out,
// the flame still opens, and the load says so once.
import { describe, expect, it, vi } from 'vitest'
import { examples } from '@/flame/examples'
import { ANIMATION_DAMAGED_MESSAGE, readAnimation } from './animationPayload'
import { deepClone } from './clone'
import { readSingleFlameFile } from './flameImport'
import { addFlameDataToPng } from './flameInPng'
import { compressJsonQueryParam, decodeSharePayload, encodeSharePayload, } from './jsonQueryParam'
import { useAppDragAndDrop } from './useAppDragAndDrop'
import { useLoadFlameFromFile } from './useLoadFlameFromFile'
import type { TimelineConfig, TimelineTrack } from './timeline'

const { alertMock, showToast } = vi.hoisted(() => ({
  alertMock: vi.fn(() => Promise.resolve()),
  showToast: vi.fn(),
}))
vi.mock('@/components/Modal/useAlert', () => ({ useAlert: () => alertMock }))
vi.mock('@/contexts/ToastContext', () => ({
  useOptionalToast: () => ({ showToast }),
}))

/** The track a hand-edited or truncated file leaves behind: a path, and
 *  no keyframes at all. */
const BROKEN_TRACKS = [{ parameterPath: 'renderSettings.exposure' }]

const GOOD_TRACKS: TimelineTrack[] = [
  {
    parameterPath: 'renderSettings.exposure',
    keyframes: [
      { frame: 0, value: 1, easing: 'linear', interp: 'linear' },
      { frame: 60, value: 2, easing: 'linear', interp: 'linear' },
    ],
  },
]

const CONFIG: TimelineConfig = {
  fps: 30,
  timeScale: 1,
  startFrame: 0,
  endFrame: 120,
  loop: true,
}

const flame = () => deepClone(examples.example1)

async function pngWith(animation: unknown): Promise<File> {
  const encoded = await compressJsonQueryParam({ flame: flame(), animation })
  const blob = addFlameDataToPng(encoded, new Uint8Array(8))
  return new File([await blob.arrayBuffer()], 'animated.png', {
    type: 'image/png',
  })
}

const jsonWith = (animation: unknown) =>
  new File([JSON.stringify({ flame: flame(), animation })], 'animated.json', {
    type: 'application/json',
  })

describe('readAnimation', () => {
  it('reads a good animation whole', () => {
    expect(readAnimation({ tracks: GOOD_TRACKS, config: CONFIG })).toEqual({
      animation: { tracks: GOOD_TRACKS, config: CONFIG },
      damaged: false,
    })
  })

  it('finds nothing to read where there is no animation', () => {
    expect(readAnimation(undefined)).toEqual({ damaged: false })
    expect(readAnimation(null)).toEqual({ damaged: false })
    expect(readAnimation({ tracks: [] })).toEqual({ damaged: false })
  })

  it('leaves out an animation with a track that has no keyframes', () => {
    expect(readAnimation({ tracks: BROKEN_TRACKS, config: CONFIG })).toEqual({
      damaged: true,
    })
  })

  it('leaves out the tracks with a config that is not one', () => {
    expect(
      readAnimation({
        tracks: GOOD_TRACKS,
        config: { ...CONFIG, loop: 'yes' },
      }),
    ).toEqual({ damaged: true })
    expect(readAnimation({ tracks: GOOD_TRACKS, config: 'fast' })).toEqual({
      damaged: true,
    })
    expect(readAnimation('tracks')).toEqual({ damaged: true })
    expect(readAnimation({ tracks: 'none' })).toEqual({ damaged: true })
  })

  // Builds before 0.9.13 stored whatever the Frames, FPS and Speed boxes held.
  it('brings settings an older build wrote into range', () => {
    expect(
      readAnimation({
        tracks: GOOD_TRACKS,
        config: { ...CONFIG, fps: 0, timeScale: 25, endFrame: 3000 },
      }),
    ).toEqual({
      animation: {
        tracks: GOOD_TRACKS,
        config: { ...CONFIG, fps: 1, timeScale: 10, endFrame: 2000 },
      },
      damaged: false,
    })
  })

  it('leaves out keyframes past the last frame a timeline can hold', () => {
    const long = [
      {
        parameterPath: 'renderSettings.exposure',
        keyframes: [
          { frame: 0, value: 1 },
          { frame: 1800, value: 2 },
          { frame: 2400, value: 3 },
        ],
      },
    ]
    const { animation, damaged } = readAnimation({ tracks: long })
    expect(damaged).toBe(false)
    expect(animation?.tracks[0]?.keyframes.map((kf) => kf.frame)).toEqual([
      0, 1800,
    ])
  })

  it('still puts keyframes between frames back on whole ones', () => {
    const between = [
      {
        parameterPath: 'renderSettings.exposure',
        keyframes: [{ frame: 10.4, value: 1 }],
      },
    ]
    expect(readAnimation({ tracks: between }).animation?.tracks).toEqual([
      {
        parameterPath: 'renderSettings.exposure',
        keyframes: [
          { frame: 10, value: 1, easing: 'linear', interp: 'linear' },
        ],
      },
    ])
  })
})

describe('a share link with a damaged animation', () => {
  it('opens the flame without it and says the animation was damaged', async () => {
    const param = await encodeSharePayload(flame(), {
      tracks: BROKEN_TRACKS as unknown as TimelineTrack[],
      config: CONFIG,
    })
    const decoded = await decodeSharePayload(param)
    expect(decoded.flame.metadata).toEqual(flame().metadata)
    expect(decoded.animation).toBeUndefined()
    expect(decoded.animationDamaged).toBe(true)
  })

  it('keeps a good animation and says nothing', async () => {
    const decoded = await decodeSharePayload(
      await encodeSharePayload(flame(), {
        tracks: GOOD_TRACKS,
        config: CONFIG,
      }),
    )
    expect(decoded.animation).toEqual({ tracks: GOOD_TRACKS, config: CONFIG })
    expect(decoded.animationDamaged).toBeUndefined()
  })
})

describe('a share link from a build with no limit on the timeline', () => {
  it('opens with its animation', async () => {
    const decoded = await decodeSharePayload(
      await encodeSharePayload(flame(), {
        tracks: GOOD_TRACKS,
        config: { ...CONFIG, endFrame: 3000 },
      }),
    )
    expect(decoded.animationDamaged).toBeUndefined()
    expect(decoded.animation?.tracks).toEqual(GOOD_TRACKS)
    expect(decoded.animation?.config?.endFrame).toBe(2000)
  })
})

describe('a dropped file with a damaged animation', () => {
  it.each([
    ['PNG', () => pngWith({ tracks: BROKEN_TRACKS, config: CONFIG })],
    ['JSON', () => Promise.resolve(jsonWith({ tracks: BROKEN_TRACKS }))],
  ])('%s: loads the flame without it and flags it', async (_, file) => {
    const result = await useLoadFlameFromFile()(await file())
    expect(result?.flame).toBeDefined()
    expect(result?.animation).toBeUndefined()
    expect(result?.animationDamaged).toBe(true)
    expect(alertMock).not.toHaveBeenCalled()
  })

  it('replaces the open flame, clears the old tracks and says so once', async () => {
    showToast.mockClear()
    const replace = vi.fn()
    const setLoadedAnimation = vi.fn()
    const onDrop = useAppDragAndDrop({ replace }, setLoadedAnimation)

    await onDrop(await pngWith({ tracks: BROKEN_TRACKS, config: CONFIG }))

    expect(replace).toHaveBeenCalledOnce()
    expect(setLoadedAnimation).toHaveBeenCalledWith(
      expect.objectContaining({ tracks: [] }),
    )
    expect(showToast).toHaveBeenCalledOnce()
    expect(showToast).toHaveBeenCalledWith(
      ANIMATION_DAMAGED_MESSAGE,
      expect.any(Number),
    )
  })

  it('loads a good animation with no message', async () => {
    showToast.mockClear()
    const setLoadedAnimation = vi.fn()
    const onDrop = useAppDragAndDrop({ replace: vi.fn() }, setLoadedAnimation)

    await onDrop(await pngWith({ tracks: GOOD_TRACKS, config: CONFIG }))

    expect(setLoadedAnimation).toHaveBeenCalledWith(
      expect.objectContaining({ tracks: GOOD_TRACKS, config: CONFIG }),
    )
    expect(showToast).not.toHaveBeenCalled()
  })
})

describe('a picked file with a damaged animation', () => {
  it.each([
    ['PNG', () => pngWith({ tracks: BROKEN_TRACKS })],
    ['JSON', () => Promise.resolve(jsonWith({ tracks: BROKEN_TRACKS }))],
  ])('%s: opens the flame and flags the animation', async (_, file) => {
    const parsed = await readSingleFlameFile(await file())
    expect(parsed?.flame).toBeDefined()
    expect(parsed?.tracks).toBeUndefined()
    expect(parsed?.animationDamaged).toBe(true)
  })
})
