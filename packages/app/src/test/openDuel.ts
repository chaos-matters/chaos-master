// Puts a duel's stage over the editor for a test, recording neither side. `closeDuelView` (arcade/duel.ts) takes it down.
import { startDuel } from '@/arcade/duel'
import { examples } from '@/flame/examples'

export function openDuel(): void {
  const started = startDuel({
    rivalFlame: examples.example1,
    playerFlame: examples.example1,
    durationMs: 60_000,
    recording: 'none',
  })
  if (!started.ok) throw new Error(started.error)
}
