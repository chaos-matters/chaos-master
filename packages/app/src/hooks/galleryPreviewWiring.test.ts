/**
 * MainWorkspace shows the gallery's hover preview on the canvas, and on
 * nothing else.
 *
 * The preview is an overlay (useWorkspaceBlendPick): the document never holds
 * it, so a reader of the document cannot get it wrong. What can go wrong is
 * the canvas: a renderer handed the document shows no preview, and one that
 * keeps the preview up hides what an edit did. Mounting MainWorkspace in
 * Vitest mounts the WebGPU renderer too, so this reads its source instead,
 * the way the recorder's UI coverage ratchet does. The behaviour behind each
 * wire is tested against a world wired the same way
 * (useWorkspaceBlendPick.test.tsx, hoverPreviewReaders.test.tsx):
 *
 * - every renderer gets the flame and the blend with the hover over them;
 * - the hook cannot write the document: it is handed no writer;
 * - every authored write, undo and redo ends the hover;
 * - whatever takes pixels off the live canvas ends it first, so the pixels,
 *   the flame they carry and Recents agree (quickExport.test.tsx,
 *   lazyModals.shareLink.test.ts).
 */
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SOURCE = import.meta.glob('../MainWorkspace.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
})['../MainWorkspace.tsx'] as string

const ast = ts.createSourceFile(
  'MainWorkspace.tsx',
  SOURCE,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)

const compact = (node: ts.Node) => node.getText(ast).replace(/\s+/g, ' ').trim()

function callsTo(name: string): ts.CallExpression[] {
  const calls: ts.CallExpression[] = []
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) {
      calls.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return calls
}

/** The initializer of `property` in the object literal passed to `name`. */
function optionOf(name: string, property: string): string {
  const calls = callsTo(name)
  expect(calls, `expected one call to ${name}`).toHaveLength(1)
  for (const arg of calls[0]!.arguments) {
    if (!ts.isObjectLiteralExpression(arg)) continue
    for (const prop of arg.properties) {
      if (
        ts.isPropertyAssignment(prop) &&
        ts.isIdentifier(prop.name) &&
        prop.name.text === property
      ) {
        return compact(prop.initializer)
      }
    }
  }
  return ''
}

/** The arguments of the one call to `name`, compacted. */
function argumentsOf(name: string): string[] {
  const calls = callsTo(name)
  expect(calls, `expected one call to ${name}`).toHaveLength(1)
  return calls[0]!.arguments.map(compact)
}

/** The statements of the one function named `name`: declared, or assigned
 *  to a variable or an object property of that name. */
function statementsOf(name: string): string[] {
  const bodies: ts.Block[] = []
  const visit = (node: ts.Node) => {
    let fn: ts.Node | undefined
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) fn = node
    if (
      (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    ) {
      fn = node.initializer
    }
    if (
      fn &&
      (ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn)) &&
      fn.body &&
      ts.isBlock(fn.body)
    ) {
      bodies.push(fn.body)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  expect(bodies, `expected one function named ${name}`).toHaveLength(1)
  return bodies[0]!.statements.map(compact)
}

function jsxAttribute(tag: string, attribute: string): string {
  const values: string[] = []
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(ast) === tag
    ) {
      for (const attr of node.attributes.properties) {
        if (
          ts.isJsxAttribute(attr) &&
          attr.name.getText(ast) === attribute &&
          attr.initializer
        ) {
          values.push(compact(attr.initializer))
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  expect(values, `expected one ${tag} with ${attribute}`).toHaveLength(1)
  return values[0]!
}

/** What each assignment to `name` assigns. */
function assignmentsTo(name: string): string[] {
  const values: string[] = []
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left) &&
      node.left.text === name
    ) {
      values.push(compact(node.right))
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return values
}

/** The initializer of the one variable named `name`. */
function initializerOf(name: string): string {
  const values: string[] = []
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer
    ) {
      values.push(compact(node.initializer))
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  expect(values, `expected one variable named ${name}`).toHaveLength(1)
  return values[0]!
}

describe('the gallery hover preview in MainWorkspace', () => {
  it('is on the canvas: the hovered child, and the hovered partner', () => {
    expect(initializerOf('canvasFlame')).toBe(
      'createMemo(() => blendPick.over(effectiveFlame()))',
    )
    expect(argumentsOf('createRenderedFlame')[0]).toBe('canvasFlame')
    expect(jsxAttribute('CanvasViewport', 'effectiveFlame')).toBe(
      '{renderedFlame}',
    )
    expect(initializerOf('canvasBlendFlame')).toBe(
      '() => blendPick.partner() ?? blendFlame()',
    )
    expect(jsxAttribute('CanvasViewport', 'blendFlame')).toBe(
      '{canvasBlendFlame}',
    )
    expect(jsxAttribute('CanvasViewport', 'resolvedBlendWeight')).toBe(
      '{canvasBlendWeight}',
    )
  })

  it('is mixed in at the weight of whoever asks', () => {
    // `document` for the exports, `canvas` for the picture, and each told
    // apart by its own partner (blendWeights.test.ts).
    expect(
      SOURCE.replace(/\s+/g, ' ').match(
        /const \{ document: resolvedBlendWeight, canvas: canvasBlendWeight,? \} = createBlendWeights\(timeline, /g,
      ),
    ).toHaveLength(1)
    expect(optionOf('createBlendWeights', 'picked')).toBe(
      '() => blendFlame() !== undefined',
    )
    expect(optionOf('createBlendWeights', 'stored')).toBe('blendWeight')
    expect(optionOf('createBlendWeights', 'hovered')).toBe(
      '() => blendPick.partner() !== undefined',
    )
    expect(optionOf('createBlendWeights', 'preview')).toBe(
      'DEFAULT_BLEND_WEIGHT',
    )
  })

  it('stays out of the flame a 2D/3D switch puts aside', () => {
    expect([
      ...assignmentsTo('stashedFlame2D'),
      ...assignmentsTo('stashedFlame3D'),
    ]).toEqual(['deepClone(flameDescriptor)', 'deepClone(flameDescriptor)'])
  })

  it('has no way to write the document', () => {
    const calls = callsTo('useWorkspaceBlendPick')
    expect(calls).toHaveLength(1)
    const [options] = calls[0]!.arguments
    if (!options || !ts.isObjectLiteralExpression(options)) {
      throw new Error('expected an options object')
    }
    expect(
      options.properties.map((property) => property.name?.getText(ast)),
    ).toEqual(['flame', 'execute', 'intent'])
  })

  it('is what the badge over the canvas names, not the tile under the pointer', () => {
    expect(jsxAttribute('CanvasViewport', 'hoveredBlendName')).toBe(
      '{blendPick.badge}',
    )
  })

  it('comes off before every authored write, undo and redo', () => {
    for (const hook of ['onBeforeDocumentWrite', 'onBeforeTimeTravel']) {
      expect(optionOf('createStoreHistory', hook)).toContain('blendPick.end()')
    }
  })

  it('comes off before the export dialog or a flash export reads the canvas', () => {
    expect(argumentsOf('createExportPngDialog').at(-1)).toBe('blendPick.end')
  })

  it("comes off before the share link modal takes the link's picture", () => {
    expect(argumentsOf('createLazyShareLinkModal')).toContain('blendPick.end')
  })

  it('comes off before a Discord share takes its picture', () => {
    expect(statementsOf('shareToDiscord')[0]).toBe('blendPick.end()')
  })

  it('stays out of what an export mixes in', () => {
    // The scripted renders and the export dialog are handed the document's
    // own partner and weight.
    expect(argumentsOf('createExportPngDialog')).toContain('() => blendFlame()')
    expect(argumentsOf('createExportPngDialog')).toContain(
      '() => resolvedBlendWeight()',
    )
    expect(SOURCE.match(/blendFlame: blendFlame\(\),/g)).toHaveLength(2)
    expect(SOURCE.match(/blendWeight: resolvedBlendWeight\(\),/g)).toHaveLength(
      2,
    )
  })
})
