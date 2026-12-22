// A recorded step its command refused in the state a replay reached
// (`rejectArgs`): it changed nothing, so the replay marks it skipped, says
// why, and goes on, where an unknown command or a throw stops it. A leaf, so
// the command registry and the replay player can both name it.

export type ReplaySkip = { readonly skipped: string }

export function isReplaySkip(value: unknown): value is ReplaySkip {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { skipped?: unknown }).skipped === 'string'
  )
}
