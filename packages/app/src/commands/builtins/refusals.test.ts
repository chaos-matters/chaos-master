// A command refuses through `rejectArgs`, before it is recorded or run, so the
// caller learns that nothing happened: the editor's `executeCommand` returns
// false, an agent gets the reason, a replay marks the step skipped. A handler
// that warns on the console and returns instead reads as a success to all
// three. This walks the built-in commands and fails on any console warning.
import { describe, expect, it } from 'vitest'

const SOURCES: Record<string, string> = import.meta.glob(
  ['./**/*.{ts,tsx}', '!./**/*.{test,spec}.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true },
)

describe('built-in commands', () => {
  it('refuse through rejectArgs, not a console warning and a return', () => {
    const found = Object.entries(SOURCES).flatMap(([file, source]) =>
      source
        .split('\n')
        .flatMap((line, index) =>
          line.includes('console.warn(') ? [`${file}:${index + 1}`] : [],
        ),
    )
    expect(found).toEqual([])
  })
})
