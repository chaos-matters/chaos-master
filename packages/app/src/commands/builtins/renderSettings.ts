import { autoExposureRebase, tryAutoExposureBase, } from '@/flame/autoExposureBase'
import { ColorInitMode } from '@/flame/colorInitMode'
import { DrawMode } from '@/flame/drawMode'
import { PointInitMode } from '@/flame/pointInitMode'
import { renderSettingsDefault } from '@/flame/schema/flameSchema'
import { deepClone } from '@/utils/clone'
import * as v from '@/valibot'
import { registerCommand } from '../registry'
import { projectRenderSetting } from './settingDomain'
import type { CommandContext } from '../types'

/**
 * One command for every scalar render setting, addressed by the same
 * parameter-path vocabulary the timeline keyframes use (`gamma`, `exposure`,
 * `paletteSpeed`, …) and that the sliders already carry as
 * `data-parameter-path`.
 *
 * Twenty-odd near-identical `flame.setX` commands would say nothing extra: for
 * render settings the path IS the intent, it is already the app's shared name
 * for the parameter, and one command means a new setting needs no new command
 * to become recordable. Structural edits keep their own named commands, where
 * the intent is more than "this field took this value".
 */

/**
 * Resolve a dotted path against the schema defaults — the legal vocabulary.
 * Nested because the camera lives at `camera.zoom` / `camera3D.theta`, and
 * reading the shape from the DEFAULTS rather than the live document means an
 * optional setting the current flame happens to omit is still settable.
 * Returns the default value at that path, or undefined when the path is not
 * part of the vocabulary.
 */
function defaultAtPath(path: unknown): unknown {
  if (typeof path !== 'string' || path === '') return undefined
  let node: unknown = renderSettingsDefault
  for (const segment of path.split('.')) {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      return undefined
    }
    if (!(segment in node)) return undefined
    node = (node as Record<string, unknown>)[segment]
  }
  return node
}

/**
 * Settings whose value is a closed set of names. `typeof value === 'string'`
 * would accept "banana" for a draw mode, which then resolves to an undefined
 * implementation at render time.
 */
const STRING_SETTING_SCHEMAS: Record<string, v.GenericSchema<string>> = {
  drawMode: DrawMode,
  colorInitMode: ColorInitMode,
  pointInitMode: PointInitMode,
}

/**
 * `camera` and `camera3D` are containers, not settings: only their leaves are
 * addressable. Writing one wholesale (or clearing it) is refused, because the
 * renderer reads `camera.position` / `camera.zoom` unconditionally — a `{}`
 * or a missing camera is a crash on the next frame, and both are reachable
 * from a hand-edited `.steps.json`.
 */
function isContainerDefault(expected: unknown): boolean {
  return (
    expected !== null &&
    typeof expected === 'object' &&
    !Array.isArray(expected)
  )
}

/**
 * A value is acceptable when it matches the shape of the default at that
 * path. Replayed args cross a JSON boundary and hand-edited `.steps.json` is
 * an explicitly supported workflow, so this is where a wrong type is stopped
 * rather than written into the document.
 */
function matchesDefaultShape(path: string, expected: unknown, value: unknown) {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(value) &&
      value.length === expected.length &&
      value.every((entry) => Number.isFinite(entry))
    )
  }
  if (typeof expected === 'number') return Number.isFinite(value)
  const enumSchema = STRING_SETTING_SCHEMAS[path]
  if (enumSchema) return v.safeParse(enumSchema, value).success
  return typeof value === typeof expected
}

/** What a setting at `path` takes, for a refusal that says so. */
function shapeName(path: string, expected: unknown): string {
  if (Array.isArray(expected)) return `${expected.length} numbers`
  if (typeof expected === 'number') return 'a number'
  if (STRING_SETTING_SCHEMAS[path]) return 'one of its named modes'
  return `a ${typeof expected}`
}

/** A value as a refusal quotes it: short, whatever was sent. */
function quoted(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value)
  return text.length > 60 ? `${text.slice(0, 57)}...` : text
}

/** Why `flame.setRenderSetting` refuses `path` and `value`, or undefined. */
function renderSettingRefusal(
  path: unknown,
  value: unknown,
): string | undefined {
  if (typeof path !== 'string') return 'the setting name must be text'
  if (
    (path === 'camera3D' || path === 'camera') &&
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return undefined
  }
  const expected = defaultAtPath(path)
  if (expected === undefined || isContainerDefault(expected)) {
    return `${path} is not a render setting`
  }
  // `null` clears the setting instead of writing one, and only the
  // background has an "Auto" to go back to.
  if (value === null) {
    return path === 'backgroundColor' ? undefined : `${path} cannot be cleared`
  }
  return matchesDefaultShape(path, expected, value)
    ? undefined
    : `${path} takes ${shapeName(path, expected)}, not ${quoted(value)}`
}

/**
 * The tracks a held frame reads in place of each 2D camera setting. A pan or
 * zoom leaves the held frame only when one of them is keyframed, because only
 * then would the frame hide the edit. Otherwise the frame stays, and with it
 * its camera.rotation: leaving it would snap a turned view unturned in the
 * middle of the gesture, which then lands the pan somewhere else.
 */
const HELD_2D_CAMERA_TRACKS: ReadonlyMap<string, readonly string[]> = new Map([
  ['camera.position', ['camera.x', 'camera.y']],
  ['camera.zoom', ['camera.zoom']],
])

function tracksDriveAny(
  ctx: CommandContext,
  paths: readonly string[] | undefined,
): boolean {
  if (!paths) return false
  return ctx.timeline
    .tracks()
    .some((t) => paths.includes(t.parameterPath) && t.keyframes.length > 0)
}

registerCommand({
  id: 'flame.setRenderSetting',
  label: 'Set Render Setting',
  description:
    'Set a render setting by its parameter path (gamma, exposure, paletteSpeed, …)',
  // A drag re-fires onInput for the whole gesture; all of it is one undo step
  // live, so it is one action in the log too.
  coalesceKey: ([path]) => (typeof path === 'string' ? path : undefined),
  // "Set gamma", not "Set Render Setting" — the replay step list is only
  // readable if each step says which parameter it moved.
  describe: ([path, value]) =>
    typeof path === 'string'
      ? `Set ${path}${typeof value === 'number' ? ` to ${Number(value.toFixed(3))}` : ''}`
      : undefined,
  // The value that lands is the one the schema's domain allows, and that is
  // the one a take records (settingDomain.ts).
  // Exposure under Auto exposure also records the base it moved to, as
  // `flame.setExposure` does.
  normalizeArgs: (ctx, args) => {
    if (args.length < 2 || typeof args[0] !== 'string') return args
    const value = projectRenderSetting(ctx, args[0], args[1])
    const base =
      args[0] === 'exposure'
        ? autoExposureRebase(ctx.flameDescriptor().renderSettings, value)
        : undefined
    return base ? [args[0], value, base] : [args[0], value, ...args.slice(2)]
  },
  rejectArgs: (_ctx, [path, value]) => renderSettingRefusal(path, value),
  execute(ctx, path?: unknown, value?: unknown, recordedBase?: unknown) {
    if (renderSettingRefusal(path, value) !== undefined) return
    if (typeof path !== 'string') return

    if (
      path === 'camera3D' &&
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      ctx.timeline.setPreviewHeld?.(false)
      ctx.setFlameDescriptor((draft) => {
        if (!draft.renderSettings) {
          draft.renderSettings = deepClone(renderSettingsDefault)
        }
        const fallback =
          (defaultAtPath('camera3D') as Record<string, unknown>) ?? {}
        const existing = (draft.renderSettings.camera3D ?? fallback) as Record<
          string,
          unknown
        >
        draft.renderSettings.camera3D = {
          ...existing,
          ...(projectRenderSetting(ctx, 'camera3D', value) as Record<
            string,
            unknown
          >),
        } as unknown as NonNullable<typeof draft.renderSettings.camera3D>
      }, 'Set camera3D')
      return
    }

    if (
      path === 'camera' &&
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value)
    ) {
      ctx.timeline.setPreviewHeld?.(false)
      ctx.setFlameDescriptor((draft) => {
        if (!draft.renderSettings) {
          draft.renderSettings = deepClone(renderSettingsDefault)
        }
        const fallback =
          (defaultAtPath('camera') as Record<string, unknown>) ?? {}
        const existing = (draft.renderSettings.camera ?? fallback) as Record<
          string,
          unknown
        >
        draft.renderSettings.camera = {
          ...existing,
          ...(projectRenderSetting(ctx, 'camera', value) as Record<
            string,
            unknown
          >),
        } as unknown as NonNullable<typeof draft.renderSettings.camera>
      }, 'Set camera')
      return
    }

    // `null` clears the setting instead of writing one — the app's own
    // "Auto" background button deletes the key so the theme picks it, and a
    // recorded action needs a way to say that. (undefined arrives as null
    // through the JSON round-trip, so this is the same case.)
    if (value === null) {
      const segments = path.split('.')
      const leaf = segments.pop()
      if (leaf === undefined) return
      ctx.setFlameDescriptor((draft) => {
        let node = draft.renderSettings as unknown as Record<string, unknown>
        for (const segment of segments) {
          const next = node[segment]
          if (next === null || typeof next !== 'object') return
          node = next as Record<string, unknown>
        }
        delete node[leaf]
      }, `Clear ${path}`)
      return
    }
    // A camera edit the held timeline frame would hide takes ownership from
    // it: every 3D one, and a 2D pan or zoom whose track is keyframed
    // (HELD_2D_CAMERA_TRACKS). Keep this semantic inside the replayed command
    // rather than only in the live UI setters; otherwise the same recorded
    // pan/zoom can remain hidden behind timeline.previewHeld when played back.
    if (
      path.startsWith('camera3D.') ||
      tracksDriveAny(ctx, HELD_2D_CAMERA_TRACKS.get(path))
    ) {
      ctx.timeline.setPreviewHeld?.(false)
    }
    const segments = path.split('.')
    const leaf = segments.pop()
    if (leaf === undefined) return
    ctx.setFlameDescriptor((draft) => {
      // Shapes are checked above; the descriptor's per-key unions cannot be
      // expressed through dynamic keys.
      let node = draft.renderSettings as unknown as Record<string, unknown>
      const walked: string[] = []
      for (const segment of segments) {
        walked.push(segment)
        const next = node[segment]
        // A nested container the flame omits (camera3D on a 2D flame) is
        // created from its defaults rather than silently dropping the write.
        // Looked up by the walked prefix, not the bare segment, so this stays
        // correct if the vocabulary ever nests deeper than camera.zoom.
        if (next === null || typeof next !== 'object') {
          node[segment] = deepClone(defaultAtPath(walked.join('.')))
        }
        node = node[segment] as Record<string, unknown>
      }
      node[leaf] = projectRenderSetting(ctx, path, value)
      const base =
        path === 'exposure' ? tryAutoExposureBase(recordedBase) : undefined
      if (base) Object.assign(draft.renderSettings, base)
    }, `Set ${path}`)
  },
})
