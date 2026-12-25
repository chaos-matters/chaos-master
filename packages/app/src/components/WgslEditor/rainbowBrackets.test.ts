import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'
import { rainbowBracketPlugin } from './rainbowBrackets'

let view: EditorView | undefined

/** Every coloured range as `from-to colour`, in document order. */
function colouredRanges(doc: string): string[] {
  view = new EditorView({
    state: EditorState.create({ doc, extensions: [rainbowBracketPlugin] }),
  })
  const out: string[] = []
  view
    .plugin(rainbowBracketPlugin)!
    .decorations.between(0, doc.length, (from, to, mark) => {
      const spec = mark.spec as { attributes: { style: string } }
      out.push(`${from}-${to} ${spec.attributes.style.replace('color: ', '')}`)
    })
  return out
}

afterEach(() => {
  view?.destroy()
  view = undefined
})

describe('rainbowBracketPlugin', () => {
  it('gives a pair one colour, by its depth, in document order', () => {
    expect(colouredRanges('f(a[0])')).toEqual([
      '1-2 #7dcfff',
      '3-4 #9d7cd8',
      '5-6 #9d7cd8',
      '6-7 #7dcfff',
    ])
  })

  it('leaves a bracket without its partner uncoloured', () => {
    expect(colouredRanges('(a]')).toEqual([])
  })
})
