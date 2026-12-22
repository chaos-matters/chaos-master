// The flame a main-canvas video shows: the open document as it was when the
// export started, through the camera the user steers where they may.
import { createEffect, createRoot, on } from 'solid-js'
import { autoExposure3D } from '@/flame/autoExposure3D'
import { cameraDuringExportEnabled } from '@/flame/renderStats'
import { deepClone } from './clone'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/** The settings a steered camera moves. */
const cameraOf = ({ camera, camera3D }: FlameDescriptor['renderSettings']) =>
  deepClone({ camera, ...(camera3D && { camera3D }) })

/**
 * `openFlame` is the open document and `write` its writer, which only
 * `putCameraBack` calls.
 */
export function createExportedFlame(
  openFlame: FlameDescriptor,
  write: (setter: (draft: FlameDescriptor) => void) => void,
) {
  // What the video shows from its first frame to its last, and what its file
  // carries, as a background export's does. Edits made while it renders stay
  // in the document and wait for the next export.
  const authored = deepClone(openFlame)
  // Where the user may steer, their moves go to the document's camera, and
  // the frame that renders takes the camera from there.
  const steering = cameraDuringExportEnabled()
  let stop: (() => void) | undefined

  return {
    authored,

    /** The flame a frame starts from, before its keyframes and its music. */
    forFrame(): FlameDescriptor {
      const flame = deepClone(authored)
      if (steering) {
        const { renderSettings } = flame
        Object.assign(renderSettings, cameraOf(openFlame.renderSettings))
        const exposure = autoExposure3D(renderSettings)
        if (exposure !== undefined) renderSettings.exposure = exposure
      }
      return flame
    },

    /**
     * Calls `redraw` with each steered move, until `stopFollowing`, so the
     * move shows in the frame that renders, not in the next. A pan reads the
     * pointer back through the camera on the canvas: with that one a frame
     * behind, every step of a drag moved by the whole drag so far.
     */
    followCamera(redraw: () => void): void {
      if (!steering) return
      stop = createRoot((dispose) => {
        const steered = () => cameraOf(openFlame.renderSettings)
        createEffect(on(steered, redraw, { defer: true }))
        return dispose
      })
    },
    stopFollowing(): void {
      stop?.()
    },

    /**
     * Steering is for the video: where the user steered, the document's
     * camera goes back to where it was before the export. The rest of the
     * document is the user's, edits made while it rendered included.
     */
    putCameraBack(): void {
      if (!steering) return
      write((draft) => {
        Object.assign(draft.renderSettings, cameraOf(authored.renderSettings))
      })
    },
  }
}
