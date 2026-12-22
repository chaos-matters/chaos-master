// The player's half of a duel draws the flame with the music on it, so it takes
// what the workspace's canvas takes: the limit on the picture's light, and the
// zoom the music makes. The rival's half has no music and takes neither. The
// music hands the half a new flame every frame, and its palette stays the same
// object until the stored palette changes.
import { cleanup, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, expect, it, vi } from 'vitest'
import { duelActive, startDuel, stopDuel } from '@/arcade/duel'
import { resetPilot } from '@/arcade/pilot'
import { createRenderedFlame } from '@/utils/renderedFlame'
import { createMockCommandContext, createTestFlame } from '@/webmcp/testUtils'
import { DuelStage } from './DuelStage'
import type { JSXElement, Signal } from 'solid-js'
import type { v2f } from 'typegpu/data'
import type { FrameBrightnessControl } from '@/comfort/frameBrightnessControl'
import type { Palette } from '@/flame/colorMap'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { AudioTargetValue } from '@/utils/audioMapping'

type CameraProps = {
  zoom: Signal<number>
  viewZoom?: () => number
  children: JSXElement
}
type FlameProps = {
  frameBrightness?: () => FrameBrightnessControl
  palette?: () => Palette | undefined
}

/** What the probes were given, the player's half first. */
const seen = vi.hoisted<{ cameras: CameraProps[]; flames: FlameProps[] }>(
  () => ({ cameras: [], flames: [] }),
)

vi.mock('@/lib/AutoCanvas', () => ({
  AutoCanvas: (props: { children: JSXElement }) => props.children,
}))
vi.mock('@/lib/WheelZoomCamera2D', () => ({
  WheelZoomCamera2D: (props: CameraProps) => {
    seen.cameras.push(props)
    return props.children
  },
}))
vi.mock('@/flame/Flam3', () => ({
  Flam3: (props: FlameProps) => {
    seen.flames.push(props)
    return null
  },
}))

afterEach(() => {
  cleanup()
  if (duelActive()) stopDuel()
  resetPilot()
  seen.cameras.length = 0
  seen.flames.length = 0
})

it("holds the light of the player's half and shows its music's zoom, and leaves the rival's alone", () => {
  const flame = createTestFlame()
  const own = flame.renderSettings.camera.zoom
  startDuel({
    rivalFlame: createTestFlame(),
    playerFlame: flame,
    durationMs: 60_000,
    recording: 'none',
    now: 0,
  })
  let limit: (() => FrameBrightnessControl) | undefined
  render(() => {
    const playerFlame = createRenderedFlame(
      () => flame,
      () => [
        {
          target: { kind: 'renderSetting', param: 'zoom' },
          value: own * 1.25,
        },
      ],
    )
    limit = playerFlame.frameBrightness
    return (
      <DuelStage
        ctx={createMockCommandContext()}
        playerFlame={playerFlame}
        playerZoom={createSignal(own)}
        playerPosition={createSignal({ x: 0, y: 0 } as unknown as v2f)}
        playerCamera3D={{} as never}
        quality={1}
        adaptiveFilter={false}
        stochasticFilter={false}
        sidebarWidthRem={() => 0}
      />
    )
  })

  const [player, rival] = seen.flames
  expect(player?.frameBrightness).toBe(limit)
  expect(rival?.frameBrightness).toBeUndefined()

  const [playerCamera, rivalCamera] = seen.cameras
  expect(playerCamera?.viewZoom?.()).toBeCloseTo(own * 1.25, 12)
  expect(playerCamera?.zoom[0]()).toBe(own)
  expect(rivalCamera?.viewZoom).toBeUndefined()
})

it("hands the player's half one palette while the music plays, and a new one when an entry changes", () => {
  const plain = createTestFlame()
  const withPalette = (a: number): FlameDescriptor => ({
    ...plain,
    renderSettings: {
      ...plain.renderSettings,
      palette: {
        id: 'p1',
        name: 'Sunset',
        entries: [
          { id: 'e1', position: 0, a, b: -0.2 },
          { id: 'e2', position: 1, a: -0.05, b: 0.15 },
        ],
      },
    },
  })
  const [stored, setStored] = createSignal(withPalette(0.1))
  const frame = (exposure: number): AudioTargetValue[] => [
    { target: { kind: 'renderSetting', param: 'exposure' }, value: exposure },
  ]
  const [music, setMusic] = createSignal(frame(0.5))
  startDuel({
    rivalFlame: createTestFlame(),
    playerFlame: stored(),
    durationMs: 60_000,
    recording: 'none',
    now: 0,
  })
  render(() => (
    <DuelStage
      ctx={createMockCommandContext()}
      playerFlame={createRenderedFlame(stored, music)}
      playerZoom={createSignal(plain.renderSettings.camera.zoom)}
      playerPosition={createSignal({ x: 0, y: 0 } as unknown as v2f)}
      playerCamera3D={{} as never}
      quality={1}
      adaptiveFilter={false}
      stochasticFilter={false}
      sidebarWidthRem={() => 0}
    />
  ))

  const player = seen.flames[0]
  const first = player?.palette?.()
  expect(first?.entries[0]?.a).toBe(0.1)
  // The next frame of music is a new flame with the same palette in it.
  setMusic(frame(0.7))
  expect(player?.palette?.()).toBe(first)

  setStored(withPalette(0.3))
  const edited = player?.palette?.()
  expect(edited).not.toBe(first)
  expect(edited?.entries[0]?.a).toBe(0.3)
})

it('hands the half a new palette for an edit of one entry made in place, with no music', () => {
  const plain = createTestFlame()
  const [stored, setStored] = createStore<FlameDescriptor>({
    ...plain,
    renderSettings: {
      ...plain.renderSettings,
      palette: {
        id: 'p1',
        name: 'Sunset',
        entries: [
          { id: 'e1', position: 0, a: 0.1, b: -0.2 },
          { id: 'e2', position: 1, a: -0.05, b: 0.15 },
        ],
      },
    },
  })
  startDuel({
    rivalFlame: createTestFlame(),
    playerFlame: plain,
    durationMs: 60_000,
    recording: 'none',
    now: 0,
  })
  render(() => (
    <DuelStage
      ctx={createMockCommandContext()}
      playerFlame={createRenderedFlame(
        () => stored,
        () => undefined,
      )}
      playerZoom={createSignal(plain.renderSettings.camera.zoom)}
      playerPosition={createSignal({ x: 0, y: 0 } as unknown as v2f)}
      playerCamera3D={{} as never}
      quality={1}
      adaptiveFilter={false}
      stochasticFilter={false}
      sidebarWidthRem={() => 0}
    />
  ))

  const player = seen.flames[0]
  const first = player?.palette?.()
  setStored('renderSettings', 'palette', 'entries', 0, 'a', 0.3)
  const edited = player?.palette?.()
  expect(edited).not.toBe(first)
  expect(edited?.entries[0]?.a).toBe(0.3)
})
