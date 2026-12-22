// Tests for scripts/bench/lib/wgsl.mjs (struct layouts, the uniform layout
// rules, module matching) and lib/bundle.mjs (chunk names). Run with
// `node --test scripts/bench/*.test.mjs` (part of `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chunkName, initialAssets } from './lib/bundle.mjs'
import { layoutOf, matchModules, normalizeIds, normalizeLabel, parseBindings, parseStructs, splitTopLevel, structChanges, structLayout, uniformLayoutViolations, } from './lib/wgsl.mjs'

// The explorer's uniforms before 6bdf4a5f: orbit0 and orbit1 straight after
// a u32, at bytes 36 and 60. Chrome accepted it; WebKit refused the shader.
const EXPLORER_BEFORE = `
struct Orbit { cx: f32, cy: f32, scale: f32, angle: f32, ox: f32, oy: f32 }
struct IterateUniforms {
  viewport: vec4f,
  zoom: vec4f,
  maxIter: u32,
  orbit0: Orbit,
  orbit1: Orbit,
}
@group(0) @binding(0) var<uniform> uniforms: IterateUniforms;
@compute @workgroup_size(64) fn main() {}
`
const EXPLORER_AFTER = EXPLORER_BEFORE.replace(
  'orbit0: Orbit',
  '@align(16) orbit0: Orbit',
).replace('orbit1: Orbit', '@align(16) orbit1: Orbit')

await describe('layouts', async () => {
  await it('splits on top-level commas only', () => {
    assert.deepEqual(splitTopLevel('a: array<f32, 4>, b: vec2f'), [
      'a: array<f32, 4>',
      'b: vec2f',
    ])
  })

  await it('sizes vectors, matrices and arrays by the WGSL rules', () => {
    const context = { structs: {}, aliases: {} }
    assert.deepEqual(layoutOf('vec3f', context), { size: 12, align: 16 })
    assert.deepEqual(layoutOf('vec2<f32>', context), { size: 8, align: 8 })
    assert.deepEqual(layoutOf('mat4x4f', context), { size: 64, align: 16 })
    assert.deepEqual(layoutOf('mat3x3f', context), { size: 48, align: 16 })
    assert.equal(layoutOf('array<vec3f, 4>', context).size, 64)
    assert.equal(layoutOf('array<f32>', context).runtimeSized, true)
    assert.deepEqual(layoutOf('atomic<u32>', context), { size: 4, align: 4 })
  })

  await it('places struct members and honours @align and @size', () => {
    const structs = parseStructs(
      'struct S { a: f32, @align(16) b: vec2f, @size(32) c: u32, d: vec3f }',
    )
    const layout = structLayout(structs.S, { structs, aliases: {} })
    assert.deepEqual(
      layout.members.map((member) => [member.name, member.offset, member.size]),
      [
        ['a', 0, 4],
        ['b', 16, 8],
        ['c', 24, 32],
        ['d', 64, 12],
      ],
    )
    assert.equal(layout.size, 80)
  })

  await it('reads bindings with their address space', () => {
    assert.deepEqual(
      parseBindings(
        '@group(1) @binding(2) var<storage, read_write> points: array<vec4f>;',
      ),
      [
        {
          group: 1,
          binding: 2,
          space: 'storage',
          access: 'read_write',
          name: 'points',
          type: 'array<vec4f>',
        },
      ],
    )
  })
})

await describe('uniformLayoutViolations', async () => {
  await it('flags the explorer uniforms that WebKit refused', () => {
    const violations = uniformLayoutViolations(EXPLORER_BEFORE)
    assert.ok(
      violations.some((text) =>
        text.startsWith(
          'IterateUniforms.orbit0: struct Orbit starts at byte 36',
        ),
      ),
      violations.join('\n'),
    )
    assert.ok(
      violations.some((text) =>
        text.startsWith(
          'IterateUniforms.orbit1: struct Orbit starts at byte 60',
        ),
      ),
      violations.join('\n'),
    )
  })

  await it('accepts them once both members are align(16)', () => {
    assert.deepEqual(uniformLayoutViolations(EXPLORER_AFTER), [])
  })

  await it('flags a uniform array with a stride that is not a multiple of 16', () => {
    const code =
      'struct U { weights: array<f32, 8> }\n@group(0) @binding(0) var<uniform> u: U;'
    assert.match(
      uniformLayoutViolations(code)[0],
      /array<f32> has a 4-byte stride/,
    )
  })

  await it('ignores storage buffers, which have no such rule', () => {
    const code =
      'struct U { weights: array<f32, 8> }\n@group(0) @binding(0) var<storage, read> u: U;'
    assert.deepEqual(uniformLayoutViolations(code), [])
  })
})

await describe('matching two builds', async () => {
  const module = (hash, code, label = '') => ({ hash, code, label })

  await it('pairs changed modules and reports their struct changes', () => {
    const a = [module('1', EXPLORER_BEFORE), module('2', 'fn same() {}')]
    const b = [
      module('3', EXPLORER_AFTER),
      module('2', 'fn same() {}'),
      module('4', '@fragment fn fs() {}'),
    ]
    const match = matchModules(a, b)
    assert.equal(match.unchanged.length, 1)
    assert.equal(match.changed.length, 1)
    assert.deepEqual(
      match.added.map((entry) => entry.hash),
      ['4'],
    )
    const changes = structChanges(
      match.changed[0].a.code,
      match.changed[0].b.code,
    )
    assert.deepEqual(
      changes.map((change) => [change.struct, change.change]),
      [['IterateUniforms', 'layout']],
    )
    assert.equal(changes[0].a.size, 96)
    assert.equal(changes[0].b.size, 112)
  })
})

await describe('bundle chunk names', async () => {
  await it('strips the content hash', () => {
    assert.equal(chunkName('assets/index-Bx12abCD.js'), 'assets/index.js')
    assert.equal(chunkName('assets/Flam3-D_9x-2kQ.css'), 'assets/Flam3.css')
    assert.equal(chunkName('crashHandler.js'), 'crashHandler.js')
  })

  await it('lists what index.html loads up front', () => {
    const html =
      '<script type="module" crossorigin src="./assets/index-abc12345.js"></script><link rel="modulepreload" crossorigin href="./assets/vendor-def67890.js"><link rel="stylesheet" crossorigin href="./assets/index-xyz98765.css"><script src="https://example.com/x.js"></script>'
    assert.deepEqual(initialAssets(html), [
      'assets/index-abc12345.js',
      'assets/vendor-def67890.js',
      'assets/index-xyz98765.css',
    ])
  })
})

await describe('normalizeIds', async () => {
  await it('numbers ids per module, so fresh ids compare equal', () => {
    const first =
      'fn transform_55d4c43f_14b8_4554_a9d1_a94eda857811() {}\n' +
      'fn variation_d46b0a37_b919_485b_9f49_2e71d837984f() {}\n' +
      'fn again_55d4c43f_14b8_4554_a9d1_a94eda857811() {}'
    const second =
      'fn transform_0022ed47_a273_4aab_b8d3_ba3387bec5f2() {}\n' +
      'fn variation_fe66dfbd_7606_418e_a394_2e02aa765505() {}\n' +
      'fn again_0022ed47_a273_4aab_b8d3_ba3387bec5f2() {}'
    assert.equal(normalizeIds(first), normalizeIds(second))
    assert.match(
      normalizeIds(first),
      /transform_id0\(\)[\s\S]*variation_id1\(\)[\s\S]*again_id0\(\)/,
    )
  })

  await it('keeps a changed shader different', () => {
    const a =
      'fn f_55d4c43f_14b8_4554_a9d1_a94eda857811() -> f32 { return 1.0; }'
    const b =
      'fn f_0022ed47_a273_4aab_b8d3_ba3387bec5f2() -> f32 { return 2.0; }'
    assert.notEqual(normalizeIds(a), normalizeIds(b))
  })

  await it('drops ids from labels, including a cut-off one', () => {
    assert.equal(
      normalizeLabel(
        'IFS-PIP-55d4c43f_14b8_4554_a9d1_a94eda857811d063e601_ba48_49',
      ),
      normalizeLabel(
        'IFS-PIP-c67f51f5_8e1d_435e_bc36_cc90566d431dbd58e89c_0adc_49',
      ),
    )
    assert.equal(
      normalizeLabel('renderPipeline - Shader'),
      'renderPipeline - Shader',
    )
  })
})
