/** The value a Solid setter would store: `next`, or what it makes of `current`. */
export function nextSetterValue<T>(current: T, next: T | ((value: T) => T)): T {
  return typeof next === 'function' ? (next as (value: T) => T)(current) : next
}
