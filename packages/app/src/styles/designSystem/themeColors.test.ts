/**
 * The colour names the stylesheets read, and what they come to in each theme.
 *
 * A var() whose name nothing sets fails without a word. With no fallback the
 * property counts as not set: a delete button never turned red, and the
 * variation editor's errors were as grey as the rest. With a fallback it
 * takes that in both themes, and the panels' fallbacks are the dark theme's:
 * the audio panel wrote its title in #e0e0e0 on the light sidebar, 1.2:1.
 *
 * So a name read without a fallback is set somewhere, and one that has only
 * its fallback is listed here with the reason that is enough. The light theme's
 * own values (colors.css) are measured on every ground the panels and the
 * dialogs give them, and a surface that stays dark in that theme (the glass
 * classes and onDark, glass.module.css) unsets each of them.
 *
 * Read from disk rather than imported, so it is registered in
 * scripts/always-on-tests.mjs.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { blocksOf, contrast, declarationsFor, filesUnder, grey, hex, over, readCss, readStylesheets, SRC, } from '@/test/cssModule'
import { similarityColor } from '@/utils/similarityColor'
import type { Declaration, Rgb } from '@/test/cssModule'

const WHITE = hex('#ffffff')
const BLACK = hex('#000000')

/** Names that only ever have their fallback, and why that is enough. */
const FALLBACK_ONLY: [RegExp, string][] = [
  [/^--(amber|teal|purple)-\d+$/, 'the scale itself, written out at each use'],
  [/^--accent$/, 'the breeding tools’ blue, a wash and an edge in both themes'],
  [/^--color-accent-secondary$/, 'the edge of a picked ancestor'],
  [/^--text-primary$/, 'inherits'],
  [/^--(font-mono|radius-(sm|md))$/, 'not a colour'],
]

/** The hovers that go white, and what is dark behind each in both themes. */
const WHITE_HOVER = new Map([
  ['components/ArenaOverlay.module.css .symmetryPill', 'the arcade'],
  ['components/ArenaOverlay.module.css .skipBtn', 'the arcade'],
  ['components/ArenaOverlay.module.css .loadVictorBtn', 'the arcade'],
  ['components/ArenaOverlay.module.css .centerReplayBtn', 'the arcade'],
  ['components/ArenaOverlay.module.css .centerLoadBtn', 'the arcade'],
  [
    'components/ConsoleLog/ConsoleLog.module.css .crash .clearBtn',
    'the crash page',
  ],
  ['components/DirectorOverlay.module.css .closeButton', 'the arcade'],
  ['components/Duel/DuelResultCard.module.css .close', 'the arcade'],
  ['components/Duel/DuelResultCard.module.css .icon', 'the arcade'],
  ['components/Duel/DuelResultCard.module.css .action', 'the arcade'],
  [
    'components/ErrorHandling/ErrorHandling.module.css .crash-github-btn',
    'the crash page',
  ],
  [
    'components/ErrorHandling/ErrorHandling.module.css .metadata-copy-btn',
    'the crash page',
  ],
  [
    'components/ErrorHandling/ErrorHandling.module.css .preview-poster-link',
    'a dark poster',
  ],
  [
    'components/FlameColorEditor/ColorEditor.module.css .tab',
    'a shade, thin on the light list',
  ],
  [
    'components/FlameRandomizerCard/GalleryGrid.module.css .iconBtn',
    'a picture',
  ],
  ['components/Home/HomeTab.module.css .plate-links a', 'a picture'],
  [
    'components/LogoFaviconGenerator/LogoFaviconGenerator.module.css .historyActionBtn',
    'a shade on a picture',
  ],
  [
    'components/SoftwareVersion/SoftwareVersion.module.css .menuItem',
    'a glass menu',
  ],
])

const stylesheets = readStylesheets()
const sources = [
  ...stylesheets.map(({ file, css }) => ({ file, text: css })),
  ...filesUnder(SRC, (n) => /\.tsx?$/.test(n) && !n.includes('.test.')).map(
    (full) => ({
      file: relative(SRC, full).split('\\').join('/'),
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- a source file filesUnder listed
      text: readFileSync(full, 'utf8'),
    }),
  ),
]

/** Every name a stylesheet declares or a component sets by its quoted name. */
const set = new Set(
  sources.flatMap(({ file, text }) =>
    [
      ...text.matchAll(
        file.endsWith('.css')
          ? /(?<![\w-])(--[\w-]+)\s*:/g
          : /['"`](--[\w-]+)['"`]/g,
      ),
    ].map((m) => m[1]!),
  ),
)

/** Every var() whose name is not in `set`. */
const unset = sources.flatMap(({ file, text }) =>
  [...text.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)]
    .filter((m) => !set.has(m[1]!))
    .map((m) => ({
      name: m[1]!,
      fallback: m[2] === ',',
      at: `${file}:${text.slice(0, m.index).split('\n').length}`,
    })),
)

const palette = new Map(
  blocksOf(readCss('styles/designSystem/colors.css'))
    .filter(({ selector }) => selector === ':root')
    .flatMap(({ declarations }) => declarations)
    .map(({ property, value }) => [property, value]),
)

/** What the light theme gives the names the panels and dialogs read. */
const light = new Map(
  blocksOf(readCss('styles/designSystem/colors.css'))
    .filter(({ selector }) => selector === "body[data-theme='light']")
    .flatMap(({ declarations }) => declarations)
    .map(({ property, value }) => [property, value]),
)

/** A light value over `backdrop`, as it reaches the eye. */
function shown(name: string, backdrop: Rgb = WHITE): Rgb {
  const written = light.get(name)
  if (!written) throw new Error(`the light theme does not set ${name}`)
  const value =
    palette.get(/^var\((--[\w-]+)\)$/.exec(written)?.[1] ?? '') ?? written
  const lightness = /^oklch\(([\d.]+)% 0 0\)$/.exec(value)?.[1]
  if (lightness) return grey(Number(lightness))
  const shade = /^rgb\(0 0 0 \/ (\d+)%\)$/.exec(value)?.[1]
  if (shade) return over(BLACK, Number(shade) / 100, backdrop)
  return hex(value)
}

/** The hue of a colour, in degrees. */
function hue([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b)
  const spread = max - Math.min(r, g, b)
  if (max === r) return (60 * (g - b)) / spread
  return max === g ? 60 * ((b - r) / spread + 2) : 60 * ((r - g) / spread + 4)
}

describe('a colour name', () => {
  it('is set somewhere when it is read without a fallback', () => {
    expect(
      unset.filter((r) => !r.fallback).map((r) => `${r.at} ${r.name}`),
    ).toEqual([])
  })

  it('has only its fallback where that is enough', () => {
    const enough = (name: string) => FALLBACK_ONLY.some(([re]) => re.test(name))
    expect([
      ...new Set(unset.map((r) => r.name).filter((name) => !enough(name))),
    ]).toEqual([])
    // One that has been given a value since does not belong on the list.
    expect([...set].filter(enough)).toEqual([])
  })

  it('writes no text in a colour kept for a wash or an edge', () => {
    const wash = /^var\(--(accent|color-accent-secondary)[,)]/
    expect(
      stylesheets.flatMap(({ file, css }) =>
        blocksOf(css)
          .filter(({ declarations }) =>
            declarations.some(
              ({ property, value }) => property === 'color' && wash.test(value),
            ),
          )
          .map(({ selector }) => `${file} ${selector}`),
      ),
    ).toEqual([])
  })
})

describe('a text on the panels', () => {
  it.each([
    ['AudioReactivePanel', '.statusItem'],
    ['DiffViewModal', '.matchSim'],
  ])('of %s has a colour: %s', (component, selector) => {
    // Nothing around it sets one, so without its own it is the browser's
    // black, on the dark theme's near-black.
    const css = readCss(`components/${component}/${component}.module.css`)
    expect(declarationsFor(css, selector)).toMatch(
      /^color: var\(--color-text,/m,
    )
  })

  it('reads on each colour of the Flame Diff score, in both themes', () => {
    const css = readCss('components/DiffViewModal/DiffViewModal.module.css')
    const ink = (selector: string) =>
      hex(
        /^color: (#[0-9a-f]{6});$/m.exec(declarationsFor(css, selector))?.[1] ??
          '',
      )
    for (const percent of [100, 70, 0]) {
      const [, name, dark] = /^var\((--[\w-]+), (#[0-9a-f]{6})\)$/.exec(
        similarityColor(percent),
      )!
      expect(contrast(ink('.scoreCircle'), hex(dark!)), dark).toBeGreaterThan(
        4.5,
      )
      expect(
        contrast(ink("[data-theme='light'] .scoreCircle"), shown(name!)),
        name,
      ).toBeGreaterThan(4.5)
    }
  })
})

describe('the red and the green scale', () => {
  it('write text on a ground of their own at 4.5:1 or more', () => {
    const step = (value?: string) =>
      palette.get(/^var\((--(?:red|green)-\d+)\)$/.exec(value ?? '')?.[1] ?? '')
    const pairs = stylesheets.flatMap(({ file, css }) =>
      blocksOf(css).flatMap(({ selector, declarations }) => {
        const own = new Map(declarations.map((d) => [d.property, d.value]))
        const [text, ground] = [
          step(own.get('color')),
          step(own.get('background')),
        ]
        return text && ground
          ? [
              {
                at: `${file} ${selector}`,
                ratio: contrast(hex(text), hex(ground)),
              },
            ]
          : []
      }),
    )
    expect(pairs.length).toBeGreaterThan(0)
    expect(pairs.filter(({ ratio }) => ratio < 4.5)).toEqual([])
  })
})

describe('the light theme', () => {
  const sidebar = () => shown('--color-bg')
  /** The two grounds the panels and dialogs sit on, and each fill on both. */
  const grounds = () =>
    Object.entries({ dialog: WHITE, sidebar: sidebar() }).flatMap(
      ([on, backdrop]): [string, Rgb][] => [
        [on, backdrop],
        ...[
          '--color-bg-input',
          '--color-surface',
          '--color-surface-raised',
          '--color-surface-hover',
          '--color-card',
        ].map((fill): [string, Rgb] => [
          `${fill} on the ${on}`,
          shown(fill, backdrop),
        ]),
      ],
    )

  it.each([
    '--color-text',
    '--color-text-secondary',
    '--color-text-muted',
    '--color-text-dim',
    '--text-muted',
    '--color-accent',
    '--color-danger',
  ])('writes %s at 4.5:1 or more on every ground', (name) => {
    const short = grounds()
      .map(([ground, rgb]) => ({ ground, ratio: contrast(shown(name), rgb) }))
      .filter(({ ratio }) => ratio < 4.5)
    expect(short).toEqual([])
  })

  it('writes the accent at 4.5:1 or more on its washes, hovered or not', () => {
    const wash = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/
    const atRest = (selector: string) => selector.replace(/:hover$/, '')
    const short = stylesheets.flatMap(({ file, css }) => {
      const blocks = blocksOf(css)
      const inked = blocks
        .filter(({ declarations }) =>
          declarations.some(
            ({ property, value }) =>
              property === 'color' && value.startsWith('var(--color-accent'),
          ),
        )
        .map(({ selector }) => atRest(selector))
      return blocks
        .filter(({ selector }) => inked.includes(atRest(selector)))
        .flatMap(({ selector, declarations }) =>
          declarations.map(({ property, value }) => {
            const [r, g, b, alpha] =
              property === 'background'
                ? (wash.exec(value)?.slice(1).map(Number) ?? [])
                : []
            const ground = over([r ?? 0, g ?? 0, b ?? 0], alpha ?? 0, WHITE)
            const ratio = contrast(shown('--color-accent'), ground)
            return { at: `${file} ${selector}`, ratio }
          }),
        )
        .filter(({ ratio }) => ratio < 4.5)
    })
    expect(short).toEqual([])
  })

  it.each([
    ['DataManagement/DataManagement', '.root', '--color-accent'],
    ['ImportVariationsModal/ImportVariations', '.container', '--color-accent'],
    ['ShareLinkModal/ShareLink', '.container', '--color-accent'],
    ['ShareVariationModal/ShareVariation', '.container', '--color-accent'],
    ['PopulationSimulator/PopulationSimulator', '.runningBest strong', 'color'],
  ])(
    'keeps the green of %s, dark enough to read',
    (file, selector, property) => {
      const css = readCss(`components/${file}.module.css`)
      const green = declarationsFor(css, `[data-theme='light'] ${selector}`)
        .split('\n')
        .find((line) => line.startsWith(`${property}: `))
        ?.match(/: var\((--green-\d+)\);$/)?.[1]
      expect(green).toBeDefined()
      expect(contrast(hex(palette.get(green!)!), WHITE)).toBeGreaterThanOrEqual(
        4.5,
      )
    },
  )

  it('holds white text on an accent and a danger fill', () => {
    for (const fill of ['--color-accent', '--color-danger'])
      expect(contrast(WHITE, shown(fill)), fill).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    '--color-match-close',
    '--color-match-related',
    '--color-match-far',
  ])('writes %s at 4.5:1 or more on the badges, a wash of itself', (name) => {
    const colour = shown(name)
    const badges: [string, string[], Rgb][] = [
      [
        'components/AncestryTreeModal/AncestryTreeModal.module.css',
        ['.edgeLabel', '.similarityBadge'],
        WHITE,
      ],
      [
        'components/DiffViewModal/DiffViewModal.module.css',
        ['.renderSim'],
        sidebar(),
      ],
    ]
    for (const [file, selectors, dialog] of badges)
      for (const selector of selectors) {
        const wash =
          /^background: color-mix\(in srgb, currentColor (\d+)%, transparent\);$/m
        const percent = wash.exec(declarationsFor(readCss(file), selector))?.[1]
        for (const ground of [dialog, shown('--color-surface-raised', dialog)])
          expect(
            contrast(colour, over(colour, Number(percent) / 100, ground)),
            selector,
          ).toBeGreaterThanOrEqual(4.5)
      }
  })

  it('writes an ancestry card’s badge on the card, not on its picture', () => {
    // The picture fills the nearest positioned box. That was the whole card:
    // it hid the name and lay under the badge.
    const css = readCss(
      'components/AncestryTreeModal/AncestryTreeModal.module.css',
    )
    expect(declarationsFor(css, '.thumb')).toMatch(/^position: relative;$/m)
  })

  it('keeps the three similarity colours apart', () => {
    // All three are about as dark, so only the hue tells them apart.
    const far = hue(shown('--color-match-far'))
    const related = hue(shown('--color-match-related'))
    const close = hue(shown('--color-match-close'))
    expect(related - far).toBeGreaterThan(35)
    expect(close - related).toBeGreaterThan(35)
  })

  it('shows a switch that is off, and its white knob', () => {
    const off = shown('--color-switch-off')
    expect(contrast(off, sidebar())).toBeGreaterThanOrEqual(3)
    expect(contrast(WHITE, off)).toBeGreaterThanOrEqual(3)
  })
})

describe('a surface that stays dark in the light theme', () => {
  it('lets none of the light panels behind the wiring editor through', () => {
    const css = readCss(
      'components/AudioWiringModal/AudioWiringModal.module.css',
    )
    expect(declarationsFor(css, "[data-theme='light'] .overlay")).toMatch(
      /^background: #000000;$/m,
    )
  })

  const [dark] = blocksOf(
    readCss('styles/designSystem/glass.module.css'),
  ).filter(({ selector }) => selector.includes('.onDark'))

  it('unsets every name the light theme sets', () => {
    expect(light.size).toBeGreaterThan(0)
    expect(
      dark?.declarations
        .map(({ property, value }) => `${property}: ${value}`)
        .sort(),
    ).toEqual([...light.keys()].map((name) => `${name}: initial`).sort())
  })

  it('is every glass class, and frost and the scrim', () => {
    for (const name of [
      'chrome',
      'panel',
      'flat',
      'solid',
      'frost',
      'frostFade',
      'scrim',
    ])
      expect(dark?.selector).toMatch(new RegExp(`\\.${name}\\b`))
  })

  it.each([
    ['components/Arcade/ArcadeHub.module.css', '.hub'],
    ['components/AudioWiringModal/AudioWiringModal.module.css', '.overlay'],
    ['components/ConsoleLog/ConsoleLog.module.css', '.console-log'],
    ['components/ConsoleLog/ConsoleLog.module.css', '.header'],
    ['components/DirectorOverlay.module.css', '.modal'],
    ['components/Duel/DuelStage.module.css', '.stage'],
    ['components/ExportPngDialog/ExportPngDialog.module.css', '.previewPane'],
    [
      'components/ExportPngDialog/ExportPngDialog.module.css',
      '.animationPreviewPane',
    ],
    [
      'components/WorkspaceSkeleton/WorkspaceSkeleton.module.css',
      '.skeletonLayout',
    ],
  ])('is %s %s too', (file, selector) => {
    expect(declarationsFor(readCss(file), selector)).toMatch(
      /composes: onDark from/,
    )
  })
})

describe('a grey text', () => {
  /** A step of the grey scale as its channels. */
  const step = (name: string) =>
    grey(Number(/^oklch\(([\d.]+)% 0 0\)$/.exec(palette.get(name)!)?.[1]))
  /** What the dark theme fills its panels, fields and buttons with. */
  const darkGrounds = ['--neutral-950', '--neutral-900', '--neutral-800']

  it('is no fainter than the muted colour, in either theme', () => {
    // --text-muted falls back to neutral-400, the dark theme's. A rule that
    // takes the scale itself is too light for the one theme or too dark for
    // the other. An icon with no text beside it takes --icon-muted, and a
    // tooltip that is light on the dark theme brings its own ground.
    const faint = stylesheets.flatMap(({ file, css }) =>
      blocksOf(css).flatMap(({ selector, selectors, declarations }) => {
        const dark =
          selectors.length > 0 &&
          selectors.every((one) => one.includes("[data-theme='dark']"))
        const inverted = declarations.some(
          ({ property, value }) =>
            property.startsWith('background') &&
            /^var\(--neutral-(50|100|200)\)$/.test(value),
        )
        if (dark && inverted) return []
        return declarations
          .filter(({ property, value }) => {
            const own = value.replace(
              'var(--text-muted, var(--neutral-400))',
              '',
            )
            const n = Number(/^var\(.*?--neutral-(\d+)[,)]/.exec(own)?.[1])
            return (
              property === 'color' && (dark ? n > 400 : n === 400 || n === 500)
            )
          })
          .map(({ line }) => `${file}:${line} ${selector}`)
      }),
    )
    expect(faint).toEqual([])
  })

  it('takes a lighter colour in the dark theme where it is a dark grey', () => {
    const missing = stylesheets.flatMap(({ file, css }) => {
      const inked = blocksOf(css).filter(({ declarations }) =>
        declarations.some(({ property }) => property === 'color'),
      )
      const written = new Set(inked.flatMap(({ selectors }) => selectors))
      return inked.flatMap(({ selectors, declarations }) =>
        declarations
          .filter(
            ({ property, value }) =>
              property === 'color' &&
              /^var\(--neutral-(600|700|800|900|950)\)$/.test(value),
          )
          .flatMap(({ line }) =>
            selectors
              .filter(
                (one) =>
                  !one.includes('data-theme') &&
                  !written.has(`[data-theme='dark'] ${one}`),
              )
              .map((one) => `${file}:${line} ${one}`),
          ),
      )
    })
    expect(missing).toEqual([])
  })

  it('takes the muted colour where the markup writes it, too', () => {
    const written =
      /(?<![\w-])color: *['"](var\(--neutral-\d+\)|#([3-9a-c][\da-f])\2\2)['"]/gi
    expect(
      sources.flatMap(({ file, text }) =>
        [...text.matchAll(written)].map(
          (m) => `${file}:${text.slice(0, m.index).split('\n').length} ${m[1]}`,
        ),
      ),
    ).toEqual([])
  })

  it('is the one colour of every placeholder', () => {
    const written = stylesheets
      .filter(({ file }) => file !== 'styles/preflight.css')
      .flatMap(({ file, css }) =>
        blocksOf(css)
          .filter(({ selector }) => selector.includes('::placeholder'))
          .flatMap(({ declarations }) => declarations)
          .filter(({ property }) => property === 'color')
          .map(({ value }) => `${file} ${value}`),
      )
    expect(written).toEqual([
      'styles/index.css var(--text-muted, var(--neutral-400))',
    ])
  })

  it('is not written in the icons’ grey', () => {
    // An icon's rule may set the size of its glyph, beside that of its box.
    const text = /^(font|font-weight|letter-spacing|text-transform)$/
    const isText = (declarations: Declaration[]) =>
      declarations.some(
        (d) => text.test(d.property) && d.value !== 'inherit',
      ) ||
      (declarations.some((d) => d.property === 'font-size') &&
        !declarations.some((d) => /^(width|height)$/.test(d.property)))
    const worded = stylesheets.flatMap(({ file, css }) =>
      blocksOf(css)
        .filter(
          ({ declarations }) =>
            declarations.some(
              ({ property, value }) =>
                property === 'color' && value.startsWith('var(--icon-muted'),
            ) && isText(declarations),
        )
        .map(({ selector, line }) => `${file}:${line} ${selector}`),
    )
    expect(worded).toEqual([])
  })

  it('reads at 4.5:1 or more on the dark theme’s grounds', () => {
    for (const ground of darkGrounds)
      expect(
        contrast(step('--neutral-400'), step(ground)),
        ground,
      ).toBeGreaterThanOrEqual(4.5)
  })

  it('is told from an icon’s, which stands at 3:1 or more in both themes', () => {
    const icon = step(
      /^var\((--[\w-]+)\)$/.exec(palette.get('--icon-muted') ?? '')?.[1] ??
        '--icon-muted',
    )
    for (const ground of [WHITE, shown('--color-bg'), ...darkGrounds.map(step)])
      expect(contrast(icon, ground)).toBeGreaterThanOrEqual(3)
  })

  it('has a fallback that reads on the lightest dark card', () => {
    // An export job's card, over the glass.
    const card = hex('#212123')
    const name =
      /var\(--(?:color-)?text(?:-secondary|-muted|-dim)?, #([0-9a-f]{3,6})\)/g
    const short = stylesheets.flatMap(({ file, css }) =>
      blocksOf(css).flatMap(({ selector, declarations }) =>
        declarations
          .filter(({ property }) => /^(color|--.*)$/.test(property))
          .flatMap(({ value, line }) =>
            [...value.matchAll(name)]
              .map((m) =>
                m[1]!.length === 3 ? m[1]!.replace(/./g, '$&$&') : m[1]!,
              )
              .filter((six) => contrast(hex(`#${six}`), card) < 4.5)
              .map((six) => `${file}:${line} ${selector} #${six}`),
          ),
      ),
    )
    expect(short).toEqual([])
  })

  /* On the darkest and the lightest ground a text sits on, half white and 55%
     black are the least that still read at 4.5:1. */
  it('is at least half white, or 55% black, where it is written as a wash', () => {
    const DECORATION = [
      'components/Home/HomeTab.module.css .collection-index',
      'pages/Benchmarks/BenchmarksPage.module.css .previewPlaceholder',
    ]
    const wash = /rgba\((255, 255, 255|0, 0, 0), ([\d.]+)\)/g
    const faint = stylesheets.flatMap(({ file, css }) =>
      blocksOf(css).flatMap(({ selector, declarations }) =>
        declarations
          .filter(({ property }) => property === 'color')
          .flatMap(({ value }) => [...value.matchAll(wash)])
          .filter(
            ([, ink, alpha]) =>
              Number(alpha) < (ink === '0, 0, 0' ? 0.55 : 0.5),
          )
          .map(([written]) => ({ rule: `${file} ${selector}`, written })),
      ),
    )
    expect(faint.filter(({ rule }) => !DECORATION.includes(rule))).toEqual([])
  })

  /* A dialog's own text is neutral-700 on white and neutral-400 on the dark
     theme's black, so it takes the muted colour rather than fade. On the
     replay panel 70% is the least that reads at 4.5:1 in both themes. The
     arcade and the duel are white on near-black in both. */
  it('is not faded below 70%', () => {
    const faded = stylesheets
      .filter(({ file }) => !/^components\/(Arcade|Duel)\//.test(file))
      .flatMap(({ file, css }) =>
        blocksOf(css)
          .filter(({ selector }) => !/icon|chevron|handle|edit/i.test(selector))
          .filter(
            ({ declarations }) =>
              declarations.some(({ property }) =>
                /^(color|font.*|letter-spacing|text-(align|overflow|transform))$/.test(
                  property,
                ),
              ) &&
              declarations.some(
                ({ property, value }) =>
                  property === 'opacity' &&
                  Number(value) > 0 &&
                  Number(value) < 0.7,
              ),
          )
          .map(({ selector }) => `${file} ${selector}`),
      )
      .filter((rule) => !/disabled/i.test(rule))
    expect(faded).toEqual([])
  })
})

describe('a text under the pointer', () => {
  const HOVER = /:hover(:not\(:disabled\))?$/
  const atRest = (selector: string) => selector.replace(HOVER, '')
  const hovers = stylesheets.map(({ file, css }) => {
    const blocks = blocksOf(css)
    /** What a selector's own rules give it, the last one written. */
    const last = (selector: string, name: RegExp) =>
      blocks
        .filter(({ selectors }) => selectors.includes(selector))
        .flatMap(({ declarations }) => declarations)
        .findLast(({ property }) => name.test(property))?.value
    return {
      file,
      ink: (selector: string) => last(selector, /^color$/),
      fill: (selector: string) => last(selector, /^background(-color)?$/),
      rules: blocks.flatMap(({ selectors, declarations, line }) =>
        selectors
          .filter((one) => HOVER.test(one))
          .map((selector) => ({
            selector,
            declarations,
            at: `${file}:${line} ${selector}`,
          })),
      ),
    }
  })

  it('goes white only on a ground that is dark in the light theme', () => {
    const white =
      /^(white|#fff(fff)?|rgba\(255, 255, 255.*|var\(--neutral-(50|100|200)\))$/
    // Nothing, a wash, a light step of the scale, or a name that is light there.
    const pale = [
      /^(|none|transparent|white)$/,
      /^rgba\((255, 255, 255|0, 0, 0, 0?\.[0-4])/,
      /^var\(--(neutral-(50|[123]00)|color-(bg|surface|card)[\w-]*)[,)]/,
    ]
    const lost = hovers.flatMap(({ file, ink, fill, rules }) =>
      rules
        .filter(({ selector }) => !selector.includes('data-theme'))
        .filter(({ selector }) => {
          const ground = fill(selector) ?? fill(atRest(selector)) ?? ''
          return (
            white.test(ink(selector) ?? '') &&
            pale.some((re) => re.test(ground)) &&
            ink(`[data-theme='light'] ${selector}`) === undefined
          )
        })
        .map(({ at, selector }) => ({
          at,
          rule: `${file} ${atRest(selector)}`,
        })),
    )
    expect(
      lost.filter(({ rule }) => !WHITE_HOVER.has(rule)).map(({ at }) => at),
    ).toEqual([])
    // One that no longer goes white does not belong on the list.
    const left = new Set(lost.map(({ rule }) => rule))
    expect([...WHITE_HOVER.keys()].filter((rule) => !left.has(rule))).toEqual(
      [],
    )
  })

  it('differs from the text at rest, in either theme', () => {
    // A text with no colour of its own takes its dialog's (Modal.module.css).
    const dialog = { light: 'var(--neutral-700)', dark: 'var(--neutral-400)' }
    const muted = { light: 'var(--neutral-600)', dark: 'var(--neutral-400)' }
    const same = (['light', 'dark'] as const).flatMap((theme) =>
      hovers.flatMap(({ ink, rules }) =>
        rules
          .filter(({ selector }) => !/active|data-theme/i.test(selector))
          .filter(({ selector, declarations }) => {
            const shownAs = (value: string | undefined) =>
              value?.replace(
                'var(--text-muted, var(--neutral-400))',
                muted[theme],
              )
            const inTheme = (one: string) =>
              shownAs(ink(`[data-theme='${theme}'] ${one}`) ?? ink(one))
            const rest = atRest(selector)
            return (
              declarations.every(({ property }) => property === 'color') &&
              inTheme(selector) === (inTheme(rest) ?? dialog[theme])
            )
          })
          .map(({ at }) => `${theme} ${at}`),
      ),
    )
    expect(same).toEqual([])
  })
})

describe('a light fill on a surface that unsets the light theme’s names', () => {
  // The scrim and the frost end the light theme's colours, so the muted grey
  // falls back to the dark theme's there: 2.4:1 on the welcome card.
  it.each([
    ['WelcomeScreen/WelcomeScreen', '.card'],
    ['WelcomeScreen/WelcomeScreen', '.thumbnailBar'],
    ['BlendFlameGallery/BlendFlameGallery', '.thumbnailBar'],
    ['VariationSelector/VariationSelector', '.speed-search-bar'],
  ])('sets the muted grey again: %s %s', (file, surface) => {
    const own = blocksOf(readCss(`components/${file}.module.css`))
      .filter(({ selectors }) =>
        selectors.includes(`[data-theme='light'] ${surface}`),
      )
      .flatMap(({ declarations }) => declarations)
      .filter(({ property }) => property === '--text-muted')
    expect(own.map(({ value }) => value)).toEqual([light.get('--text-muted')])
  })
})

describe('the sidebar', () => {
  it('has the theme’s ground wherever it paints one', () => {
    // A narrow window lays it over the canvas. Its text follows the theme, and
    // on a ground that was dark in both the light theme's was 2:1.
    const grounds = blocksOf(readCss('App.module.css'))
      .filter(({ selector }) => /^\.sidebar(OverDuel)?$/.test(selector))
      .flatMap(({ declarations }) => declarations)
      .filter(({ property }) => property.startsWith('background'))
      .map(({ value }) => value)
    expect(grounds.length).toBeGreaterThan(0)
    expect(
      grounds.filter((value) => !value.startsWith('var(--color-bg, ')),
    ).toEqual([])
  })
})

describe('a dialog’s main button', () => {
  it('is filled, and holds its white text at rest and under the pointer', () => {
    const own = blocksOf(readCss('components/Button/Button.module.css'))
      .filter(({ selectors }) =>
        selectors.includes('.button.primary:not(:disabled)'),
      )
      .flatMap(({ declarations }) => declarations)
    const value = (name: string) =>
      own.find(({ property }) => property === name)?.value ?? ''
    for (const state of ['', 'hover-']) {
      expect(value(`--${state}color`)).toBe('white')
      const fill = /^var\((--blue-\d+)\)$/.exec(value(`--${state}bg-color`))
      expect(fill, state).not.toBeNull()
      expect(
        contrast(WHITE, hex(palette.get(fill![1]!)!)),
      ).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('a surface that is dark in both themes', () => {
  // Its ground does not follow the theme, so nothing on it may: the export
  // dialog's animation preview had its controls on a white card in the light
  // theme, and the console a light line under its title.
  it.each([
    'components/ConsoleLog/ConsoleLog.module.css',
    'components/ExportPngDialog/FramePreviewGallery.module.css',
  ])('has one set of colours: %s', (file) => {
    expect(readCss(file)).not.toContain('data-theme')
  })
})
