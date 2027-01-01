import { cleanup, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { examples } from '@/flame/examples'
import { DiffViewContent } from './DiffViewModal'

afterEach(cleanup)

describe('DiffViewContent', () => {
  it('leaves the colour of the score’s number to the stylesheet', () => {
    // It was white inline, in both themes, on a bright amber.
    const [flameA, flameB] = [examples.benchmark, examples.sierpinskiTriangle]
    const { container } = render(() => (
      <DiffViewContent flameA={flameA} flameB={flameB} />
    ))
    const score = container.querySelector<HTMLElement>('[class*="scoreCircle"]')
    expect(score?.textContent).toMatch(/^\d+%$/)
    expect(score?.style.color).toBe('')
  })
})
