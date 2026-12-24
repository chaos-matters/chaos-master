import { tryAutoExposureBase } from '@/flame/autoExposureBase'
import { isSafeFlameEntityId, renderSettingsDefault, } from '@/flame/schema/flameSchema'
import { recorderStream } from '@/recorder/recorder'
import { DEFAULT_SEAT } from '@/seats/seatId'
import { IS_DEV } from '../defaults'
import type { CommandContext, FlameCommand, ReplayArgsValidator } from './types'
import type { ReplaySkip } from '@/recorder/replaySkip'

const commandRegistry = new Map<string, FlameCommand>()

export function registerCommand(cmd: FlameCommand): void {
  commandRegistry.set(cmd.id, cmd)
}

export function getCommand(id: string): FlameCommand | undefined {
  return commandRegistry.get(id)
}

export function getAllCommands(): FlameCommand[] {
  return [...commandRegistry.values()]
}

const MAX_REPLAY_ARG_DEPTH = 16
const MAX_REPLAY_ARG_NODES = 50_000
const MAX_REPLAY_ARRAY_LENGTH = 4096
const MAX_REPLAY_OBJECT_KEYS = 4096
const MAX_REPLAY_STRING_LENGTH = 65_536
const MAX_REPLAY_SCALAR_MAGNITUDE = 1_000_000
const MAX_REPLAY_METADATA_LENGTH = 16_384
const FORBIDDEN_PROPERTY_NAMES = new Set([
  '__proto__',
  'constructor',
  'prototype',
])

type ReplayArgGuard = (value: unknown) => boolean

function signature(...guards: ReplayArgGuard[]): ReplayArgsValidator {
  return (args) => {
    if (args.length !== guards.length) {
      return `expected exactly ${guards.length} argument${guards.length === 1 ? '' : 's'}`
    }
    return guards.every((guard, index) => guard(args[index]))
      ? undefined
      : 'arguments do not match the replay signature'
  }
}

function oneOfSignatures(
  ...validators: ReplayArgsValidator[]
): ReplayArgsValidator {
  return (args) =>
    validators.some((validator) => validator(args) === undefined)
      ? undefined
      : 'arguments do not match any replay signature'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isBoundedNumber(value: unknown): value is number {
  return isFiniteNumber(value) && Math.abs(value) <= MAX_REPLAY_SCALAR_MAGNITUDE
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isShortString(value: unknown, maxLength = 512): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= maxLength
  )
}

function hasSafePropertyName(value: string): boolean {
  if (FORBIDDEN_PROPERTY_NAMES.has(value)) return false
  for (let index = 0; index < value.length; index++) {
    if (value.charCodeAt(index) < 32) return false
  }
  return true
}

function isEntityId(value: unknown): value is string {
  return isSafeFlameEntityId(value)
}

function isEntityRef(value: unknown): boolean {
  return (
    isEntityId(value) ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 100_000)
  )
}

function isOptionalEntityRef(value: unknown): boolean {
  return value === null || value === undefined || isEntityRef(value)
}

function isSafePath(value: unknown): value is string {
  if (!isShortString(value, 512)) return false
  return value
    .split('.')
    .every(
      (segment) =>
        segment.length > 0 &&
        hasSafePropertyName(segment) &&
        segment.length <= 128,
    )
}

function isReplaySettingValue(value: unknown): boolean {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return typeof value !== 'string' || value.length <= 512
  }
  if (isBoundedNumber(value)) return true
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 4 &&
    value.every(isBoundedNumber)
  ) {
    return true
  }
  if (isPlainRecord(value)) {
    return Object.values(value).every(
      (v) =>
        isBoundedNumber(v) ||
        (Array.isArray(v) && v.every(isBoundedNumber)) ||
        typeof v === 'boolean' ||
        typeof v === 'string',
    )
  }
  return false
}

function defaultAtPath(path: string): unknown {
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

/** The base an exposure edit under Auto exposure records beside it. */
function isAutoExposureBase(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    tryAutoExposureBase(value) !== undefined &&
    Object.values(value).every(isBoundedNumber)
  )
}

function renderSettingArgs(args: readonly unknown[]): string | undefined {
  if (
    args.length === 3 &&
    args[0] === 'exposure' &&
    isAutoExposureBase(args[2])
  ) {
    return renderSettingArgs(args.slice(0, 2))
  }
  if (args.length !== 2 || !isSafePath(args[0])) {
    return 'render setting expects a safe path and value'
  }
  const expected = defaultAtPath(args[0])
  if (expected === undefined) {
    return `unknown render setting path "${args[0]}"`
  }
  if (args[1] === null) {
    return args[0] === 'backgroundColor'
      ? undefined
      : 'only automatic background colour may be cleared'
  }
  return isReplaySettingValue(args[1])
    ? undefined
    : 'render setting value is invalid'
}

function isAffine(value: unknown): boolean {
  if (!isPlainRecord(value)) return false
  const keys = Object.keys(value)
  const expected =
    keys.length === 12
      ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']
      : ['a', 'b', 'c', 'd', 'e', 'f']
  return (
    keys.length === expected.length &&
    expected.every((key) => isBoundedNumber(value[key]))
  )
}

function isVariationDescriptor(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    isShortString(value.type, 128) &&
    hasSafePropertyName(value.type)
  )
}

const noArgs = signature()
const oneBoolean = signature(isBoolean)
const oneNumber = signature(isBoundedNumber)
const oneRecord = signature(isPlainRecord)

function isMetadataPatch(value: unknown): boolean {
  if (!isPlainRecord(value)) return false
  const keys = Object.keys(value)
  return (
    keys.length > 0 &&
    keys.every(
      (key) =>
        (key === 'name' || key === 'author' || key === 'description') &&
        typeof value[key] === 'string' &&
        value[key].length <= MAX_REPLAY_METADATA_LENGTH,
    )
  )
}

/**
 * Explicit signatures for commands whose arguments are small scalar/data
 * shapes. Complex document payloads own a validator next to their command.
 * A command missing from both places is denied by default.
 */
const REPLAY_ARG_POLICIES: Readonly<Record<string, ReplayArgsValidator>> = {
  'camera.center': noArgs,
  'camera.zoomTo': signature(isFiniteNumber),
  'camera.zoomBy': signature(isFiniteNumber),
  'camera.panTo': signature(isBoundedNumber, isBoundedNumber),
  'camera.panBy': signature(isBoundedNumber, isBoundedNumber),
  'camera.frame': signature(isBoundedNumber, isBoundedNumber, isFiniteNumber),

  'view.setQualityPreset': signature(
    (value) =>
      value === 'low' ||
      value === 'mid' ||
      value === 'high' ||
      value === 'ultra',
  ),
  'view.setPixelRatio': signature(
    (value) => value === 1 || value === 0.5 || value === 0.25,
  ),
  'glide.setEnabled': oneBoolean,
  'glide.setQuality': signature(
    (value) =>
      value === 'auto' ||
      value === 'responsive' ||
      value === 'balanced' ||
      value === 'full',
  ),

  'view.setAdaptiveFilter': oneBoolean,
  'view.setStochasticFilter': oneBoolean,
  'view.setFlyMode': oneBoolean,
  'view.setShowTimeline': oneBoolean,

  'sidebar.open': oneOfSignatures(noArgs, oneBoolean),
  'sidebar.close': noArgs,
  'export.png': noArgs,
  'export.animation': noArgs,

  'audio.setEnabled': oneBoolean,
  'audio.setSource': signature((value) => value === 'file' || value === 'mic'),

  'flame.setRenderSetting': renderSettingArgs,
  'flame.setSkipIters': oneOfSignatures(
    noArgs,
    signature(
      (value) =>
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= MAX_REPLAY_SCALAR_MAGNITUDE,
    ),
  ),
  'flame.addTransform': signature(isShortString, isEntityId, isEntityId),
  'flame.removeTransform': signature(isOptionalEntityRef),
  'flame.setVariationWeight': signature(
    isEntityRef,
    isEntityRef,
    isBoundedNumber,
  ),
  'flame.addVariation': signature(isEntityRef, isShortString, isEntityId),
  'flame.setColorSpeed': signature(isEntityRef, isBoundedNumber),
  'flame.loadPreset': signature((value) => isShortString(value, 128)),
  'flame.setBlendWeight': signature(
    (value) => isFiniteNumber(value) && value >= 0 && value <= 1,
  ),
  // The weight is optional: takes recorded before a pick carried one have the
  // one-argument form, and the command's own rule decides their weight.
  'flame.setBlendFlame': oneOfSignatures(
    signature((value) => value === null || isPlainRecord(value)),
    signature(
      (value) => value === null || isPlainRecord(value),
      (value) => isFiniteNumber(value) && value >= 0 && value <= 1,
    ),
  ),
  'flame.setupMorph': oneRecord,
  'flame.updateRenderSettings': oneOfSignatures(
    oneRecord,
    signature(
      isPlainRecord,
      (value) => value === 'render' || value === 'randomizer',
    ),
  ),
  'flame.setProbability': signature(isEntityRef, isBoundedNumber),
  'flame.setAffine': signature(
    isEntityRef,
    (value) => value === 'pre' || value === 'post',
    (value) =>
      typeof value === 'string' &&
      value.length === 1 &&
      value >= 'a' &&
      value <= 'l',
    isBoundedNumber,
  ),
  'flame.setTransformColor': oneOfSignatures(
    signature(isEntityRef, isBoundedNumber, isBoundedNumber),
    signature(
      isEntityRef,
      isBoundedNumber,
      isBoundedNumber,
      (value) =>
        value === 'grid' ||
        value === 'x' ||
        value === 'y' ||
        value === 'randomize' ||
        value === 'card-randomize' ||
        value === 'reset',
    ),
  ),
  'flame.setExposure': oneOfSignatures(
    oneNumber,
    signature(isBoundedNumber, isAutoExposureBase),
  ),
  'flame.setVibrancy': oneNumber,
  'flame.setGamma': oneNumber,
  'flame.setContrast': oneNumber,
  'flame.setBackgroundColor': signature(
    isBoundedNumber,
    isBoundedNumber,
    isBoundedNumber,
  ),
  'flame.setDrawMode': signature(
    (value) => value === 'light' || value === 'paint',
  ),
  'flame.clearTransforms': noArgs,
  'flame.reset': noArgs,
  'flame.setVariationParams': signature(
    isEntityRef,
    isEntityRef,
    (value) => isShortString(value, 128) && hasSafePropertyName(value),
    isBoundedNumber,
  ),
  'flame.setTransformVisible': signature(isEntityRef, isBoolean),
  'flame.setVariationVisible': signature(isEntityRef, isEntityRef, isBoolean),
  'flame.setVariation': signature(
    isEntityRef,
    isEntityRef,
    isVariationDescriptor,
  ),
  'flame.deleteTransform': signature(isEntityRef, isEntityId),
  'flame.deleteVariation': signature(isEntityRef, isEntityRef),
  'flame.setFinalTransform': oneOfSignatures(
    signature((value) => value === null || isAffine(value)),
    signature(
      (value) => value === null || isAffine(value),
      (value) => value === 'grid' || value === 'randomize',
    ),
  ),
  'flame.setFinalAffine': signature(
    (value) =>
      typeof value === 'string' &&
      value.length === 1 &&
      value >= 'a' &&
      value <= 'l',
    isBoundedNumber,
  ),
  'flame.applyVariationSelection': signature(
    isEntityRef,
    isEntityRef,
    isAffine,
    isVariationDescriptor,
  ),
  'flame.setTransformAffine': oneOfSignatures(
    signature(
      isEntityRef,
      (value) => value === 'pre' || value === 'post',
      isAffine,
    ),
    signature(
      isEntityRef,
      (value) => value === 'pre' || value === 'post',
      isAffine,
      (value) => value === 'grid' || value === 'randomize' || value === 'reset',
    ),
  ),
  'flame.removePalette': oneRecord,
  'flame.setMetadata': oneOfSignatures(
    signature(
      (value) =>
        value === 'name' || value === 'author' || value === 'description',
      (value) =>
        typeof value === 'string' && value.length <= MAX_REPLAY_METADATA_LENGTH,
    ),
    signature(isMetadataPatch),
  ),
  'flame.setAllTransformColors': oneRecord,
}

export function hasExplicitReplayPolicy(command: FlameCommand): boolean {
  return (
    command.replayable === false ||
    command.validateReplayArgs !== undefined ||
    Object.hasOwn(REPLAY_ARG_POLICIES, command.id)
  )
}

/**
 * Describe a value the way an author would recognise it, without printing it.
 *
 * The offender is almost always `undefined` or `NaN` in one field of a large
 * payload, and the agent that sent it cannot see which. A type plus, for the
 * short ones, the value itself is enough to find it; anything longer is
 * summarised so an error message can never become a data dump.
 */
function describeBadValue(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'bigint') return `a bigint (${String(value)})`
  if (typeof value === 'function') return 'a function'
  if (typeof value === 'symbol') return 'a symbol'
  return typeof value
}

/**
 * Generic JSON-shape budget applied before any command-specific normalizer.
 *
 * Every rejection names the path that caused it. Without one the message is
 * un-actionable on a payload of any size: a Cinema agent that hit
 * "arguments must be finite JSON data" on a sixteen-track timeline bisected by
 * deleting fields and blamed an unrelated one, which cost it real steps.
 */
function replayArgBudgetError(root: unknown): string | undefined {
  const stack: { value: unknown; depth: number; path: string }[] = [
    { value: root, depth: 0, path: 'arguments' },
  ]
  const seen = new WeakSet<object>()
  let nodes = 0

  while (stack.length > 0) {
    const current = stack.pop()!
    nodes++
    if (nodes > MAX_REPLAY_ARG_NODES) return 'argument data is too large'
    if (current.depth > MAX_REPLAY_ARG_DEPTH) {
      return `argument data is nested too deeply at ${current.path}`
    }

    const value = current.value
    if (
      value === null ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      continue
    }
    if (typeof value === 'string') {
      if (value.length > MAX_REPLAY_STRING_LENGTH) {
        return `an argument string is too long at ${current.path} (${value.length} characters, limit ${MAX_REPLAY_STRING_LENGTH})`
      }
      continue
    }
    if (typeof value !== 'object') {
      return `arguments must be finite JSON data: ${current.path} is ${describeBadValue(value)}`
    }

    if (seen.has(value)) {
      return `arguments must not contain cycles, and ${current.path} points back into the payload`
    }
    seen.add(value)
    if (Array.isArray(value)) {
      if (value.length > MAX_REPLAY_ARRAY_LENGTH) {
        return `an argument array is too long at ${current.path} (${value.length} items, limit ${MAX_REPLAY_ARRAY_LENGTH})`
      }
      for (const [index, item] of value.entries()) {
        stack.push({
          value: item,
          depth: current.depth + 1,
          path: `${current.path}[${index}]`,
        })
      }
      continue
    }

    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      return `arguments must contain plain JSON objects only, and ${current.path} is not one`
    }
    const entries = Object.entries(value)
    if (entries.length > MAX_REPLAY_OBJECT_KEYS) {
      return `an argument object has too many fields at ${current.path} (${entries.length} fields, limit ${MAX_REPLAY_OBJECT_KEYS})`
    }
    for (const [key, item] of entries) {
      stack.push({
        value: item,
        depth: current.depth + 1,
        path: `${current.path}.${key}`,
      })
    }
  }
  return undefined
}

/** Why `cmd` refuses `args` as normalized, or undefined when it accepts. */
function refusalOf(
  cmd: FlameCommand,
  ctx: CommandContext,
  finalArgs: unknown[],
): string | undefined {
  const refusal = cmd.rejectArgs?.(ctx, finalArgs)
  if (refusal !== undefined) console.warn(`[cmd] ${cmd.id} refused: ${refusal}`)
  return refusal
}

/** Whether a live command ran, and why not. */
export type CommandRun = { ran: true } | { ran: false; refusal: string }

function runCommand(
  cmd: FlameCommand,
  ctx: CommandContext,
  args: unknown[],
): CommandRun {
  const finalArgs = cmd.normalizeArgs ? cmd.normalizeArgs(ctx, args) : args
  const refusal = refusalOf(cmd, ctx, finalArgs)
  if (refusal !== undefined) return { ran: false, refusal }
  // The seat decides which log the action lands in. Everything the workspace
  // dispatches carries no seat and therefore lands in the player's, which is
  // what every caller before duels meant.
  recorderStream(ctx.seatId ?? DEFAULT_SEAT).recordCommandExecution(
    cmd,
    finalArgs,
    () => {
      cmd.execute(ctx, ...finalArgs)
    },
  )
  return { ran: true }
}

/**
 * Run a command from the app. False when nothing ran: the id is unknown, or
 * the command refused its arguments (`rejectArgs`).
 */
export function executeCommand(
  id: string,
  ctx: CommandContext,
  ...args: unknown[]
): boolean {
  return runLiveCommand(id, ctx, args).ran
}

/** `executeCommand` for a caller that passes the refusal on. */
export function runLiveCommand(
  id: string,
  ctx: CommandContext,
  args: unknown[],
): CommandRun {
  const cmd = commandRegistry.get(id)
  if (!cmd) {
    if (IS_DEV) console.warn(`Command "${id}" not found in registry`)
    return { ran: false, refusal: 'no such command' }
  }
  // Timed replay can own a long-lived undo preview while it waits between
  // steps. Every live command — including timeline/audio/view-only commands
  // that never touch flame history — takes the workspace back before it runs,
  // except a switch that only shapes later changes (`presentationSwitch`).
  // `executeReplayCommand` intentionally skips this live-dispatch hook.
  // A command that refuses its arguments changes nothing, so it hands
  // nothing back either: it is asked before the hook, and asked again after
  // it by `runCommand`, against the state the hook leaves.
  if (!cmd.presentationSwitch) {
    if (cmd.rejectArgs) {
      const finalArgs = cmd.normalizeArgs ? cmd.normalizeArgs(ctx, args) : args
      const refusal = refusalOf(cmd, ctx, finalArgs)
      if (refusal !== undefined) return { ran: false, refusal }
    }
    ctx.beforeCommand?.()
  }
  if (IS_DEV) console.info('[cmd:execute]', id, 'args:', ...args)
  return runCommand(cmd, ctx, args)
}

/** Validate one canonical recorded action without touching workspace state. */
export function preflightReplayCommand(
  id: string,
  args: readonly unknown[],
): string | undefined {
  const cmd = commandRegistry.get(id)
  if (!cmd) return `Unknown replay command "${id}"`
  if (cmd.replayable === false) return `${cmd.label} is not replayable`
  const validator =
    cmd.validateReplayArgs ??
    (Object.hasOwn(REPLAY_ARG_POLICIES, id)
      ? REPLAY_ARG_POLICIES[id]
      : undefined)
  if (!validator) return `${cmd.label} has no explicit replay policy`
  return replayArgBudgetError(args) ?? validator(args)
}

/**
 * Validate one command an agent is about to run live.
 *
 * The replay policy is the right standard — whatever the agent runs is
 * recorded, and a recorded action has to survive replay — but it must be
 * applied to the args that will actually be recorded, which is what
 * `normalizeArgs` produces. Checking the raw args instead makes every command
 * whose whole job is normalization unreachable: `flame.mutate` mints its seed
 * there, `sonification.setEnabled` turns a boolean into the bounded snapshot
 * replay needs, and both refuse an agent that passes exactly what their own
 * argument shape advertises.
 *
 * The size guard still runs first, on the raw args, so nothing hostile is
 * allocated before it — which is the reason `preflightReplayCommand` checks
 * before normalizing on the replay path, and that path is unchanged.
 */
export function preflightLiveCommand(
  id: string,
  ctx: CommandContext,
  args: readonly unknown[],
): { error: string } | { args: unknown[] } {
  const cmd = commandRegistry.get(id)
  if (!cmd) return { error: `Unknown command "${id}"` }
  if (cmd.replayable === false)
    return { error: `${cmd.label} is not replayable` }
  // A step only a recording writes. Its description says what to call
  // instead, so the refusal carries it rather than a generic "no".
  if (cmd.agentCallable === false) {
    return { error: `${cmd.label} is not a live command. ${cmd.description}` }
  }
  const validator =
    cmd.validateReplayArgs ??
    (Object.hasOwn(REPLAY_ARG_POLICIES, id)
      ? REPLAY_ARG_POLICIES[id]
      : undefined)
  if (!validator) return { error: `${cmd.label} has no explicit replay policy` }
  const budgetError = replayArgBudgetError(args)
  if (budgetError !== undefined) return { error: budgetError }
  let normalized: unknown[]
  try {
    normalized = cmd.normalizeArgs
      ? cmd.normalizeArgs(ctx, [...args])
      : [...args]
  } catch (error) {
    return {
      error: `Could not prepare arguments: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  const policyError = replayArgBudgetError(normalized) ?? validator(normalized)
  if (policyError !== undefined) return { error: policyError }
  // What the editor would refuse, the agent hears about before anything runs:
  // no step is spent, nothing is recorded, and the reason comes back.
  const refusal = cmd.rejectArgs?.(ctx, normalized)
  return refusal === undefined
    ? { args: normalized }
    : { error: `${cmd.label} refused: ${refusal}` }
}

/**
 * Execute one action loaded from a `.steps.json` file.
 *
 * Unlike ordinary in-app dispatch, this rejects unknown commands and applies
 * size/domain checks before `normalizeArgs`, where an attacker-sized value
 * could otherwise allocate before a command's execute-time guard runs.
 *
 * True when the step ran, false when it cannot be replayed (an unknown
 * command, args no policy accepts, a throw), and a `ReplaySkip` when its
 * command refused it (`rejectArgs`). A skip is the step that used to run as
 * nothing: the command returned without a change, so a take that played on
 * past it still does.
 */
export function executeReplayCommand(
  id: string,
  ctx: CommandContext,
  ...args: unknown[]
): boolean | ReplaySkip {
  const cmd = commandRegistry.get(id)
  const commandError = preflightReplayCommand(id, args)
  if (commandError !== undefined) {
    console.warn(`[recorder] Rejected ${id}: ${commandError}`)
    return false
  }
  if (!cmd) return false
  try {
    // The recorded args are already normalized, so the command is asked
    // about exactly what it would run.
    const refusal = cmd.rejectArgs?.(ctx, args)
    if (refusal !== undefined) {
      console.warn(`[recorder] Skipped ${id}: ${refusal}`)
      return { skipped: refusal }
    }
    // Normal dispatch canonicalized these args before recording. Re-running
    // normalizeArgs here could mint fresh ids or allocate hostile sizes.
    cmd.execute(ctx, ...args)
    return true
  } catch (error) {
    console.warn(`[recorder] Replay command ${id} failed`, error)
    return false
  }
}
