/**
 * With Auto exposure on in 3D, the exposure follows the camera's distance
 * from a base the rule keeps: base + strength * ln(radius / refRadius). A new
 * exposure moves that base, so the next zoom starts from it rather than
 * writing the old target over it. The sidebar's slider always did that; the
 * three commands that set an exposure now do it for an agent too.
 *
 * A take records the base it moved to, so it replays as it ran. A take made
 * before records only the exposure, and replays as recorded: the base stays.
 */
import '@/commands/builtins'
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it } from 'vitest'
import { executeCommand, executeReplayCommand, preflightLiveCommand, } from '@/commands/registry'
import { autoExposure3D } from '@/flame/autoExposure3D'
import { examples } from '@/flame/examples'
import { validateFlame } from '@/flame/schema/flameSchema'
import { cancelSessionRecording, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { createSeatCommandContext } from '@/seats/seat'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createTimelineState } from '@/utils/timeline'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

type Options = { auto?: boolean; dimensions?: 2 | 3 }

function autoFlame({ auto = true, dimensions = 3 }: Options = {}) {
  const flame = deepClone(examples.example1)
  flame.renderSettings = {
    ...flame.renderSettings,
    dimensions,
    exposure: 0,
    autoExposure3D: auto,
    autoExposure3DStrength: 1,
    autoExposure3DBase: 0,
    autoExposure3DRefRadius: 5,
  }
  const valid = validateFlame(flame)
  valid.renderSettings.camera3D.radius = 8
  return valid
}

function withWorld(
  options: Options,
  run: (world: ReturnType<typeof makeWorld>) => void,
) {
  createRoot((dispose) => {
    run(makeWorld(options))
    dispose()
  })
}

function makeWorld(options: Options) {
  const [flame, setFlame, history] = createStoreHistory(
    createStore(autoFlame(options)),
    { journal: true },
  )
  const ctx = createSeatCommandContext({
    flame: () => flame,
    setFlame,
    timeline: createTimelineState(),
    history,
  })
  return { flame, ctx }
}

/** What the rule writes into exposure at the camera's current distance. */
function ruleTarget(flame: FlameDescriptor) {
  return autoExposure3D(flame.renderSettings)
}

const EXPOSURE_COMMANDS = [
  { id: 'flame.setExposure', args: [2] },
  { id: 'flame.setRenderSetting', args: ['exposure', 2] },
  { id: 'flame.updateRenderSettings', args: [{ exposure: 2 }] },
] as const

describe('an exposure set under Auto exposure', () => {
  afterEach(cancelSessionRecording)

  it.each(EXPOSURE_COMMANDS)('$id moves the base with it', ({ id, args }) => {
    withWorld({}, (world) => {
      executeCommand(id, world.ctx, ...args)

      expect(world.flame.renderSettings.exposure).toBe(2)
      // The rule now holds 2 where the camera is...
      expect(ruleTarget(world.flame)).toBeCloseTo(2, 9)
      // ...and the next zoom goes on from it.
      executeCommand('flame.setRenderSetting', world.ctx, 'camera3D.radius', 12)
      expect(ruleTarget(world.flame)).toBeCloseTo(2 + Math.log(12 / 8), 9)
    })
  })

  it.each(EXPOSURE_COMMANDS)(
    '$id records the base, and its take replays to the same flame',
    ({ id, args }) => {
      withWorld({}, (live) => {
        expect(startSessionRecording(live.flame)).toEqual({ ok: true })
        executeCommand(id, live.ctx, ...args)
        const session = stopSessionRecording()
        const recorded = session?.actions[0]?.args ?? []

        expect(preflightLiveCommand(id, live.ctx, args)).toEqual({
          args: recorded,
        })
        withWorld({}, (replay) => {
          expect(executeReplayCommand(id, replay.ctx, ...recorded)).toBe(true)
          expect(deepClone(replay.flame.renderSettings)).toEqual(
            deepClone(live.flame.renderSettings),
          )
        })
      })
    },
  )

  it.each(EXPOSURE_COMMANDS)(
    '$id in a take made before replays as recorded',
    ({ id, args }) => {
      withWorld({}, (world) => {
        expect(executeReplayCommand(id, world.ctx, ...args)).toBe(true)
        expect(world.flame.renderSettings.exposure).toBe(2)
        expect(world.flame.renderSettings.autoExposure3DBase).toBe(0)
        expect(world.flame.renderSettings.autoExposure3DRefRadius).toBe(5)
      })
    },
  )

  it('a patch that switches the rule on, or moves the camera, holds its own exposure', () => {
    withWorld({ auto: false }, (world) => {
      executeCommand('flame.updateRenderSettings', world.ctx, {
        autoExposure3D: true,
        camera3D: { radius: 10 },
        exposure: 2,
      })
      expect(world.flame.renderSettings.camera3D.radius).toBe(10)
      expect(ruleTarget(world.flame)).toBeCloseTo(2, 9)
    })
  })

  it('a patch that names a base of its own keeps it', () => {
    withWorld({}, (world) => {
      executeCommand('flame.updateRenderSettings', world.ctx, {
        exposure: 2,
        autoExposure3DBase: 1,
      })
      expect(world.flame.renderSettings.autoExposure3DBase).toBe(1)
      expect(world.flame.renderSettings.autoExposure3DRefRadius).toBe(5)
    })
  })

  it.each([
    { name: 'Auto exposure off', options: { auto: false } },
    { name: 'a 2D flame', options: { dimensions: 2 } },
  ] as const)('leaves the base alone with $name', ({ options }) => {
    for (const { id, args } of EXPOSURE_COMMANDS) {
      withWorld(options, (world) => {
        expect(startSessionRecording(world.flame)).toEqual({ ok: true })
        executeCommand(id, world.ctx, ...args)
        const session = stopSessionRecording()

        expect(session?.actions[0]?.args).toEqual(args)
        expect(world.flame.renderSettings.exposure).toBe(2)
        expect(world.flame.renderSettings.autoExposure3DBase).toBe(0)
        expect(world.flame.renderSettings.autoExposure3DRefRadius).toBe(5)
      })
    }
  })
})
