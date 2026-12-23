/**
 * The colour a similarity is written in: close, related or far. The light theme
 * has darker ones (colors.css); the fallbacks are the dark theme's.
 */
export function similarityColor(percent: number): string {
  if (percent >= 85) return 'var(--color-match-close, #4caf50)'
  if (percent >= 60) return 'var(--color-match-related, #ffc107)'
  return 'var(--color-match-far, #f44336)'
}
