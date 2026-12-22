/**
 * A 3D take's artwork video against the editor's own replay of it.
 *
 * Two rules write the open flame around a take's steps instead of inside
 * them: Auto exposure on zoom keeps the exposure at the camera's distance
 * (hooks/useWorkspaceCamera.ts), and leaving fly mode levels the roll
 * (lib/WheelZoomCamera3D.tsx). The take records neither, so the editor's
 * replay gets them by running the editor again. The "editor" here is that
 * code: the camera hook over a real store history, with the real 3D camera
 * component mounted on it, given the same steps.
 */
import { cleanup, render } from '@solidjs/testing-library'
import { createStore, unwrap } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeCommand, executeReplayCommand } from '@/commands/registry'
import { ChangeHistoryContextProvider } from '@/contexts/ChangeHistoryContext'
import { examples } from '@/flame/examples'
import { planGlide } from '@/flame/glide/plan'
import { isGlideRefusal } from '@/flame/glide/types'
import { useWorkspaceCamera } from '@/hooks/useWorkspaceCamera'
import { WheelZoomCamera3D } from '@/lib/WheelZoomCamera3D'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createReplayVideoDriver } from './replayVideo'
import { SESSION_FORMAT_VERSION } from './schema'
import type { RecordedAction, RecordedSession } from './schema'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

// The camera's GPU half is not under test: only the rule it runs.
vi.mock('@/lib/Camera3D', () => ({
  Camera3D: (props: { children?: unknown }) => props.children,
}))
vi.mock('@/lib/Camera3DContext', () => ({
  useCamera3D: () => ({ js: { worldToClip: (pos: unknown) => pos } }),
}))
vi.mock('@/lib/CanvasContext', () => ({
  useCanvas: () => ({ canvas: document.createElement('canvas') }),
}))

afterEach(() => {
  cleanup()
})

const REF_RADIUS = 3.1024649137083475
const NEAR_RADIUS = 1.4407973850301266
const FLOWN_ROLL = 0.9558399999976163

const step = (t: number, id: string, ...args: unknown[]): RecordedAction => ({
  t,
  id,
  args,
})

/** Auto exposure on, a wheel zoom in and a stronger follow: the steps of a
 *  real take, trimmed. */
const ZOOM: RecordedAction[] = [
  step(0, 'flame.setRenderSetting', 'camera3D.radius', REF_RADIUS),
  step(
    400,
    'flame.updateRenderSettings',
    {
      autoExposure3D: true,
      autoExposure3DRefRadius: REF_RADIUS,
      autoExposure3DBase: -2.7,
    },
    'render',
  ),
  step(800, 'flame.setRenderSetting', 'camera3D.radius', NEAR_RADIUS),
  step(1200, 'flame.setRenderSetting', 'autoExposure3DStrength', 2.5),
  step(1600, 'flame.setRenderSetting', 'gamma', 3.19),
]

/** The same take, then a flight with a roll and back to orbit. */
const FLY_AND_ZOOM: RecordedAction[] = [
  ...ZOOM,
  step(2000, 'view.setFlyMode', true),
  step(2400, 'flame.setRenderSetting', 'camera3D.roll', FLOWN_ROLL),
  step(2800, 'flame.setRenderSetting', 'camera3D.theta', 5.82),
  step(3200, 'view.setFlyMode', false),
  step(3600, 'flame.setRenderSetting', 'camera3D.phi', 1.5707963267948966),
]

/** The exposure Auto exposure gives the end of ZOOM. */
const ZOOMED_EXPOSURE = -2.7 + 2.5 * Math.log(NEAR_RADIUS / REF_RADIUS)

function session3D(actions: RecordedAction[]): RecordedSession {
  return {
    version: SESSION_FORMAT_VERSION,
    app: { version: 'test', flameSchemaVersion: '1.0' },
    createdAt: new Date(0).toISOString(),
    initial: deepClone(examples.example34),
    actions,
    unnamedWriteCount: 0,
  }
}

/** The editor's camera hook and 3D camera over a store history, replaying
 *  steps the way the editor's replay does. */
function mountEditor(initial: FlameDescriptor) {
  const [flame, setFlame, history] = createStoreHistory(
    createStore(deepClone(initial)),
  )
  let ctx: CommandContext | undefined
  const surface = document.createElement('div')
  document.body.append(surface)
  render(() => {
    const camera = useWorkspaceCamera({
      flameDescriptor: flame,
      // MainWorkspace's setRenderSetting: a command on the open flame.
      setRenderSetting: (path, value) => {
        executeCommand('flame.setRenderSetting', ctx!, path, value)
      },
      timeline: {
        isDrivingView: () => false,
        resolveValueAtPath: () => null,
        currentFrame: () => 0,
      },
      setSilently: history.setSilently,
    })
    ctx = {
      flameDescriptor: () => flame,
      setFlameDescriptor: setFlame,
      timeline: { tracks: () => [], setPreviewHeld: () => false },
      view: {
        setQualityPreset: () => {},
        setAdaptiveFilter: () => {},
        setStochasticFilter: () => {},
        setFlyMode: camera.setFlyMode,
        setShowTimeline: () => {},
      },
    } as unknown as CommandContext
    const cam = () => flame.renderSettings.camera3D
    return (
      <ChangeHistoryContextProvider value={history}>
        <WheelZoomCamera3D
          theta={[() => cam().theta, camera.setFlameTheta]}
          phi={[() => cam().phi, camera.setFlamePhi]}
          radius={[() => cam().radius, camera.setFlameRadius]}
          target={[
            () => new Float32Array(cam().target),
            camera.setFlameTarget3D,
          ]}
          fov={[() => cam().fov, camera.setFlameFov]}
          roll={[() => cam().roll, camera.setFlameRoll]}
          flyMode={camera.flyMode}
          eventTarget={surface}
        />
      </ChangeHistoryContextProvider>
    )
  })
  const shown = () => deepClone(unwrap(flame))
  return {
    shown,
    apply(action: RecordedAction): FlameDescriptor {
      expect(
        executeReplayCommand(action.id, ctx!, ...deepClone(action.args)),
      ).toBe(true)
      return shown()
    },
    /** One glide frame, written as the live glide writes it. */
    show(frame: FlameDescriptor): FlameDescriptor {
      history.replaceSilently(frame)
      return shown()
    },
  }
}

const GLIDE_TS = [0.25, 0.5, 0.75]

describe('the artwork video of a 3D take', () => {
  it('ends on the exposure the editor ends on', () => {
    const driver = createReplayVideoDriver(session3D(ZOOM))
    const end = driver.advanceTo(ZOOM.length - 1).flame.renderSettings

    expect(end.exposure).toBeCloseTo(ZOOMED_EXPOSURE, 10)
    expect(end.exposure).toBeCloseTo(-4.617500572648273, 10)
  })

  it('ends on the level horizon the editor ends on, after a flight', () => {
    const driver = createReplayVideoDriver(session3D(FLY_AND_ZOOM))
    const end = driver.advanceTo(FLY_AND_ZOOM.length - 1).flame.renderSettings

    expect(driver.advanceTo(6).flame.renderSettings.camera3D.roll).toBe(
      FLOWN_ROLL,
    )
    expect(end.camera3D.roll).toBe(0)
    expect(end.exposure).toBeCloseTo(ZOOMED_EXPOSURE, 10)
  })

  it('starts on the exposure the take started with, and follows once the distance moves', () => {
    const flame = deepClone(examples.example34)
    Object.assign(flame.renderSettings, {
      autoExposure3D: true,
      autoExposure3DBase: 0.5,
      autoExposure3DStrength: 1,
      autoExposure3DRefRadius: 2,
    })
    const live = mountEditor(flame)
    // An agent's exposure. The slider would move the rule's base with it.
    const initial = live.apply(
      step(0, 'flame.setRenderSetting', 'exposure', 1.25),
    )
    const actions = [
      step(400, 'flame.setRenderSetting', 'gamma', 3.19),
      step(800, 'flame.setRenderSetting', 'camera3D.radius', NEAR_RADIUS),
    ]
    const driver = createReplayVideoDriver({ ...session3D(actions), initial })

    expect(driver.reset().flame.renderSettings.exposure).toBe(1.25)
    actions.forEach((action, index) => {
      expect(driver.advanceTo(index).flame).toEqual(live.apply(action))
    })
    expect(driver.advanceTo(1).flame.renderSettings.exposure).toBeCloseTo(
      0.5 + Math.log(NEAR_RADIUS / 2),
      10,
    )
  })

  it('shows the flame the editor replay shows after every step', () => {
    const session = session3D(FLY_AND_ZOOM)
    const driver = createReplayVideoDriver(session)
    const editor = mountEditor(driver.session.initial)

    expect(driver.reset().flame).toEqual(editor.shown())
    FLY_AND_ZOOM.forEach((action, index) => {
      const shown = editor.apply(action)
      expect({ index, flame: driver.advanceTo(index).flame }).toEqual({
        index,
        flame: shown,
      })
    })
  })

  it('shows the settled flame on every glide frame, as the editor does', () => {
    const session = session3D(FLY_AND_ZOOM)
    const glides = {
      glideMs: FLY_AND_ZOOM.map(() => 600),
      glideTiers: FLY_AND_ZOOM.map(() => 'full' as const),
    }
    const driver = createReplayVideoDriver(session, glides)
    const editor = mountEditor(driver.session.initial)

    FLY_AND_ZOOM.forEach((action, index) => {
      const before = editor.shown()
      const settled = editor.apply(action)
      // A glide refuses a 3D flame, so the editor's lands on the step at once
      // (flame/glide/runtime.ts `start`) and no glide moves a 3D distance.
      expect(isGlideRefusal(planGlide(before, settled))).toBe(true)
      for (const t of GLIDE_TS) {
        expect({ index, t, flame: driver.advanceTo(index, t).flame }).toEqual({
          index,
          t,
          flame: settled,
        })
      }
    })
  })

  it('keeps an exposure set by hand while the distance holds, as the editor does', () => {
    const actions = [
      ...FLY_AND_ZOOM.slice(0, 3),
      step(1000, 'flame.setRenderSetting', 'exposure', 1.25),
      step(1400, 'flame.setRenderSetting', 'gamma', 3.19),
    ]
    const driver = createReplayVideoDriver(session3D(actions))
    const editor = mountEditor(driver.session.initial)

    actions.forEach((action, index) => {
      expect(driver.advanceTo(index).flame).toEqual(editor.apply(action))
    })
    expect(
      driver.advanceTo(actions.length - 1).flame.renderSettings.exposure,
    ).toBe(1.25)
  })
})
