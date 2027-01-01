import { describe, expect, it } from 'vitest'
import { deepClone } from '@/utils/clone'
import { applyTracksToFlame } from '@/utils/timeline'
import { validateFlame } from '../schema/flameSchema'
import { animationDefs } from './animations'
import { examples } from './index'
import type { FlameDescriptor } from '../schema/flameSchema'
import type { AnimationDef } from './animations'

/** The newest examples, in the order the lists show them. */
const NEWEST = [
  'silkCurrentGnarl',
  'solarLotus',
  'goldenNautilus',
  'aurelianLoom',
  'poincareRosette',
  'venetianBubbleLattice',
  'illuminatedDragon',
]

/** The loops among them, in the same order. */
const NEWEST_LOOPS = [
  ['silk-current-gnarl', 'silkCurrentGnarl', 180],
  ['solar-lotus', 'solarLotus', 150],
  ['golden-nautilus', 'goldenNautilus', 150],
  ['aurelian-loom', 'aurelianLoom', 90],
] as const

/** Every example there was before them, in its order. */
const EARLIER = [
  'benchmark',
  'sierpinskiTriangle',
  'sierpinskiCarpet',
  'kochCurve',
  'barnsleyFern',
  'heighwayDragon',
  'cantorDust',
  'sierpinskiTetrahedron',
  'mengerSponge',
  'cliffordCsch2',
  'initExample',
  'initExample3D',
  'example1',
  'example2',
  'example3',
  'example4',
  'example5',
  'example6',
  'example7',
  'example8',
  'example9',
  'example10',
  'example11',
  'example12',
  'example13',
  'example14',
  'example15',
  'example16',
  'example17',
  'example18',
  'example19',
  'example20',
  'example21',
  'example22',
  'example24',
  'example25',
  'example26',
  'example27',
  'example28',
  'example29',
  'example30',
  'example31',
  'example32',
  'example33',
  'example34',
  'example35',
  'example36',
  'example37',
  'example38',
  'example39',
  'example40',
  'example41',
  'example42',
  'example43',
  'example44',
  'example45',
  'example46',
  'linear1',
  'invCircleEx1',
  'invCircleEx2',
  'invCircle2Ex1',
  'neonJulianCosmos',
  'goldenApollonianGasket',
  'cyberneticSwirl',
]

const catalog = examples as Record<string, FlameDescriptor | undefined>
const byId = (id: string) => animationDefs.find((a) => a.id === id)

/** The number a track's path names in a flame, or undefined. */
function valueAt(flame: FlameDescriptor, path: string): unknown {
  const parts = path.split('.')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transforms = flame.transforms as Record<string, any>
  if (parts[0] === 'transform' && parts.length === 4) {
    const [, tid, group, coef] = parts
    return transforms[tid!]?.[group!]?.[coef!]
  }
  if (parts.length === 3) {
    const [tid, vid, param] = parts
    return transforms[tid!]?.variations?.[vid!]?.params?.[param!]
  }
  return undefined
}

describe('the newest examples', () => {
  it('come first, in their order', () => {
    expect(Object.keys(examples).slice(0, NEWEST.length)).toEqual(NEWEST)
  })

  it('leave every earlier example where it was', () => {
    expect(Object.keys(examples).slice(NEWEST.length)).toEqual(EARLIER)
  })

  it.each(NEWEST)('%s validates, by Lumen Apeiron', (id) => {
    const flame = catalog[id]
    expect(flame, id).toBeDefined()
    const validated = validateFlame(deepClone(flame!))
    expect(validated.metadata?.author).toBe('Lumen Apeiron')
    expect(validated.metadata?.name).toBeTruthy()
    expect(Object.keys(validated.transforms)).not.toHaveLength(0)
  })

  it('their loops come first among the animations, in their order', () => {
    expect(
      animationDefs.slice(0, NEWEST_LOOPS.length).map((a) => a.id),
    ).toEqual(NEWEST_LOOPS.map(([id]) => id))
  })

  describe.each(NEWEST_LOOPS)('%s', (animId, exampleId, endFrame) => {
    const anim = (): AnimationDef => {
      const found = byId(animId)
      expect(found, animId).toBeDefined()
      return found!
    }

    it('animates its own example on its own timeline', () => {
      expect(anim().exampleId).toBe(exampleId)
      expect(anim().name).toBe(catalog[exampleId]?.metadata?.name)
      expect(anim().config).toMatchObject({
        fps: 30,
        startFrame: 0,
        endFrame,
        loop: true,
      })
    })

    it('has tracks whose paths exist and that end where they start', () => {
      const flame = catalog[exampleId]!
      for (const track of anim().tracks) {
        expect(
          typeof valueAt(flame, track.parameterPath),
          track.parameterPath,
        ).toBe('number')
        const first = track.keyframes[0]!
        const last = track.keyframes.at(-1)!
        expect(first.frame, track.parameterPath).toBe(0)
        expect(last.frame, track.parameterPath).toBe(endFrame)
        expect(last.value, track.parameterPath).toBe(first.value)
      }
    })

    it('moves the value each path names', () => {
      const flame = catalog[exampleId]!
      for (const track of anim().tracks) {
        const key = track.keyframes[Math.floor(track.keyframes.length / 2)]!
        const moved = deepClone(flame)
        applyTracksToFlame(anim().tracks, moved, key.frame)
        expect(
          valueAt(moved, track.parameterPath),
          track.parameterPath,
        ).toBeCloseTo(key.value as number, 9)
      }
    })
  })
})
