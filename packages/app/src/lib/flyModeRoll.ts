/**
 * The roll a 3D camera takes when fly mode changes from `wasFlying` to
 * `flying`, or undefined where it keeps its own.
 *
 * Leaving fly mode levels the horizon, so the orbit controls, which assume a
 * world-up horizon, behave again: roll only makes sense while flying. Only
 * that hand-off levels it, never an animated or initial roll. The editor's 3D
 * camera and the artwork replay video both run it.
 */
export function rollAfterFlyModeChange(
  wasFlying: boolean,
  flying: boolean,
): number | undefined {
  return wasFlying && !flying ? 0 : undefined
}
