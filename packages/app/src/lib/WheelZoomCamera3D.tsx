import { batch, createEffect, createMemo, createSignal, onCleanup, } from 'solid-js'
import { vec3 } from 'wgpu-matrix'
import { pilotOwnsKeyboard } from '@/arcade/pilot'
import { useChangeHistory } from '@/contexts/ChangeHistoryContext'
import { MAX_ORBIT_RADIUS, MIN_ORBIT_RADIUS } from '@/flame/schema/flameSchema'
import { Camera3D } from '@/lib/Camera3D'
import { useCamera3D } from '@/lib/Camera3DContext'
import { cameraBasis, rollAdjustLookDelta } from '@/lib/cameraMath'
import { useCanvas } from '@/lib/CanvasContext'
import { NO_SHIFT } from '@/lib/canvasFraming'
import { rollAfterFlyModeChange } from '@/lib/flyModeRoll'
import { createDragHandler } from '@/utils/createDragHandler'
import { createPinchHandler } from '@/utils/createPinchHandler'
import type { Accessor, ParentProps, Signal } from 'solid-js'
import type { Vec3 } from 'wgpu-matrix'
import type { ViewShift } from '@/lib/canvasFraming'

const ORBIT_SENSITIVITY = 0.005
const SCROLL_SENSITIVITY = 0.001
const KEY_PAN_SPEED = 1.3 // Camera pan speed (units per second at radius = 1)
// Fly-mode look sensitivity (radians per pixel of pointer movement).
const FLY_LOOK_SENSITIVITY = 0.005
// Fly-mode roll speed (radians per second while holding Q/E).
const FLY_ROLL_SPEED = 1.6
// Multiplier applied to fly speed per wheel notch.
const FLY_SPEED_WHEEL_STEP = 1.0015
const FLY_SPEED_RANGE: [number, number] = [0.05, 20]
// Pan speed scales with the orbit radius (so it feels right at any zoom), but
// the radius is clamped to this range first so panning is never absurdly fast
// when far out or painfully slow when zoomed in close.
const PAN_RADIUS_RANGE: [number, number] = [1, 12]
// Movement keys (always camera-controlled in 3D) and fly-only keys.
const MOVE_KEYS = new Set([
  'w',
  's',
  'a',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
])
// Fly-only keys: Q/E roll, Space/C move up/down (along the camera's local up).
const FLY_KEYS = new Set(['q', 'e', ' ', 'c'])

/**
 * Whether a key press is the focused control's, not the camera's.
 *
 * Text fields were always exempt. A focused `role="slider"` is the same case:
 * the duel's scrub fields nudge on the arrow keys, and this handler — bound
 * on `window`, in the capture phase — was orbiting the flame on the very same
 * press, so a nudge to an X offset also turned the camera. So is an item of
 * an open menu, which the arrow keys and Space work.
 */
export function keyBelongsToTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  const role = target.getAttribute('role')
  if (role === 'slider' || role === 'menuitem') return true
  return (target as HTMLElement).isContentEditable
}

type WheelZoomCamera3DProps = {
  theta: Signal<number>
  phi: Signal<number>
  radius: Signal<number>
  target: Signal<Vec3>
  fov: Signal<number>
  eventTarget?: HTMLElement
  interactive?: () => boolean
  /** When true, controls switch to first-person fly navigation. */
  flyMode?: Accessor<boolean>
  /** Movement-speed multiplier for fly mode (also scrubbed via scroll). */
  flySpeed?: Signal<number>
  /** Camera roll around the view direction (radians). Q/E adjust it in fly mode. */
  roll?: Signal<number>
  /**
   * The view's framing shift, in clip units (Camera3D.viewShift). Every
   * gesture here moves the camera by pointer deltas, never by where the
   * pointer is, so none of them needs to know it.
   */
  viewShift?: () => ViewShift
}

export function createSpherical(
  initTheta: number,
  initPhi: number,
  initRadius: number,
  initTarget: Vec3,
  initFov: number,
  initRoll = 0,
) {
  const [theta, setTheta] = createSignal(initTheta)
  const [phi, setPhi] = createSignal(initPhi)
  const [radius, setRadius] = createSignal(initRadius)
  const [target, setTarget] = createSignal(initTarget)
  const [fov, setFov] = createSignal(initFov)
  const [roll, setRoll] = createSignal(initRoll)

  return {
    theta: [theta, setTheta] as Signal<number>,
    phi: [phi, setPhi] as Signal<number>,
    radius: [radius, setRadius] as Signal<number>,
    target: [target, setTarget] as Signal<Vec3>,
    fov: [fov, setFov] as Signal<number>,
    roll: [roll, setRoll] as Signal<number>,
  }
}

export function WheelZoomCamera3D(props: ParentProps<WheelZoomCamera3DProps>) {
  const { canvas } = useCanvas()
  const el = createMemo(() => props.eventTarget ?? canvas)
  const changeHistory = useChangeHistory()
  // An accessor, not an inline `??` in the JSX (see WheelZoomCamera2D).
  const viewShift = () => props.viewShift?.() ?? NO_SHIFT

  let _clipToWorld: ((pos: Vec3) => Vec3) | undefined

  const position = createMemo(() => {
    const t = props.theta[0]()
    const p = props.phi[0]()
    const r = props.radius[0]()
    const tgt = props.target[0]()
    const x = tgt[0]! + r * Math.sin(p) * Math.sin(t)
    const y = tgt[1]! + r * Math.cos(p)
    const z = tgt[2]! + r * Math.sin(p) * Math.cos(t)
    return new Float32Array([x, y, z])
  })

  /** Orbit radius clamped to a sane range for scaling pan speed. */
  function panRadius(): number {
    const [min, max] = PAN_RADIUS_RANGE
    return Math.max(min, Math.min(max, props.radius[0]()))
  }

  // Wheel-zoom commits its preview on a debounce. The timer must be stored
  // and cleared: an uncleared timer commits MID-GESTURE — chopping a long
  // zoom into fragments, and prematurely committing an orbit/pan/pinch that
  // started within the debounce window (every later move then records its
  // own history entry).
  let wheelDebounceTimer: ReturnType<typeof setTimeout> | undefined
  const cancelPendingWheelCommit = () => {
    clearTimeout(wheelDebounceTimer)
    wheelDebounceTimer = undefined
  }

  const startOrbit = createDragHandler((initEvent) => {
    // The gesture owns the preview now; a pending wheel commit would chop it.
    cancelPendingWheelCommit()
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera orbit')
    }
    return {
      onPointerMove(event) {
        const dx = event.clientX - initEvent.clientX
        const dy = event.clientY - initEvent.clientY
        props.theta[1]((t) => t - dx * ORBIT_SENSITIVITY)
        props.phi[1]((p) => {
          const next = p - dy * ORBIT_SENSITIVITY
          return Math.max(0.01, Math.min(Math.PI - 0.01, next))
        })
        initEvent = event
      },
      onDone() {
        if (changeHistory.isPreviewing()) {
          changeHistory.commit()
        }
      },
    }
  })

  const startPanning = createDragHandler(
    (initEvent) => {
      cancelPendingWheelCommit()
      if (!changeHistory.isPreviewing()) {
        changeHistory.startPreview('Camera pan')
      }
      return {
        onPointerMove(event) {
          const dx = event.clientX - initEvent.clientX
          const dy = event.clientY - initEvent.clientY
          const tgt = props.target[0]()
          const pos = position()
          const fwd = new Float32Array([
            tgt[0]! - pos[0]!,
            tgt[1]! - pos[1]!,
            tgt[2]! - pos[2]!,
          ])
          const ff0 = fwd[0]!
          const ff1 = fwd[1]!
          const ff2 = fwd[2]!
          const fLen = Math.sqrt(ff0 * ff0 + ff1 * ff1 + ff2 * ff2)
          fwd[0] = ff0 / fLen
          fwd[1] = ff1 / fLen
          fwd[2] = ff2 / fLen
          const up = [0, 1, 0] as const
          const rgt = new Float32Array([
            ff1 * up[2] - ff2 * up[1],
            ff2 * up[0] - ff0 * up[2],
            ff0 * up[1] - ff1 * up[0],
          ])
          const rg0 = rgt[0]!
          const rg1 = rgt[1]!
          const rg2 = rgt[2]!
          const rLen = Math.sqrt(rg0 * rg0 + rg1 * rg1 + rg2 * rg2)
          rgt[0] = rg0 / rLen
          rgt[1] = rg1 / rLen
          rgt[2] = rg2 / rLen
          const camUp = new Float32Array([
            rg1 * ff2 - rg2 * ff1,
            rg2 * ff0 - rg0 * ff2,
            rg0 * ff1 - rg1 * ff0,
          ])
          const cu0 = camUp[0]!
          const cu1 = camUp[1]!
          const cu2 = camUp[2]!
          const panSpeed = panRadius() * 0.001
          props.target[1]((tgt) => {
            const rx = rg0 * -dx * panSpeed + cu0 * dy * panSpeed
            const ry = rg1 * -dx * panSpeed + cu1 * dy * panSpeed
            const rz = rg2 * -dx * panSpeed + cu2 * dy * panSpeed
            return new Float32Array([tgt[0]! + rx, tgt[1]! + ry, tgt[2]! + rz])
          })
          initEvent = event
        },
        onDone() {
          if (changeHistory.isPreviewing()) {
            changeHistory.commit()
          }
        },
      }
    },
    // Pan is driven by the middle (1) and right (2) mouse buttons; left-drag
    // is reserved for orbit. Touch panning is handled separately via pinch.
    { button: [1, 2] },
  )

  // Fly-mode look: turn the view about a fixed eye. We keep the spherical
  // angles but, after rotating them, move the target so the camera position
  // stays put — turning the head instead of orbiting the subject. `dx`/`dy` are
  // pointer movement deltas in pixels.
  function applyLook(dx: number, dy: number) {
    const eye = position()
    const r = props.radius[0]()
    // Rotate the pointer delta into the camera's rolled frame so "mouse right"
    // always turns around the camera's own up axis. Without this, any roll makes
    // mouse-look veer off in a wrong direction.
    const { dRight, dUp } = rollAdjustLookDelta(dx, dy, props.roll?.[0]() ?? 0)
    const nextTheta = props.theta[0]() - dRight * FLY_LOOK_SENSITIVITY
    const nextPhi = Math.max(
      0.01,
      Math.min(Math.PI - 0.01, props.phi[0]() + dUp * FLY_LOOK_SENSITIVITY),
    )
    // offset = eye - target = r · dir(theta, phi)
    const ox = r * Math.sin(nextPhi) * Math.sin(nextTheta)
    const oy = r * Math.cos(nextPhi)
    const oz = r * Math.sin(nextPhi) * Math.cos(nextTheta)
    batch(() => {
      props.theta[1](nextTheta)
      props.phi[1](nextPhi)
      props.target[1](
        () => new Float32Array([eye[0]! - ox, eye[1]! - oy, eye[2]! - oz]),
      )
    })
  }

  // Drag-to-look fallback (used when pointer lock isn't engaged/available).
  const startFlyLook = createDragHandler((initEvent) => {
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera look')
    }
    return {
      onPointerMove(event) {
        applyLook(
          event.clientX - initEvent.clientX,
          event.clientY - initEvent.clientY,
        )
        initEvent = event
      },
      onDone() {
        if (changeHistory.isPreviewing()) {
          changeHistory.commit()
        }
      },
    }
  })

  // --- Pointer lock (first-person mouselook) ---------------------------------
  // While locked the cursor is captured and raw mouse movement drives the look,
  // so you fly wherever you point — the standard web FPS interaction.
  function isPointerLocked(): boolean {
    return document.pointerLockElement === el()
  }

  function onMouseMove(ev: MouseEvent) {
    if (!isPointerLocked()) return
    // A pointer captured before the agent took the screen would keep turning
    // the camera under it, as edits no recorded command made. Hand it back.
    // Not the key gate's (arcade/lockKeyGate.ts): this is the pointer, and
    // stays when WP9 takes the per-listener key checks out.
    if (pilotOwnsKeyboard()) {
      document.exitPointerLock()
      return
    }
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera look')
    }
    applyLook(ev.movementX, ev.movementY)
  }

  function onPointerLockChange() {
    if (!isPointerLocked() && changeHistory.isPreviewing()) {
      // Released (Esc / focus loss) — settle the look into history.
      changeHistory.commit()
    }
  }

  function requestFlyLook(ev: PointerEvent) {
    const target = el()
    const lock = (target as Element & { requestPointerLock?: () => unknown })
      .requestPointerLock
    if (typeof lock !== 'function') {
      startFlyLook(ev) // pointer lock unsupported — fall back to drag
      return
    }
    try {
      const result = lock.call(target) as Promise<void> | undefined
      // Some browsers reject if the gesture is stale — fall back to drag.
      void result?.catch?.(() => {
        startFlyLook(ev)
      })
    } catch {
      startFlyLook(ev)
    }
  }

  function onWheel(ev: WheelEvent) {
    ev.preventDefault()
    // In fly mode the wheel adjusts movement speed instead of zooming.
    if (props.flyMode?.() && props.flySpeed) {
      const [, setFlySpeed] = props.flySpeed
      setFlySpeed((s) =>
        Math.max(
          FLY_SPEED_RANGE[0],
          Math.min(
            FLY_SPEED_RANGE[1],
            s * Math.pow(FLY_SPEED_WHEEL_STEP, -ev.deltaY),
          ),
        ),
      )
      return
    }
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera zoom')
    }
    props.radius[1]((r) =>
      Math.max(
        MIN_ORBIT_RADIUS,
        Math.min(MAX_ORBIT_RADIUS, r * (1 + ev.deltaY * SCROLL_SENSITIVITY)),
      ),
    )
    cancelPendingWheelCommit()
    wheelDebounceTimer = setTimeout(() => {
      wheelDebounceTimer = undefined
      changeHistory.commit()
    }, 300)
  }

  const startPinch = createPinchHandler((initEvent) => {
    // createPinchHandler already rejects degenerate gestures, but prevDistance
    // is state this consumer holds, so guard it here too -- the 2D camera has
    // done so since 0d239a45 and this one did not, which is how a two-finger
    // tap wrote NaN into camera3D.radius.
    if (!Number.isFinite(initEvent.distance) || initEvent.distance <= 0) {
      return
    }
    let prevDistance = initEvent.distance
    cancelPendingWheelCommit()
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera pinch')
    }
    return {
      onPinchMove(event) {
        if (
          !Number.isFinite(event.distance) ||
          event.distance <= 0 ||
          prevDistance <= 0
        ) {
          return
        }
        const ratio = event.distance / prevDistance
        if (!Number.isFinite(ratio) || ratio <= 0) {
          return
        }
        props.radius[1]((r) =>
          Math.max(MIN_ORBIT_RADIUS, Math.min(MAX_ORBIT_RADIUS, r / ratio)),
        )
        prevDistance = event.distance
      },
      onDone() {
        if (changeHistory.isPreviewing()) {
          changeHistory.commit()
        }
      },
    }
  })

  function onPointerDown(ev: PointerEvent) {
    if (props.flyMode?.()) {
      // While the pointer is locked, mouselook is driven by mousemove — ignore
      // the click itself.
      if (isPointerLocked()) return
      if (ev.button === 1 || ev.button === 2) {
        ev.preventDefault()
        startPanning(ev)
        return
      }
      // Left-click captures the mouse for first-person look (drag fallback).
      ev.preventDefault()
      requestFlyLook(ev)
      return
    }
    // Orbit mode: middle/right pan, left orbit.
    if (ev.button === 1 || ev.button === 2) {
      ev.preventDefault()
      startPanning(ev)
    } else {
      startOrbit(ev)
    }
  }

  function onContextMenu(ev: MouseEvent) {
    ev.preventDefault()
  }

  /** Camera right/up/forward axes from current spherical coords + roll. With
   *  roll = 0 this matches the old fixed-world-up axes; roll rotates right/up
   *  around forward so movement (and the view's up) follow the roll. */
  function getCameraAxes() {
    const t = props.theta[0]()
    const p = props.phi[0]()
    // Forward = target - position (look direction).
    const forward = vec3.fromValues(
      -Math.sin(p) * Math.sin(t),
      -Math.cos(p),
      -Math.sin(p) * Math.cos(t),
    )
    return cameraBasis(forward, props.roll?.[0]() ?? 0)
  }

  const activeKeys = new Set<string>()
  let keyLoopId: number | null = null
  let lastTime = 0

  function startKeyLoop() {
    if (keyLoopId !== null) return
    if (!changeHistory.isPreviewing()) {
      changeHistory.startPreview('Camera pan')
    }
    lastTime = globalThis.performance.now()
    keyLoopId = requestAnimationFrame(keyLoop)
  }

  function keyLoop(now: number) {
    if (activeKeys.size === 0) {
      keyLoopId = null
      changeHistory.commit()
      return
    }

    const deltaTime = (now - lastTime) / 1000 // in seconds
    lastTime = now

    const { right, up, forward } = getCameraAxes()

    if (props.flyMode?.()) {
      // First-person flight: W/S along the look direction, A/D strafe, Space/C up
      // and down along the camera's LOCAL up (roll-aware), Q/E roll. Moving the
      // target translates the whole camera since the eye is derived from it.
      const speed =
        // Clamp the radius (panRadius) so fly speed doesn't crawl to ~0 when
        // zoomed in very close — otherwise you can't fly back out.
        panRadius() * KEY_PAN_SPEED * (props.flySpeed?.[0]() ?? 1) * deltaTime
      let fwd = 0
      let strafe = 0
      let rise = 0
      if (activeKeys.has('w') || activeKeys.has('arrowup')) fwd += speed
      if (activeKeys.has('s') || activeKeys.has('arrowdown')) fwd -= speed
      if (activeKeys.has('d') || activeKeys.has('arrowright')) strafe += speed
      if (activeKeys.has('a') || activeKeys.has('arrowleft')) strafe -= speed
      if (activeKeys.has(' ')) rise += speed
      if (activeKeys.has('c')) rise -= speed

      if (fwd !== 0 || strafe !== 0 || rise !== 0) {
        props.target[1]((tgt) => {
          return new Float32Array([
            tgt[0]! + forward[0]! * fwd + right[0]! * strafe + up[0]! * rise,
            tgt[1]! + forward[1]! * fwd + right[1]! * strafe + up[1]! * rise,
            tgt[2]! + forward[2]! * fwd + right[2]! * strafe + up[2]! * rise,
          ])
        })
      }

      // Q/E roll the camera around the view direction.
      let rollDelta = 0
      const rollStep = FLY_ROLL_SPEED * deltaTime
      if (activeKeys.has('e')) rollDelta += rollStep
      if (activeKeys.has('q')) rollDelta -= rollStep
      if (rollDelta !== 0 && props.roll) {
        props.roll[1]((r) => r + rollDelta)
      }

      keyLoopId = requestAnimationFrame(keyLoop)
      return
    }

    const speed = panRadius() * KEY_PAN_SPEED * deltaTime
    let dx = 0
    let dy = 0

    if (activeKeys.has('w') || activeKeys.has('arrowup')) dy += speed
    if (activeKeys.has('s') || activeKeys.has('arrowdown')) dy -= speed
    if (activeKeys.has('a') || activeKeys.has('arrowleft')) dx -= speed
    if (activeKeys.has('d') || activeKeys.has('arrowright')) dx += speed

    if (dx !== 0 || dy !== 0) {
      props.target[1]((tgt) => {
        return new Float32Array([
          tgt[0]! + right[0]! * dx + up[0]! * dy,
          tgt[1]! + right[1]! * dx + up[1]! * dy,
          tgt[2]! + right[2]! * dx + up[2]! * dy,
        ])
      })
    }

    keyLoopId = requestAnimationFrame(keyLoop)
  }

  function onKeyDown(ev: KeyboardEvent) {
    // The camera is the agent's while it owns the screen: a pan here became a
    // history entry no recorded command made. Nothing is claimed.
    // Redundant since the key gate (arcade/lockKeyGate.ts) swallows every key
    // under the screen lock before any listener runs, and hands this listener
    // the keyup of a key held as the lock starts; kept until WP9 takes these
    // checks out one at a time, each with its own test.
    if (pilotOwnsKeyboard()) {
      activeKeys.clear()
      return
    }
    if (keyBelongsToTarget(ev.target)) return

    const key = ev.key.toLowerCase()
    // Modifier combos (e.g. Ctrl+D theme toggle) are app shortcuts, not camera
    // movement. Also drop any in-progress movement for this key: if it was held
    // and a modifier joins (or the key repeats modified), the matching keyup can
    // be swallowed by the shortcut/focus change and leave the key stuck.
    if (ev.ctrlKey || ev.metaKey || ev.altKey) {
      activeKeys.delete(key)
      return
    }

    // Q/E (ascend/descend) only steer the camera while flying.
    const flying = props.flyMode?.() === true
    if (MOVE_KEYS.has(key) || (flying && FLY_KEYS.has(key))) {
      ev.preventDefault()
      // While flying we fully claim the key over page-level handlers and
      // extensions (e.g. Vimium's single-key `d`) so movement is reliable. In
      // orbit mode we only preventDefault, leaving the event for menus/pickers.
      if (flying) ev.stopImmediatePropagation()
      activeKeys.add(key)
      startKeyLoop()
    }
  }

  function onKeyUp(ev: KeyboardEvent) {
    const key = ev.key.toLowerCase()
    if (
      props.flyMode?.() === true &&
      (MOVE_KEYS.has(key) || FLY_KEYS.has(key))
    ) {
      // Mirror the keydown claim so the release isn't swallowed either.
      ev.stopImmediatePropagation()
    }
    if (activeKeys.has(key)) {
      activeKeys.delete(key)
    }
  }

  // If the window loses focus (alt-tab, devtools, a view transition) we won't
  // receive the keyup — drop all held keys so the camera doesn't drift forever.
  function onBlur() {
    activeKeys.clear()
  }

  createEffect(() => {
    const eventTarget = el()
    if (props.interactive?.() === false) {
      return
    }
    eventTarget.addEventListener('pointerdown', onPointerDown)
    eventTarget.addEventListener('contextmenu', onContextMenu)
    eventTarget.addEventListener('touchmove', startPinch, { passive: false })
    eventTarget.addEventListener('wheel', onWheel, { passive: false })
    // Capture phase + stopImmediatePropagation lets the camera win movement
    // keys over page-level extension handlers (Vimium etc.).
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onBlur)
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('pointerlockchange', onPointerLockChange)
    onCleanup(() => {
      eventTarget.removeEventListener('pointerdown', onPointerDown)
      eventTarget.removeEventListener('contextmenu', onContextMenu)
      eventTarget.removeEventListener('touchmove', startPinch)
      eventTarget.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
      if (isPointerLocked()) document.exitPointerLock()
      if (keyLoopId !== null) {
        cancelAnimationFrame(keyLoopId)
        keyLoopId = null
      }
      activeKeys.clear()
      cancelPendingWheelCommit()
      if (changeHistory.isPreviewing()) {
        changeHistory.commit()
      }
    })
  })

  // Leaving fly mode releases the captured mouse and re-levels the roll
  // (lib/flyModeRoll.ts, which the artwork replay video runs too). Tracked via
  // a transition flag so we never zero an animated/initial roll — only the
  // fly→orbit handoff resets it.
  let wasFlying = false
  createEffect(() => {
    const flying = props.flyMode?.() === true
    if (!flying && isPointerLocked()) {
      document.exitPointerLock()
    }
    const roll = rollAfterFlyModeChange(wasFlying, flying)
    if (roll !== undefined) {
      props.roll?.[1](roll)
    }
    wasFlying = flying
  })

  return (
    <Camera3D
      position={position()}
      target={props.target[0]()}
      fov={props.fov[0]()}
      roll={props.roll?.[0]() ?? 0}
      viewShift={viewShift()}
    >
      {(() => {
        const { js } = useCamera3D()
        _clipToWorld = js.worldToClip
        return null
      })()}
      {props.children}
    </Camera3D>
  )
}
