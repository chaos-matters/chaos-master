/**
 * No interface text is a character a device may draw as an emoji. Android
 * shows U+23F8 (pause) and U+25B6 (play) as coloured pictures, whatever the
 * font and colour around them say: icons come from '@/icons'.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '..')
/** Text signs that every platform draws as text. */
const TEXT_SIGNS = /[©®™]/gu

/** The strings and JSX text of a source file: its comments don't count. */
function emojiText(file: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path this test listed itself
  const code = readFileSync(file, 'utf8')
  if (!/\p{Extended_Pictographic}/u.test(code)) return []
  const found: string[] = []
  const source = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    ) {
      const text = node.text.replace(TEXT_SIGNS, '')
      if (/\p{Extended_Pictographic}/u.test(text)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart())
        found.push(`${relative(SRC, file)}:${line + 1}: ${text.trim()}`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

describe('interface text', () => {
  it('holds no character that can turn into an emoji', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join(SRC, f))
    expect(files.flatMap(emojiText)).toEqual([])
  })
})
