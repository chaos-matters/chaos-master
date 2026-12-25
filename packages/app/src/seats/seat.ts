import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { vec2f } from 'typegpu/data'
import { clamp } from 'typegpu/std'
import { pushNarration } from '@/arcade/narration'
import { executeCommand } from '@/commands/registry'
import { createCommandWorld, DENIED } from '@/commands/worlds'
import { camera3DDefault, MAX_CAMERA_ZOOM_VALUE, MIN_CAMERA_ZOOM_VALUE, } from '@/flame/schema/flameSchema'
import { recorderStream } from '@/recorder/recorder'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createTimelineState } from '@/utils/timeline'
import { clearWebMcpContext } from '@/webmcp/contextBridge'
import { DEFAULT_SEAT } from './seatId'
import type { Accessor, Setter, Signal } from 'solid-js'
import type { v2f } from 'typegpu/data'
import type { Vec3 } from 'wgpu-matrix'
import type { SeatId } from './seatId'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { RecorderStream } from '@/recorder/recorder'
import type { ChangeHistory, HistorySetter } from '@/utils/createStoreHistory'
import type { TimelineState } from '@/utils/timeline'

/**
 * One editing unit: a flame with its history and timeline, a recorder stream,
 * and a CommandContext over them.
 *
 * The workspace is the `player` seat and is deliberately NOT built from this —
 * wrapping 7871 lines of MainWorkspace would be the large refactor the split-
 * screen design exists to avoid. This builds the seats that have no editor
 * chrome of their own: today the duel's rival, later anything that needs a
 * second live flame.
 *
 * The camera lives inside the flame (`renderSettings.camera`), exactly as the
 * workspace keeps it, so a camera move is an ordinary recorded command rather
 * than a signal the log cannot see.
 */
export interface Seat {
  readonly id: SeatId
  flame: Accessor<FlameDescriptor>
  history: ReturnType<typeof createStoreHistory<FlameDescriptor>>[2]
  timeline: TimelineState
  stream: RecorderStream
  ctx: CommandContext
  zoom: Accessor<number>
  setZoom: Setter<number>
  position: Accessor<v2f>
  setPosition: Setter<v2f>
  /**
   * The 3D camera, in the shape `WheelZoomCamera3D` binds.
   *
   * Always present, whatever the flame's dimension: the seat reads and writes
   * `renderSettings.camera3D`, which the schema fills with `camera3DDefault`
   * for every flame. A 2D seat simply never mounts the camera that uses it.
   */
  camera3D: Seat3DCamera
  dispose(): void
}

export type Seat3DCamera = {
  theta: Signal<number>
  phi: Signal<number>
  radius: Signal<number>
  target: Signal<Vec3>
  fov: Signal<number>
  roll: Signal<number>
}

export function createSeat(id: SeatId, initial: FlameDescriptor): Seat {
  return createRoot((disposeRoot) => {
    const stream = recorderStream(id)
    const [flame, setFlame, history] = createStoreHistory<FlameDescriptor>(
      createStore(deepClone(initial)),
      {
        // Deliberately NOT journaled. The app-wide undo journal is what lets
        // one Ctrl+Z arbitrate between the workspace's flame and its timeline;
        // a seat with no keyboard of its own joining it would put the rival's
        // edits inside the viewer's undo stack.
        journal: false,
        onEntryPushed: (description, fromPreview) => {
          stream.reportDocumentWrite(description, fromPreview)
        },
        onPreviewStarted: () => {
          stream.notePreviewStarted()
        },
      },
    )
    const timeline = createTimelineState({ seatId: id, journal: false })

    const zoom = () => flame.renderSettings.camera.zoom
    const position = () => vec2f(...flame.renderSettings.camera.position)
    const camera3D = () => flame.renderSettings.camera3D ?? camera3DDefault

    const ctx: CommandContext = createSeatCommandContext({
      id,
      flame: () => flame,
      setFlame,
      timeline,
      history,
    })

    // Defined after ctx because they dispatch through it; same shape as the
    // workspace's own camera setters, which resolve the updater against the
    // current value so the recorded action carries a concrete number.
    const setZoom = ((value: number | ((previous: number) => number)) => {
      const current = flame.renderSettings.camera.zoom
      const next = clamp(
        typeof value === 'function' ? value(current) : value,
        MIN_CAMERA_ZOOM_VALUE,
        MAX_CAMERA_ZOOM_VALUE,
      )
      executeCommand('flame.setRenderSetting', ctx, 'camera.zoom', next)
      return flame.renderSettings.camera.zoom
    }) as Setter<number>
    const setPosition = ((value: v2f | ((previous: v2f) => v2f)) => {
      const current = vec2f(...flame.renderSettings.camera.position)
      const next = typeof value === 'function' ? value(current) : value
      executeCommand('flame.setRenderSetting', ctx, 'camera.position', [
        next.x,
        next.y,
      ])
      return vec2f(...flame.renderSettings.camera.position)
    }) as Setter<v2f>

    /*
     * The 3D six, derived and dispatched exactly as the 2D pair above: read
     * through the store so a seat's camera IS its flame's camera, write
     * through `flame.setRenderSetting` so the move is recorded and replays.
     * The workspace builds its own five the same way (`makeCamera3DSetter`);
     * `target` is a vec3 and stays bespoke, as it does there.
     */
    const scalar3D = (
      field: 'theta' | 'phi' | 'radius' | 'fov' | 'roll',
    ): Signal<number> => [
      () => camera3D()[field],
      (value: number | ((previous: number) => number)) => {
        const current = camera3D()[field]
        const next = typeof value === 'function' ? value(current) : value
        executeCommand('flame.setRenderSetting', ctx, `camera3D.${field}`, next)
        return camera3D()[field]
      },
    ]
    const target3D: Signal<Vec3> = [
      () => new Float32Array(camera3D().target),
      (value: Vec3 | ((previous: Vec3) => Vec3)) => {
        const current = new Float32Array(camera3D().target) as Vec3
        const next = typeof value === 'function' ? value(current) : value
        executeCommand('flame.setRenderSetting', ctx, 'camera3D.target', [
          next[0],
          next[1],
          next[2],
        ])
        return new Float32Array(camera3D().target) as Vec3
      },
    ]
    const seatCamera3D: Seat3DCamera = {
      theta: scalar3D('theta'),
      phi: scalar3D('phi'),
      radius: scalar3D('radius'),
      target: target3D,
      fov: scalar3D('fov'),
      roll: scalar3D('roll'),
    }

    ctx.zoom = zoom
    ctx.setZoom = setZoom
    ctx.position = position
    ctx.setPosition = setPosition

    return {
      id,
      flame: () => flame,
      history,
      timeline,
      stream,
      ctx,
      zoom,
      setZoom,
      position,
      setPosition,
      camera3D: seatCamera3D,
      dispose: () => {
        stream.cancel()
        // The bridge is a module-level map: a context left behind here points
        // at a disposed root for the rest of the page's life.
        clearWebMcpContext(id)
        disposeRoot()
      },
    }
  })
}

/**
 * The CommandContext for a seat with no editor chrome.
 *
 * Same shape the Home portal builds (see components/Home/portalScript.ts),
 * but over a real history and a real timeline. The parts it denies are denied
 * on purpose: a seat has no hub to open, no dock, and no panels, and every
 * command guards on their presence.
 */
export function createSeatCommandContext(seat: {
  id?: SeatId
  flame: Accessor<FlameDescriptor>
  setFlame: HistorySetter<FlameDescriptor>
  timeline: TimelineState
  history?: Pick<
    ChangeHistory<FlameDescriptor>,
    'undo' | 'redo' | 'hasUndo' | 'hasRedo'
  >
}): CommandContext {
  const { timeline, history } = seat
  return createCommandWorld({
    seatId: seat.id ?? DEFAULT_SEAT,
    flameDescriptor: seat.flame,
    setFlameDescriptor: seat.setFlame,
    blendFlame: () => undefined,
    setBlendFlame: () => {},
    blendWeight: () => 0,
    setBlendWeight: () => {},
    pixelRatio: () => 1,
    setPixelRatio: () => 1,
    // Replaced by `createSeat` with the real camera accessors; a seat built
    // without them still satisfies the interface.
    zoom: () => 1,
    setZoom: () => 1,
    position: () => vec2f(0, 0),
    setPosition: () => vec2f(0, 0),
    sidebar: { open: () => false, setOpen: () => false },
    // A seat has one undo system, not two, so there is nothing to route
    // between and `seq` carries no meaning here. Without this `get_undo_state`
    // still answered — confidently, and wrongly, "nothing to undo".
    history:
      (history && {
        undo: history.undo,
        redo: history.redo,
        peekUndoTarget: () =>
          history.hasUndo() ? { system: 'flame', seq: null } : undefined,
        peekRedoTarget: () =>
          history.hasRedo() ? { system: 'flame', seq: null } : undefined,
      }) ??
      DENIED,
    timeline: {
      tracks: timeline.tracks,
      setTracks: timeline.setTracks,
      animationEnabled: timeline.animationEnabled,
      setAnimationEnabled: timeline.setAnimationEnabled,
      duration: () => timeline.config().endFrame,
      setDuration: (duration, coalesceId) => {
        timeline.updateConfigUndoable({ endFrame: duration }, coalesceId)
      },
      currentFrame: timeline.currentFrame,
      setCurrentFrame: (value: number | ((previous: number) => number)) => {
        const frame =
          typeof value === 'function' ? value(timeline.currentFrame()) : value
        timeline.goToFrame(frame)
        return timeline.currentFrame()
      },
      setPreviewHeld: timeline.setPreviewHeld,
      play: timeline.play,
      setLoop: (loop) => {
        timeline.updateConfigUndoable({ loop })
      },
      setFps: (fps, coalesceId) => {
        timeline.updateConfigUndoable({ fps }, coalesceId)
      },
      addKeyframe: (path, frame, value, easing, interp) => {
        timeline.addKeyframe(
          path,
          frame,
          value,
          easing as Parameters<typeof timeline.addKeyframe>[3],
          interp as Parameters<typeof timeline.addKeyframe>[4],
        )
      },
      pause: DENIED,
      isPlaying: DENIED,
      setAutoFps: DENIED,
      setTimeScale: DENIED,
      edit: DENIED,
    },
    camera: {
      center: () => {},
    },
    beforeCommand: DENIED,
    paletteRestoreColors: DENIED,
    withNewFlame: DENIED,
    director: DENIED,
    arena: DENIED,
    audio: DENIED,
    sonification: DENIED,
    view: DENIED,
    recorder: DENIED,
    exportJobs: DENIED,
    arcade: DENIED,
    // There is one agent, so one voice. The steps are the seat's own.
    narrate: pushNarration,
    log: recorderStream(seat.id ?? DEFAULT_SEAT),
    modal: DENIED,
    // A duel refuses transitions; the only glide is the viewer workspace's.
    glideSwitches: DENIED,
    glideRuntime: DENIED,
  })
}
