// Collects the WGSL each side generated (every createShaderModule source the
// probe saw, in every suite of every run), writes it to disk, and compares
// the two sides: unchanged, changed and one-sided modules, struct layout
// changes, and uniform layout rule violations.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatValue, markdownTable } from './table.mjs'
import { matchModules, moduleKey, normalizeIds, structChanges, uniformLayoutViolations, } from './wgsl.mjs'

const SUITES_WITH_SHADERS = ['startup', 'lab', 'ui']

/** Pipeline labels per module hash, for one suite's page. */
function pipelineLabelsByModule(pipelines) {
  const byModule = new Map()
  for (const pipeline of pipelines) {
    for (const hash of pipeline.modules) {
      if (!byModule.has(hash)) byModule.set(hash, new Set())
      if (pipeline.label) byModule.get(hash).add(pipeline.label)
    }
  }
  return byModule
}

/** Adds one suite's modules to `modules` (keyed by hash). */
function addSuiteModules(modules, suite, result) {
  const pipelineLabels = pipelineLabelsByModule(result.bench.pipelines ?? [])
  for (const record of result.bench.modules) {
    const raw = result.shaders.codes[record.hash]
    if (raw === undefined) continue
    // Keyed by the code with its ids numbered (see normalizeIds), so one
    // shader made with fresh ids in every run is still one module.
    const code = normalizeIds(raw)
    const hash = createHash('sha1').update(code).digest('hex').slice(0, 12)
    let module = modules.get(hash)
    if (!module) {
      module = {
        hash,
        code,
        labels: new Set(),
        pipelineLabels: new Set(),
        suites: new Set(),
        messages: result.shaders.compilation[record.hash] ?? [],
      }
      modules.set(hash, module)
    }
    if (record.label) module.labels.add(record.label)
    for (const label of pipelineLabels.get(record.hash) ?? [])
      module.pipelineLabels.add(label)
    module.suites.add(suite)
  }
}

/** Unique modules of one side, in first-seen order, with their labels. */
export function collectShaders(runs) {
  const modules = new Map()
  for (const run of runs) {
    for (const suite of SUITES_WITH_SHADERS) {
      const result = run[suite]
      if (result?.shaders && result.bench?.modules)
        addSuiteModules(modules, suite, result)
    }
  }
  return [...modules.values()].map((module) => ({
    hash: module.hash,
    code: module.code,
    label: [...module.labels][0] ?? [...module.pipelineLabels][0] ?? '',
    labels: [...module.labels],
    pipelineLabels: [...module.pipelineLabels],
    suites: [...module.suites],
    messages: module.messages,
    bytes: module.code.length,
  }))
}

function fileStem(index, module) {
  const name = (module.label || 'module').replace(/[^\w.-]+/g, '_').slice(0, 60)
  return `${String(index).padStart(3, '0')}-${name}-${module.hash}`
}

function writeSide(dir, modules) {
  mkdirSync(dir, { recursive: true })
  const files = new Map()
  modules.forEach((module, index) => {
    const stem = fileStem(index, module)
    writeFileSync(join(dir, `${stem}.wgsl`), module.code)
    files.set(module.hash, join(dir, `${stem}.wgsl`))
  })
  writeFileSync(
    join(dir, 'index.json'),
    `${JSON.stringify(
      modules.map(({ code, ...rest }) => ({
        ...rest,
        key: moduleKey({ ...rest, code }),
      })),
      null,
      2,
    )}\n`,
  )
  return files
}

function violationsOf(modules) {
  const out = []
  for (const module of modules) {
    let violations
    try {
      violations = uniformLayoutViolations(module.code)
    } catch (error) {
      violations = [`could not check: ${error.message}`]
    }
    for (const violation of violations) {
      out.push({
        module: module.label || module.hash,
        hash: module.hash,
        violation,
      })
    }
  }
  return out
}

function diffStat(fileA, fileB, diffFile) {
  const result = spawnSync(
    'git',
    ['diff', '--no-index', '--no-color', '-U3', fileA, fileB],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  )
  writeFileSync(diffFile, result.stdout ?? '')
  let added = 0
  let removed = 0
  for (const line of (result.stdout ?? '').split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) added += 1
    if (line.startsWith('-') && !line.startsWith('---')) removed += 1
  }
  return { added, removed }
}

/**
 * Writes wgsl/a, wgsl/b (when two-sided) and wgsl/diff under `outDir` and
 * returns the summary plus the Markdown section.
 */
export function writeShaderReport({ outDir, modulesA, modulesB }) {
  const root = join(outDir, 'wgsl')
  const filesA = writeSide(join(root, 'a'), modulesA)
  const summary = {
    a: {
      modules: modulesA.length,
      bytes: modulesA.reduce((total, module) => total + module.bytes, 0),
      violations: violationsOf(modulesA),
      messages: modulesA
        .filter((module) => module.messages.length > 0)
        .map((module) => ({
          module: module.label || module.hash,
          messages: module.messages,
        })),
    },
  }
  const markdown = [
    '## Generated WGSL',
    '',
    'UUID-style ids (flames, transforms, variations; some are new every session) are',
    'numbered id0, id1, ... within each module before modules are compared and written.',
    '',
  ]
  if (!modulesB) {
    markdown.push(
      `${modulesA.length} unique shader modules, ${formatValue(summary.a.bytes, 'bytes')} of WGSL, written to \`wgsl/a/\`.`,
      '',
    )
  } else {
    const filesB = writeSide(join(root, 'b'), modulesB)
    const match = matchModules(modulesA, modulesB)
    mkdirSync(join(root, 'diff'), { recursive: true })
    const changed = match.changed.map(({ a, b }, index) => {
      const diffFile = join(
        root,
        'diff',
        `${String(index).padStart(3, '0')}-${(a.label || 'module').replace(/[^\w.-]+/g, '_').slice(0, 60)}.diff`,
      )
      return {
        label: a.label || b.label || moduleKey(a),
        hashA: a.hash,
        hashB: b.hash,
        ...diffStat(filesA.get(a.hash), filesB.get(b.hash), diffFile),
        diffFile,
        structs: structChanges(a.code, b.code),
      }
    })
    summary.b = {
      modules: modulesB.length,
      bytes: modulesB.reduce((total, module) => total + module.bytes, 0),
      violations: violationsOf(modulesB),
      messages: modulesB
        .filter((module) => module.messages.length > 0)
        .map((module) => ({
          module: module.label || module.hash,
          messages: module.messages,
        })),
    }
    summary.match = {
      unchanged: match.unchanged.length,
      changed,
      removed: match.removed.map((module) => module.label || module.hash),
      added: match.added.map((module) => module.label || module.hash),
    }
    markdown.push(
      markdownTable(
        ['', 'A', 'B'],
        [
          ['Unique modules', modulesA.length, modulesB.length],
          [
            'WGSL bytes',
            formatValue(summary.a.bytes, 'bytes'),
            formatValue(summary.b.bytes, 'bytes'),
          ],
          [
            'Uniform layout violations',
            summary.a.violations.length,
            summary.b.violations.length,
          ],
          [
            'Modules with compiler warnings or errors',
            summary.a.messages.length,
            summary.b.messages.length,
          ],
        ],
      ),
      '',
      `Modules: ${match.unchanged.length} identical, ${changed.length} changed, ${match.removed.length} only in A, ${match.added.length} only in B. Sources are in \`wgsl/a/\` and \`wgsl/b/\`, diffs in \`wgsl/diff/\`.`,
      '',
    )
    const structRows = changed.flatMap((module) =>
      module.structs.map((change) => [
        module.label,
        change.struct,
        change.change === 'added'
          ? 'absent'
          : `${change.a?.size ?? '?'} B: ${(change.a?.members ?? []).join(', ')}`,
        change.change === 'removed'
          ? 'absent'
          : `${change.b?.size ?? '?'} B: ${(change.b?.members ?? []).join(', ')}`,
      ]),
    )
    if (structRows.length > 0) {
      markdown.push(
        '### Struct layout changes',
        '',
        'Members as name:type@offset+size.',
        '',
        markdownTable(['Module', 'Struct', 'A', 'B'], structRows),
        '',
      )
    }
    if (changed.length > 0) {
      markdown.push(
        '### Changed modules',
        '',
        markdownTable(
          ['Module', 'Lines removed', 'Lines added'],
          changed.map((module) => [module.label, module.removed, module.added]),
        ),
        '',
      )
    }
  }
  const violationLines = (side, list) =>
    list.map((entry) => `- ${side} ${entry.module}: ${entry.violation}`)
  const allViolations = [
    ...violationLines('A', summary.a.violations),
    ...violationLines('B', summary.b?.violations ?? []),
  ]
  markdown.push(
    '### Uniform layout rules',
    '',
    'Checked by the WGSL rules without uniform_buffer_standard_layout, which Chrome 144+',
    'relaxes and WebKit still enforces: a struct member of a uniform buffer starts on a',
    'multiple of 16, leaves its size rounded up to 16 before the next member, and uniform',
    'arrays have a 16-byte stride.',
    '',
    ...(allViolations.length > 0 ? allViolations : ['None found.']),
    '',
  )
  return { summary, markdown }
}
