// A command refuses through `rejectArgs`, before it is recorded or run, so the
// caller learns that nothing happened: the editor's `executeCommand` returns
// false, an agent gets the reason, a replay marks the step skipped. A handler
// that warns on the console and returns instead reads as a success to all
// three. This walks the built-in commands and fails on a console warning that
// is not one of the few listed here, each with the reason it stays.
import { describe, expect, it } from 'vitest'

const SOURCES: Record<string, string> = import.meta.glob(
  ['./**/*.{ts,tsx}', '!./**/*.{test,spec}.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true },
)

/**
 * Warnings that are not an up-front refusal, by the text they start with,
 * each with why it stays. Empty today: every refusal is a `rejectArgs`.
 */
const KEPT: Readonly<Record<string, string>> = {}

/** The first string a `console.warn(` call is given, for every call. */
function warnings(source: string): string[] {
  const found: string[] = []
  const call = /console\.warn\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g
  for (const match of source.matchAll(call)) found.push(match[2] ?? '')
  const calls = source.match(/console\.warn\(/g)?.length ?? 0
  // A call whose message is not a literal would slip past the list.
  if (calls !== found.length) found.push('<a warning with no literal message>')
  return found
}

describe('built-in commands', () => {
  it('refuse through rejectArgs, not a console warning and a return', () => {
    const unlisted = Object.entries(SOURCES).flatMap(([file, source]) =>
      warnings(source)
        .filter(
          (message) =>
            !Object.keys(KEPT).some((kept) => message.startsWith(kept)),
        )
        .map((message) => `${file}: ${message}`),
    )
    expect(unlisted).toEqual([])
  })
})
