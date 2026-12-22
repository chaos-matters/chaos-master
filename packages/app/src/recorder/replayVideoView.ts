/**
 * The artwork video world's view, with the two 3D camera rules the editor
 * runs around a take's steps.
 *
 * The take records neither rule as a step: the editor writes them as the steps
 * land, and its own replay gets them by running the editor again. The video
 * builds its frames from the take alone, so it runs them here, through the
 * functions the editor runs:
 *
 *  - Auto exposure on zoom (hooks/useWorkspaceCamera.ts) follows the camera's
 *    distance whenever a step moves the target. The flame the take starts from
 *    keeps its exposure: that is the one the person saw as they pressed
 *    Record. The document's distance only, never the timeline's pose of it,
 *    since the editor keeps the exposure while its timeline moves the camera.
 *  - Leaving fly mode levels the roll (lib/WheelZoomCamera3D.tsx), through the
 *    same command, and only on a 3D flame: the editor mounts its 3D camera
 *    only then.
 */
import { qualityPresets } from '@/components/Quality/QualityPresets'
import { autoExposure3D, followAutoExposure3D } from '@/flame/autoExposure3D'
import { rollAfterFlyModeChange } from '@/lib/flyModeRoll'
import type { SessionViewSnapshot } from './schema'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HistorySetter } from '@/utils/createStoreHistory'

export type ReplayVideoWorld = {
  view: () => SessionViewSnapshot
  flame: () => FlameDescriptor
  setFlameDescriptor: HistorySetter<FlameDescriptor>
  /** `flame.setRenderSetting` in the video's own world. */
  setRenderSetting: (path: string, value: unknown) => void
}

export type ReplayVideoView = {
  /** The world's `view` commands. */
  commands: NonNullable<CommandContext['view']>
  /** Run Auto exposure after a step, as the editor's camera hook would. */
  followAutoExposure: () => void
  /** Back to the flame the take starts from, on its own exposure. */
  restart: () => void
}

export function createReplayVideoView(
  world: ReplayVideoWorld,
): ReplayVideoView {
  /** The Auto exposure target the editor's camera hook last saw: like its
   *  memo, the rule writes only when that moves. */
  let exposureTarget: number | undefined

  function followAutoExposure(): void {
    const settings = world.flame().renderSettings
    const target = autoExposure3D(settings)
    if (target === exposureTarget) return
    exposureTarget = target
    const exposure = followAutoExposure3D(target, settings.exposure)
    if (exposure === undefined) return
    world.setFlameDescriptor((draft) => {
      draft.renderSettings.exposure = exposure
    })
  }

  const commands: ReplayVideoView['commands'] = {
    setQualityPreset: (key) => {
      if (key in qualityPresets) world.view().qualityPreset = key
    },
    setAdaptiveFilter: (enabled) => {
      world.view().adaptiveFilter = enabled
    },
    setStochasticFilter: (enabled) => {
      world.view().stochasticFilter = enabled
    },
    setFlyMode: (enabled) => {
      const view = world.view()
      const roll =
        world.flame().renderSettings.dimensions === 3
          ? rollAfterFlyModeChange(view.flyMode, enabled)
          : undefined
      view.flyMode = enabled
      if (roll !== undefined) world.setRenderSetting('camera3D.roll', roll)
    },
    setShowTimeline: (shown) => {
      world.view().showTimeline = shown
    },
  }

  function restart(): void {
    exposureTarget = autoExposure3D(world.flame().renderSettings)
  }

  restart()
  return { commands, followAutoExposure, restart }
}
