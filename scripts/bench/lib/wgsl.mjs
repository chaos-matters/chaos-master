// WGSL analysis for the shader comparison: struct layouts computed by the
// WGSL rules, the uniform-buffer layout rules that WebKit still enforces, and
// the matching of one build's shader modules to the other's.
//
// Chrome 144 shipped uniform_buffer_standard_layout, which lifts the uniform
// rules, so a struct that breaks them still runs in Chrome and fails only in
// Safari (the explorer's orbit structs, fixed in 6bdf4a5f). These checks
// apply the rules as they stand without that extension.
//
// Pure functions only; scripts/bench/wgsl.test.mjs covers them.

const SCALARS = { f32: 4, i32: 4, u32: 4, f16: 2, bool: 4 }

function roundUp(k, n) {
  return Math.ceil(n / k) * k
}

/** Splits `text` on top-level commas (not inside <...> or (...)). */
export function splitTopLevel(text, separator = ',') {
  const parts = []
  let depth = 0
  let current = ''
  for (const character of text) {
    if (character === '<' || character === '(' || character === '[') depth += 1
    if (character === '>' || character === ')' || character === ']') depth -= 1
    if (character === separator && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += character
    }
  }
  if (current.trim() !== '') parts.push(current)
  return parts.map((part) => part.trim()).filter((part) => part !== '')
}

export function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

/** `struct Name { @align(16) a: vec3f, b: array<f32, 4> }` -> members. */
export function parseStructs(code) {
  const structs = {}
  const source = stripComments(code)
  for (const match of source.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)) {
    const members = splitTopLevel(match[2]).map((member) => {
      const attributes = {}
      let rest = member
      for (const attribute of member.matchAll(/@(\w+)\s*(?:\(([^)]*)\))?/g)) {
        attributes[attribute[1]] = attribute[2]?.trim() ?? true
        rest = rest.replace(attribute[0], '')
      }
      const colon = rest.indexOf(':')
      return {
        name: rest.slice(0, colon).trim(),
        type: rest
          .slice(colon + 1)
          .trim()
          .replace(/\s+/g, ''),
        align:
          attributes.align !== undefined ? Number(attributes.align) : undefined,
        size:
          attributes.size !== undefined ? Number(attributes.size) : undefined,
      }
    })
    structs[match[1]] = { name: match[1], members }
  }
  return structs
}

export function parseAliases(code) {
  const aliases = {}
  for (const match of stripComments(code).matchAll(
    /\balias\s+(\w+)\s*=\s*([^;]+);/g,
  )) {
    aliases[match[1]] = match[2].replace(/\s+/g, '')
  }
  return aliases
}

/** Module-scope `var<space[, access]> name: Type;` declarations with bindings. */
export function parseBindings(code) {
  const bindings = []
  const source = stripComments(code)
  const pattern =
    /((?:@\w+\s*(?:\([^)]*\))?\s*)*)var\s*<\s*(\w+)\s*(?:,\s*(\w+))?\s*>\s*(\w+)\s*:\s*([^;=]+)[;=]/g
  for (const match of source.matchAll(pattern)) {
    const group = /@group\s*\(\s*(\d+)\s*\)/.exec(match[1])
    const binding = /@binding\s*\(\s*(\d+)\s*\)/.exec(match[1])
    bindings.push({
      group: group ? Number(group[1]) : undefined,
      binding: binding ? Number(binding[1]) : undefined,
      space: match[2],
      access: match[3],
      name: match[4],
      type: match[5].replace(/\s+/g, ''),
    })
  }
  return bindings
}

const VECTOR_SHORTHAND = /^vec([234])([fihu])$/
const MATRIX_SHORTHAND = /^mat([234])x([234])([fh])$/
const SHORTHAND_SCALAR = { f: 'f32', i: 'i32', u: 'u32', h: 'f16' }

/** Generic arguments of `name<a, b>` (top level), or undefined. */
function genericArguments(type, name) {
  if (!type.startsWith(`${name}<`) || !type.endsWith('>')) return undefined
  return splitTopLevel(type.slice(name.length + 1, -1))
}

/**
 * Size and alignment of a WGSL type, by the WGSL memory layout rules.
 * `space` 'uniform' applies the uniform address space's extra alignment
 * for arrays and nested structs. Throws on a type it cannot resolve.
 */
export function layoutOf(type, context, space = 'storage') {
  const { structs = {}, aliases = {} } = context
  const t = type.replace(/\s+/g, '')
  if (aliases[t]) return layoutOf(aliases[t], context, space)
  if (t in SCALARS) return { size: SCALARS[t], align: SCALARS[t] }

  let vector = VECTOR_SHORTHAND.exec(t)
  let n
  let scalar
  if (vector) {
    n = Number(vector[1])
    scalar = SHORTHAND_SCALAR[vector[2]]
  } else {
    vector = /^vec([234])<(\w+)>$/.exec(t)
    if (vector) {
      n = Number(vector[1])
      scalar = vector[2]
    }
  }
  if (vector) {
    const s = SCALARS[scalar]
    return { size: n * s, align: (n === 3 ? 4 : n) * s }
  }

  let matrix = MATRIX_SHORTHAND.exec(t)
  let columns
  let rows
  if (matrix) {
    columns = Number(matrix[1])
    rows = Number(matrix[2])
    scalar = SHORTHAND_SCALAR[matrix[3]]
  } else {
    matrix = /^mat([234])x([234])<(\w+)>$/.exec(t)
    if (matrix) {
      columns = Number(matrix[1])
      rows = Number(matrix[2])
      scalar = matrix[3]
    }
  }
  if (matrix) {
    const column = layoutOf(`vec${rows}<${scalar}>`, context, space)
    return {
      size: columns * roundUp(column.align, column.size),
      align: column.align,
    }
  }

  const atomic = genericArguments(t, 'atomic')
  if (atomic) return layoutOf(atomic[0], context, space)

  const array = genericArguments(t, 'array')
  if (array) {
    const element = layoutOf(array[0], context, space)
    const align =
      space === 'uniform' ? roundUp(16, element.align) : element.align
    const stride = roundUp(element.align, element.size)
    if (array.length < 2)
      return { size: undefined, align, stride, runtimeSized: true }
    const count = Number(array[1].replace(/[ui]$/, ''))
    return {
      size: Number.isFinite(count) ? count * stride : undefined,
      align,
      stride,
    }
  }

  const struct = structs[t]
  if (struct) return structLayout(struct, context, space)
  throw new Error(`unknown WGSL type "${type}"`)
}

/** Member offsets, alignment and size of a struct. */
export function structLayout(struct, context, space = 'storage') {
  let offset = 0
  let align = 1
  const members = []
  for (const member of struct.members) {
    const layout = layoutOf(member.type, context, space)
    const memberAlign = member.align ?? layout.align
    const memberSize = member.size ?? layout.size
    offset = roundUp(memberAlign, offset)
    members.push({
      ...member,
      offset,
      size: memberSize,
      align: memberAlign,
      typeLayout: layout,
    })
    if (memberSize !== undefined) offset += memberSize
    align = Math.max(align, memberAlign)
  }
  const structAlign = space === 'uniform' ? roundUp(16, align) : align
  return { size: roundUp(align, offset), align: structAlign, members }
}

/** The struct name a member type refers to, through arrays and aliases. */
function referencedStruct(type, context) {
  const t = context.aliases?.[type] ?? type
  if (context.structs?.[t]) return t
  const array = genericArguments(t, 'array')
  return array ? referencedStruct(array[0], context) : undefined
}

/**
 * Violations of the uniform address space layout rules (WGSL without
 * uniform_buffer_standard_layout), for every struct reachable from a
 * var<uniform>. Each violation is a sentence naming the struct and member.
 */
export function uniformLayoutViolations(code) {
  const context = { structs: parseStructs(code), aliases: parseAliases(code) }
  const violations = []
  const visited = new Set()

  const visitType = (type, where) => {
    const t = context.aliases[type] ?? type
    const array = genericArguments(t, 'array')
    if (array) {
      let element
      try {
        element = layoutOf(array[0], context, 'storage')
      } catch {
        return
      }
      const stride = roundUp(element.align, element.size)
      if (stride % 16 !== 0) {
        violations.push(
          `${where}: array<${array[0]}> has a ${stride}-byte stride; uniform arrays need a multiple of 16`,
        )
      }
      visitType(array[0], `${where}[]`)
      return
    }
    if (context.structs[t]) visitStruct(t)
  }

  const visitStruct = (name) => {
    if (visited.has(name)) return
    visited.add(name)
    let layout
    try {
      layout = structLayout(context.structs[name], context, 'storage')
    } catch {
      return
    }
    layout.members.forEach((member, index) => {
      const nested = referencedStruct(member.type, context)
      if (nested && context.structs[member.type.replace(/\s+/g, '')]) {
        const nestedLayout = structLayout(
          context.structs[nested],
          context,
          'storage',
        )
        const required = roundUp(16, nestedLayout.align)
        if (member.offset % required !== 0) {
          violations.push(
            `${name}.${member.name}: struct ${nested} starts at byte ${member.offset}; uniform needs a multiple of ${required}`,
          )
        }
        const next = layout.members[index + 1]
        if (
          next &&
          next.offset - member.offset < roundUp(16, nestedLayout.size)
        ) {
          violations.push(
            `${name}.${next.name}: starts ${next.offset - member.offset} bytes after struct ${nested} (size ${nestedLayout.size}); uniform needs at least ${roundUp(16, nestedLayout.size)}`,
          )
        }
      }
      visitType(member.type.replace(/\s+/g, ''), `${name}.${member.name}`)
    })
  }

  for (const binding of parseBindings(code)) {
    if (binding.space !== 'uniform') continue
    visitType(binding.type, `var<uniform> ${binding.name}`)
  }
  return violations
}

/** `name: offset/size` per member, for comparing two builds' structs. */
export function describeStruct(struct, context) {
  try {
    const layout = structLayout(struct, context)
    return {
      size: layout.size,
      align: layout.align,
      members: layout.members.map(
        (member) =>
          `${member.name}:${member.type}@${member.offset}+${member.size}`,
      ),
    }
  } catch (error) {
    return {
      error: error.message,
      members: struct.members.map((member) => `${member.name}:${member.type}`),
    }
  }
}

/** Entry points (`@compute`/`@vertex`/`@fragment fn name`). */
export function entryPoints(code) {
  return [
    ...stripComments(code).matchAll(
      /@(compute|vertex|fragment)[^{]*?\bfn\s+(\w+)/g,
    ),
  ].map((match) => `${match[1]}:${match[2]}`)
}

/**
 * A key that stays the same across builds for "the same shader": its
 * pipeline or module label when it has one, else its entry points with the
 * names of the structs bound to it.
 */
// Flame, transform and variation ids are UUIDs, and the app writes them into
// shader identifiers and pipeline labels ("IFS-PIP-55d4c43f_14b8_..."). Some
// are made fresh every session, so the same shader would look different on
// every run. Each module gets its own numbering, id0, id1, ... in order of
// appearance, so two modules that differ only by ids compare equal.
const UUID =
  /[0-9a-f]{8}[-_][0-9a-f]{4}[-_][0-9a-f]{4}[-_][0-9a-f]{4}[-_][0-9a-f]{12}/gi

export function normalizeIds(code) {
  const ids = new Map()
  return code.replace(UUID, (match) => {
    const key = match.toLowerCase().replaceAll('-', '_')
    if (!ids.has(key)) ids.set(key, `id${ids.size}`)
    return ids.get(key)
  })
}

/**
 * A label without ids, for pairing modules. Long labels are cut off in the
 * middle of an id, so a run of 8 or more hex digits goes as well.
 */
export function normalizeLabel(label) {
  return label.replace(UUID, '#').replace(/[0-9a-f]{8}[_0-9a-f]*/gi, '#')
}

export function moduleKey(module) {
  if (module.label) return `label:${normalizeLabel(module.label)}`
  const bound = parseBindings(module.code)
    .map((binding) => `${binding.space}:${binding.type}`)
    .sort()
  return `shape:${entryPoints(module.code).join(',')}|${bound.join(',')}`
}

/**
 * Pairs the modules of side A with those of side B. Modules with the same
 * code are unchanged; the rest pair up by key, in order of appearance.
 */
export function matchModules(modulesA, modulesB) {
  const hashesB = new Set(modulesB.map((module) => module.hash))
  const hashesA = new Set(modulesA.map((module) => module.hash))
  const unchanged = modulesA.filter((module) => hashesB.has(module.hash))
  const restA = modulesA.filter((module) => !hashesB.has(module.hash))
  const restB = modulesB.filter((module) => !hashesA.has(module.hash))
  const byKey = new Map()
  for (const module of restB) {
    const key = moduleKey(module)
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(module)
  }
  const changed = []
  const removed = []
  for (const module of restA) {
    const candidates = byKey.get(moduleKey(module))
    if (candidates && candidates.length > 0)
      changed.push({ a: module, b: candidates.shift() })
    else removed.push(module)
  }
  const added = [...byKey.values()].flat()
  return { unchanged, changed, removed, added }
}

/** Struct-level differences between two versions of one module. */
export function structChanges(codeA, codeB) {
  const contextA = {
    structs: parseStructs(codeA),
    aliases: parseAliases(codeA),
  }
  const contextB = {
    structs: parseStructs(codeB),
    aliases: parseAliases(codeB),
  }
  const names = new Set([
    ...Object.keys(contextA.structs),
    ...Object.keys(contextB.structs),
  ])
  const changes = []
  for (const name of [...names].sort()) {
    const a = contextA.structs[name]
    const b = contextB.structs[name]
    if (!a) {
      changes.push({
        struct: name,
        change: 'added',
        b: describeStruct(b, contextB),
      })
      continue
    }
    if (!b) {
      changes.push({
        struct: name,
        change: 'removed',
        a: describeStruct(a, contextA),
      })
      continue
    }
    const da = describeStruct(a, contextA)
    const db = describeStruct(b, contextB)
    if (JSON.stringify(da) !== JSON.stringify(db)) {
      changes.push({ struct: name, change: 'layout', a: da, b: db })
    }
  }
  return changes
}
