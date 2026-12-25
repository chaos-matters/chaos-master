/**
 * The worlds commands run in, and what each of them may do.
 *
 * The same commands run in the editor, in a replay over it, in the artwork
 * export, in the synthesis sandbox, in a duel seat and in the Home portal.
 * Each world hands them a `CommandContext` of its own. The parts a world can
 * do without are optional there, and a part that was merely missing used to be
 * found out later, one leak at a time: a replay that opened the export dialog,
 * an export that flipped the viewer's Glide switch.
 *
 * So every context is built here, and a world names every such part: it gives
 * its own, or it says `DENIED`. A new optional part in `CommandContext` or in
 * its timeline does not compile until each world has decided. What each one
 * decided is written down in worlds.test.ts. Optional members deeper down
 * (`audio.loadBundledTrack`, `view.showTimeline`) stay optional: a world that
 * gives its own audio may still leave one out without a word.
 */
import { APART_FROM_LIVE_GLIDE } from '@/flame/glide/runtime'
import type { CommandContext } from './types'

/** This world has no such part; a command that needs it does nothing there.
 *  `seatId` is the exception: a command without one records as the viewer's, so
 *  a world that denies it runs its commands unrecorded. */
export const DENIED = Symbol('denied')
type Denied = typeof DENIED

/** `T` with every optional part named: given, or denied. */
type Declared<T> = {
  [K in keyof T]-?: undefined extends T[K]
    ? Exclude<T[K], undefined> | Denied
    : T[K]
}

/** Everything a world says about itself. The modal is no optional part, yet
 *  only the editor has one to open. */
export type WorldDeclaration = Omit<
  Declared<CommandContext>,
  'timeline' | 'modal'
> & {
  timeline: Declared<CommandContext['timeline']>
  modal: CommandContext['modal'] | Denied
}

/** What a command finds in place of a denied part it reads without asking.
 *  An absent Glide part would mean the viewer's (commands/builtins/glide.ts). */
const STAND_INS: Readonly<Record<string, unknown>> = {
  modal: { open: () => {} },
  ...APART_FROM_LIVE_GLIDE,
}

/** `declared` without its denied parts. */
function granted(declared: object): object {
  const parts = Object.entries(declared).flatMap(([name, part]) => {
    if (part !== DENIED) return [[name, part]]
    return Object.hasOwn(STAND_INS, name) ? [[name, STAND_INS[name]]] : []
  })
  return Object.fromEntries(parts)
}

/** The context of a world, from what it declares. */
export function createCommandWorld(world: WorldDeclaration): CommandContext {
  const timeline = granted(world.timeline)
  return granted({ ...world, timeline }) as CommandContext
}

type OptionalKey<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never
}[keyof T]

/** What a world decides about: every optional part, and the modal. */
export type WorldPart = OptionalKey<CommandContext> | 'modal'
export type TimelinePart = OptionalKey<CommandContext['timeline']>

/** This world uses the live workspace's own part. */
export const LIVE = Symbol('live')

type Choice = typeof LIVE | Denied

/** `live` without the parts `choices` denies. */
function narrowed(live: object, choices: object): object {
  const denied = Object.entries(choices).filter(([, part]) => part === DENIED)
  return granted({ ...live, ...Object.fromEntries(denied) })
}

/**
 * The context of a world over the live workspace: the same document, and of
 * everything else only what `parts` lets through.
 */
export function narrowCommandWorld(
  live: CommandContext,
  parts: Record<WorldPart, Choice> & { timeline: Record<TimelinePart, Choice> },
): CommandContext {
  const { timeline, ...rest } = parts
  return {
    ...narrowed(live, rest),
    timeline: narrowed(live.timeline, timeline),
  } as CommandContext
}
