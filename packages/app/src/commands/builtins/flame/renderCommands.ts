import { autoExposureRebase, tryAutoExposureBase, } from '@/flame/autoExposureBase'
import { applyColorMapToFlame } from '@/flame/colorMap'
import { MAX_SKIP_ITERS_VALUE, tryValidateFlame, } from '@/flame/schema/flameSchema'
import { tryValidateTransformColorSnapshot } from '@/recorder/schema'
import { deepClone } from '@/utils/clone'
import { registerCommand } from '../../registry'
import { num, str } from '../describeArgs'
import { heldFirstArg, heldSetting, projectRenderSetting, } from '../settingDomain'
import { isPlainRecord, tryValidatePalette } from './helpers'
import type { CommandContext } from '../../types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

registerCommand({
  id: 'flame.setSkipIters',
  describe: ([iters]) => {
    const n = num(iters, 0)
    return n === undefined
      ? 'Set the skipped iterations'
      : `Skipped iterations: ${n}`
  },
  label: 'Set Skip Iters',
  description: `Set the number of initial skip iterations (a whole number, 0-${MAX_SKIP_ITERS_VALUE})`,
  normalizeArgs: heldFirstArg('skipIters'),
  execute(ctx, iters?: unknown) {
    const value = heldSetting(ctx, 'skipIters', iters, 1)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.skipIters = value
    })
  },
})

function mergeRenderSettingsPatch(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...current,
    ...patch,
  }
  if (patch.camera && typeof patch.camera === 'object') {
    merged.camera = {
      ...(current.camera as Record<string, unknown> | undefined),
      ...(patch.camera as Record<string, unknown>),
    }
  }
  if (patch.camera3D && typeof patch.camera3D === 'object') {
    merged.camera3D = {
      ...(current.camera3D as Record<string, unknown> | undefined),
      ...(patch.camera3D as Record<string, unknown>),
    }
  }
  return merged
}

/** The flame with `settings` merged into its render settings, or undefined
 *  when the result does not validate. */
function patchedFlame(
  ctx: CommandContext,
  settings: object,
): FlameDescriptor | undefined {
  const candidate = deepClone(ctx.flameDescriptor())
  candidate.renderSettings = mergeRenderSettingsPatch(
    candidate.renderSettings ?? {},
    deepClone(settings) as Record<string, unknown>,
  ) as unknown as FlameDescriptor['renderSettings']
  return tryValidateFlame(candidate)
}

registerCommand({
  id: 'flame.updateRenderSettings',
  label: 'Update Render Settings',
  description: 'Merge a partial render-settings object into the flame',
  coalesceKey: ([settings, origin]) =>
    isPlainRecord(settings)
      ? `${typeof origin === 'string' ? origin : 'legacy'}:${Object.keys(settings).sort().join(',')}`
      : undefined,
  // A patch that sets the exposure under Auto exposure moves the rule's base
  // too, unless it names one: the sidebar's slider relies on it. The take
  // records the whole patch, as it always did for the slider.
  normalizeArgs(ctx, [settings, ...origin]) {
    if (!isPlainRecord(settings) || 'autoExposure3DBase' in settings) {
      return [settings, ...origin]
    }
    const after = mergeRenderSettingsPatch(
      ctx.flameDescriptor().renderSettings,
      settings,
    ) as FlameDescriptor['renderSettings']
    const base = autoExposureRebase(after, settings.exposure)
    return [base ? { ...settings, ...base } : settings, ...origin]
  },
  rejectArgs: (ctx, [settings]) =>
    settings === null ||
    typeof settings !== 'object' ||
    patchedFlame(ctx, settings)
      ? undefined
      : 'the settings are not valid for this flame',
  execute(ctx, settings?: unknown) {
    if (settings === null || typeof settings !== 'object') {
      throw new Error('[cmd] flame.updateRenderSettings: not an object')
    }
    const patch = deepClone(settings) as Record<string, unknown>
    const currentSettings = (ctx.flameDescriptor().renderSettings ??
      {}) as Record<string, unknown>
    const validated = patchedFlame(ctx, settings)
    if (!validated) return
    if (
      patch.camera ||
      patch.camera3D ||
      currentSettings.dimensions === 3 ||
      patch.dimensions === 3
    ) {
      ctx.timeline.setPreviewHeld?.(false)
    }
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings = deepClone(validated.renderSettings)
    }, 'Render Settings')
  },
})

registerCommand({
  id: 'flame.setExposure',
  describe: ([value]) => {
    const n = num(value, 3)
    return n === undefined ? 'Set the exposure' : `Exposure: ${n}`
  },
  label: 'Set Exposure',
  description: 'Set the flame exposure value',
  // Under Auto exposure the take records the base the edit moved to, so it
  // replays as it ran. A take made before holds no base and keeps its own.
  normalizeArgs: (ctx, args) => {
    const [value] = heldFirstArg('exposure')(ctx, args)
    const base = autoExposureRebase(ctx.flameDescriptor().renderSettings, value)
    return base ? [value, base] : [value]
  },
  execute(ctx, value?: unknown, recordedBase?: unknown) {
    const v = heldSetting(ctx, 'exposure', value, 0.25)
    const base = tryAutoExposureBase(recordedBase)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.exposure = v
      if (base) Object.assign(draft.renderSettings, base)
    })
  },
})

registerCommand({
  id: 'flame.setVibrancy',
  describe: ([value]) => {
    const n = num(value, 3)
    return n === undefined ? 'Set the vibrancy' : `Vibrancy: ${n}`
  },
  label: 'Set Vibrancy',
  description: 'Set the flame vibrancy value',
  normalizeArgs: heldFirstArg('vibrancy'),
  execute(ctx, value?: unknown) {
    const v = heldSetting(ctx, 'vibrancy', value, 0.5)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.vibrancy = v
    })
  },
})

registerCommand({
  id: 'flame.setGamma',
  describe: ([value]) => {
    const n = num(value, 3)
    return n === undefined ? 'Set the gamma' : `Gamma: ${n}`
  },
  label: 'Set Gamma',
  description: 'Set the flame gamma value',
  normalizeArgs: heldFirstArg('gamma'),
  execute(ctx, value?: unknown) {
    const v = heldSetting(ctx, 'gamma', value, 2.2)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.gamma = v
    })
  },
})

registerCommand({
  id: 'flame.setContrast',
  describe: ([value]) => {
    const n = num(value, 3)
    return n === undefined ? 'Set the contrast' : `Contrast: ${n}`
  },
  label: 'Set Contrast',
  description: 'Set the flame contrast value',
  normalizeArgs: heldFirstArg('contrast'),
  execute(ctx, value?: unknown) {
    const v = heldSetting(ctx, 'contrast', value, 1)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.contrast = v
    })
  },
})

registerCommand({
  id: 'flame.setBackgroundColor',
  describe: ([r, g, b]) => {
    const to255 = (c: unknown) =>
      typeof c === 'number' ? Math.round(Math.min(1, Math.max(0, c)) * 255) : 0
    return `Background: rgb(${to255(r)}, ${to255(g)}, ${to255(b)})`
  },
  label: 'Set Background Color',
  description: 'Set the background color (RGB, values 0-1)',
  normalizeArgs: (ctx, args) =>
    args.map((channel, index) =>
      index < 3
        ? projectRenderSetting(ctx, `backgroundColor.${index}`, channel)
        : channel,
    ),
  execute(ctx, r?: unknown, g?: unknown, b?: unknown) {
    const cr = heldSetting(ctx, 'backgroundColor.0', r, 0)
    const cg = heldSetting(ctx, 'backgroundColor.1', g, 0)
    const cb = heldSetting(ctx, 'backgroundColor.2', b, 0)
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.backgroundColor = [cr, cg, cb]
    })
  },
})

registerCommand({
  id: 'flame.setDrawMode',
  describe: ([mode]) => `Draw mode: ${mode === 'paint' ? 'paint' : 'light'}`,
  label: 'Set Draw Mode',
  description: 'Set the render draw mode (light or paint)',
  execute(ctx, mode?: unknown) {
    const m = typeof mode === 'string' && mode === 'paint' ? 'paint' : 'light'
    ctx.setFlameDescriptor((draft) => {
      draft.renderSettings.drawMode = m
    })
  },
})

registerCommand({
  id: 'flame.applyPalette',
  describe: ([palette]) => {
    const name =
      palette !== null && typeof palette === 'object' && 'name' in palette
        ? str((palette as { name?: unknown }).name)
        : undefined
    return name === undefined ? 'Apply a palette' : `Apply palette: ${name}`
  },
  label: 'Apply Palette',
  description:
    'Recolour every transform from a palette and record the palette itself',
  validateReplayArgs(args) {
    return args.length === 1 && tryValidatePalette(args[0])
      ? undefined
      : 'apply palette expects one bounded palette'
  },
  rejectArgs: (_ctx, [palette]) =>
    tryValidatePalette(palette) ? undefined : 'not a valid palette',
  execute(ctx, palette?: unknown) {
    const next = tryValidatePalette(palette)
    if (!next) return
    ctx.setFlameDescriptor((draft) => {
      applyColorMapToFlame(draft, {
        id: next.id,
        name: next.name,
        entries: next.entries.map((entry) => ({ a: entry.a, b: entry.b })),
      })
      draft.renderSettings.palette = {
        id: next.id,
        name: next.name,
        entries: next.entries.map(({ id, position, a, b }) => ({
          id,
          position,
          a,
          b,
        })),
      }
    }, 'Apply Palette')
  },
})

registerCommand({
  id: 'flame.removePalette',
  describe: () => 'Remove the palette',
  label: 'Remove Palette',
  description:
    'Drop the palette, restoring the colours transforms had before it',
  validateReplayArgs(args) {
    return args.length === 1 && tryValidateTransformColorSnapshot(args[0])
      ? undefined
      : 'remove palette expects one bounded transform-colour snapshot'
  },
  rejectArgs: (_ctx, [restoreColors]) =>
    tryValidateTransformColorSnapshot(restoreColors)
      ? undefined
      : 'the colors to restore are not valid',
  execute(ctx, restoreColors?: unknown) {
    const saved = tryValidateTransformColorSnapshot(restoreColors)
    if (!saved) return
    ctx.setFlameDescriptor((draft) => {
      for (const [tid, transform] of Object.entries(draft.transforms)) {
        const color = saved[tid]
        if (color && Number.isFinite(color.x) && Number.isFinite(color.y)) {
          transform.color = { x: color.x, y: color.y }
        }
      }
      delete draft.renderSettings.palette
    }, 'Remove Palette')
  },
})
