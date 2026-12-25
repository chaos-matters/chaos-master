/**
 * The partner gallery's hover preview, and the pick that commits a partner.
 *
 * A hover shows a child of the two flames for Breed, the blend for Blend and
 * Morph in 2D, and nothing for Evolve and Diff, which never use a blend (the
 * tile's name still shows over the canvas, as it does over a preview shown).
 *
 * The preview is drawn over the document and never written into it: the
 * canvas takes `partner` and `over`, and everything else reads the flame the
 * user has. So a save, a take, a scripted render or an undo needs to know
 * nothing about a hover. Two kinds of code still end one:
 *
 * - MainWorkspace, before every authored write and every undo and redo, so
 *   the canvas shows what the change did and not a partner over it;
 * - whoever takes the pixels off the live canvas (the flash export, the
 *   export dialog, the share link's card, the Discord post), so the picture
 *   and the flame it carries agree.
 *
 * The gallery ends its own preview however it goes away, when Home or the
 * Arcade covers it and when the page is hidden (BlendFlameGallery).
 *
 * A pick names its weight, so the step a take records replays to the blend
 * the viewer saw instead of to whatever weight the replay's document held:
 * every gallery pick starts at the default, as the preview shows it, whatever
 * the previous weight was.
 */
import { batch, createMemo, createSignal } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { DEFAULT_BLEND_WEIGHT } from '@/flame/blend'
import { breedFlames } from '@/flame/breedFlame'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { deepClone } from '@/utils/clone'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/** Which picker the gallery is serving. */
export type BlendIntent = 'blend' | 'morph' | 'breed' | 'evolve' | 'diff'

/**
 * How long a candidate must stay hovered before its child is rendered.
 *
 * Slightly longer than the gallery's own 120ms clear delay: a child has a
 * different transform structure from its parent, so showing one rebuilds the
 * IFS pipeline, and sweeping the pointer down a list must not do that once
 * per tile.
 */
export const BREED_PREVIEW_DELAY_MS = 220

export type UseWorkspaceBlendPickParams = {
  /** The workspace document. Read when a preview starts, never at setup. */
  flame: () => FlameDescriptor
  /** Runs a registered command against the workspace. */
  execute: (id: string, ...args: unknown[]) => void
  /** Which picker the gallery is serving; a blend when omitted. */
  intent?: () => BlendIntent
}

/** What the canvas shows over the document while a tile is hovered. */
type Hover = { blend: FlameDescriptor } | { breed: FlameDescriptor }

const in3D = (flame: FlameDescriptor) => flame.renderSettings.dimensions === 3

export function useWorkspaceBlendPick(params: UseWorkspaceBlendPickParams) {
  const intent = params.intent ?? (() => 'blend' as const)
  const [hover, setHover] = createSignal<Hover>()
  let breedTimer: ReturnType<typeof setTimeout> | undefined

  /** The partner the canvas blends in for the hover, checked like the
   *  document's own. The canvas mixes it at the default weight. */
  const partner = createMemo(() => {
    const shown = hover()
    return shown && 'blend' in shown ? tryValidateFlame(shown.blend) : undefined
  })

  /**
   * The child generated for whichever candidate is hovered, so clicking opens
   * the breed gallery on the flame you were actually looking at rather than
   * nine unrelated ones.
   */
  const breedChild = () => {
    const shown = hover()
    return shown && 'breed' in shown ? shown.breed : undefined
  }

  /** `flame` as the canvas draws it: the hovered child while there is one,
   *  under the document's own camera and render settings. */
  function over(flame: FlameDescriptor): FlameDescriptor {
    const child = breedChild()
    if (child === undefined) return flame
    return {
      ...child,
      // A getter, because `unwrap` (and so `deepClone`) swaps a store proxy
      // held as a plain value for its raw object, and what the canvas reads
      // here would stop following the document.
      get renderSettings() {
        return flame.renderSettings
      },
    }
  }

  /** End whatever hover preview is showing, or about to. */
  function end(): void {
    clearTimeout(breedTimer)
    breedTimer = undefined
    setHover(undefined)
  }

  /**
   * Hovering a candidate while breeding shows an actual CHILD of the two
   * flames, not a 40% blend of them.
   *
   * A blend is the wrong thing to show here twice over: it is not what
   * breeding produces, and it cannot render at all in 3D — `ifsPipeline3D`
   * has no blend input, so the old preview changed the hovered NAME while the
   * picture sat still. A real child works in both dimensions, because
   * `breedFlames` carries `variations3D`.
   *
   * Debounced, and this matters: a child has a different transform STRUCTURE
   * from its parent, so applying one rebuilds the IFS pipeline. Sweeping the
   * pointer across a list must not rebuild once per tile.
   */
  function previewBreedChild(flame: FlameDescriptor): void {
    clearTimeout(breedTimer)
    breedTimer = setTimeout(() => {
      const [child] = breedFlames(unwrap(params.flame()), flame, {
        count: 1,
        crossoverMode: 'uniform',
        mutationStrength: 0.1,
      })
      if (child !== undefined) setHover({ breed: child })
    }, BREED_PREVIEW_DELAY_MS)
  }

  /**
   * The gallery's hover, and `null` ends it. A kind the last hover did not
   * show ends that one first: the intent can change inside the gallery's
   * clear delay.
   */
  function preview(flame: FlameDescriptor | null): void {
    const serving = intent()
    if (flame === null || serving === 'evolve' || serving === 'diff') {
      end()
    } else if (serving === 'breed') {
      // The last child stays up until this tile's is ready.
      if (breedChild() === undefined) end()
      previewBreedChild(flame)
    } else if (in3D(flame) || in3D(params.flame())) {
      // Blending is 2D-only: `ifsPipeline3D.update()` takes a single flame —
      // it has no blend input at all, so a partner is silently ignored in 3D,
      // whichever of the two flames is 3D. So nothing is shown, the last
      // tile's preview ends, and no badge names a blend the canvas lacks.
      end()
    } else {
      clearTimeout(breedTimer)
      setHover({ blend: deepClone(flame) })
    }
  }

  /** Run a commit that follows a preview. One batch, so nothing renders or
   *  rebuilds for the flame without either in between. */
  function commit(run: () => void): void {
    batch(() => {
      end()
      run()
    })
  }

  /** Commit a partner picked in the gallery, at the weight its preview showed. */
  function pick(flame: FlameDescriptor): void {
    commit(() => {
      params.execute('flame.setBlendFlame', flame, DEFAULT_BLEND_WEIGHT)
    })
  }

  /** Name the hovered tile, or `null` for none: the gallery calls it after
   *  `preview`. */
  const [hovered, name] = createSignal<string | null>(null)
  /** The name the badge over the canvas shows: only while the tile's preview
   *  is on the canvas, which a blend in 3D never is. Evolve and Diff preview
   *  nothing, and their badge says what a click does. */
  const badge = () =>
    ['evolve', 'diff'].includes(intent()) ||
    (intent() === 'breed' ? breedChild() : partner())
      ? hovered()
      : null

  return { preview, end, breedChild, partner, over, commit, pick, badge, name }
}
