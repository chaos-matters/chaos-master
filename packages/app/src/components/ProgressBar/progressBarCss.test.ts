// The progress card's place beside the tablet deck, read from the stylesheet: jsdom lays nothing out.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('the export progress card beside the deck', () => {
  it('takes its place and its width from the part of the canvas the deck leaves', () => {
    const css = readFileSync(
      join(import.meta.dirname, 'ProgressBar.module.css'),
      'utf8',
    )
    const rule = /\.besideDeck \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toContain('position: absolute')
    expect(rule).toContain(
      'left: calc((100% - var(--trailing-cover, 0px)) / 2)',
    )
    expect(rule).toContain(
      'width: calc(100% - var(--trailing-cover, 0px) - 3rem)',
    )
    // The card's 320px floor would push it back over a wide deck.
    expect(rule).toContain('min-width: 0')
  })
})
