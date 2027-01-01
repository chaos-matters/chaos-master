import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show, } from 'solid-js'
import { Portal } from 'solid-js/web'
import { vec2f, vec4f } from 'typegpu/data'
import { Checkbox } from '@/components/Checkbox/Checkbox'
import { ComputeGate, useComputeGate } from '@/contexts/ComputeGateContext'
import { COMPUTE_GATE_CAPACITY, DEFAULT_VARIATION_PREVIEW_POINT_COUNT, THUMBNAIL_PREVIEW_QUALITY, THUMBNAIL_PREVIEW_QUALITY_HOVER, } from '@/defaults'
import { examples } from '@/flame/examples'
import { animationDefs, getAnimationFlame } from '@/flame/examples/animations'
import { Flam3 } from '@/flame/Flam3'
import { Heart } from '@/icons'
import { AutoCanvas } from '@/lib/AutoCanvas'
import { Camera2D } from '@/lib/Camera2D'
import { Default3DPreviewCamera } from '@/lib/Camera3D'
import { Root } from '@/lib/Root'
import { byMouse } from '@/utils/byMouse'
import { deepClone } from '@/utils/clone'
import { detectHardwareTier, hardwareTiers } from '@/utils/hardwareTier'
import { loopFrameAt } from '@/utils/loopFrame'
import { formatRecentDate, loadRecentFlames } from '@/utils/recentFlames'
import { applyTracksToFlame } from '@/utils/timeline'
import { useIntersectionObserver } from '@/utils/useIntersectionObserver'
import { DISPLAY_VERSION } from '@/version'
import ui from './WelcomeScreen.module.css'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HardwareTier } from '@/utils/hardwareTier'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

type WelcomeScreenProps = {
  showDontShowAgain?: boolean
  onDontShowAgainChange?: (checked: boolean, ev: Event) => void
  onEnter: () => void
  /**
   * Leave the welcome screen for the Home tab rather than the editor. Home is
   * suppressed while this screen is up, so the handler has to both dismiss and
   * switch tabs — see App.tsx.
   */
  onBrowseGallery?: () => void
  onSelectFlame?: (
    flame: FlameDescriptor,
    tracks?: TimelineTrack[],
    /** The audio wiring a Recents entry was kept with. */
    audio?: AudioMapping,
    /** The timeline it was kept or made with, where it has its own. */
    config?: TimelineConfig,
  ) => void
  onStartTour?: (tourId: string) => void
  onShowAbout?: () => void
  hardwareTier?: HardwareTier | null
  onHardwareTierChange?: (tier: HardwareTier) => void
}

type GalleryItem = {
  id: string
  name: string
  flame: FlameDescriptor
  tracks?: TimelineTrack[]
  config?: TimelineConfig
  savedAt?: number
  audio?: AudioMapping
}

function FlameThumbnail(props: {
  flame: FlameDescriptor
  name: string
  onClick?: (flame: FlameDescriptor) => void
  tracks?: TimelineTrack[]
  /** The loop's own length and rate; without one, 90 frames at 30fps. */
  config?: TimelineConfig
  savedAt?: number
  onClickWithTracks?: (flame: FlameDescriptor, tracks?: TimelineTrack[]) => void
}) {
  const [container, setContainer] = createSignal<HTMLElement>()
  const intersection = useIntersectionObserver(container)
  const isVisible = createMemo(() => intersection()?.isIntersecting ?? false)

  const allowed = useComputeGate(() => ({
    isVisible: isVisible(),
    renderStatus: 'done', // Since we don't track Flam3 internal quality here yet, just request it while visible
    isSelected: hovered(),
  }))

  const [everAllowed, setEverAllowed] = createSignal(false)
  createEffect(() => {
    if (allowed()) setEverAllowed(true)
  })

  const [hovered, setHovered] = createSignal(false)
  const [animFrame, setAnimFrame] = createSignal(0)
  let rafId: number | undefined
  let startTime = 0

  function startAnimation() {
    // A duplicate pointerenter without a pointerleave between would otherwise
    // overwrite rafId with a second loop, orphaning the first one to recurse
    // forever uncancelled.
    if (rafId !== undefined) return
    startTime = globalThis.performance.now()

    function tick() {
      const elapsed = globalThis.performance.now() - startTime
      setAnimFrame(loopFrameAt(elapsed, props.config))
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
  }

  function stopAnimation() {
    if (rafId !== undefined) {
      cancelAnimationFrame(rafId)
      rafId = undefined
    }
    setAnimFrame(0)
  }

  onCleanup(() => {
    if (rafId !== undefined) cancelAnimationFrame(rafId)
  })

  const hasTracks = () => !!(props.tracks && props.tracks.length > 0)

  // Derive the displayed flame -- apply tracks when animating
  const displayFlame = (): FlameDescriptor => {
    if (!hovered() || !hasTracks()) return props.flame
    const frame = animFrame()
    const clone = deepClone(props.flame)
    applyTracksToFlame(props.tracks!, clone, frame)
    return clone
  }

  return (
    <button
      ref={setContainer}
      class={ui.thumbnail}
      onClick={() => {
        props.onClickWithTracks?.(props.flame, props.tracks)
        props.onClick?.(props.flame)
      }}
      onPointerEnter={byMouse(() => {
        setHovered(true)
        if (hasTracks()) startAnimation()
      })}
      onPointerLeave={() => {
        setHovered(false)
        stopAnimation()
      }}
      title={props.name}
    >
      <Show when={everAllowed() || isVisible()}>
        <Root adapterOptions={{ powerPreference: 'high-performance' }}>
          <AutoCanvas pixelRatio={1}>
            {(() => {
              const flameView = () => (
                <Flam3
                  quality={
                    hovered()
                      ? THUMBNAIL_PREVIEW_QUALITY_HOVER
                      : THUMBNAIL_PREVIEW_QUALITY
                  }
                  pointCountPerBatch={DEFAULT_VARIATION_PREVIEW_POINT_COUNT}
                  adaptiveFilterEnabled={false}
                  animationEnabled={false}
                  flameDescriptor={displayFlame()}
                  renderInterval={1}
                  onExportImage={undefined}
                  edgeFadeColor={vec4f(0)}
                  onAccumulatedPointCount={() => {}}
                />
              )
              return (
                <Show
                  when={(displayFlame().renderSettings.dimensions ?? 2) === 3}
                  fallback={
                    <Camera2D
                      position={vec2f(
                        ...displayFlame().renderSettings.camera.position,
                      )}
                      zoom={displayFlame().renderSettings.camera.zoom}
                      rotation={
                        displayFlame().renderSettings.camera.rotation ?? 0
                      }
                    >
                      {flameView()}
                    </Camera2D>
                  }
                >
                  <Default3DPreviewCamera
                    camera3D={displayFlame().renderSettings.camera3D}
                  >
                    {flameView()}
                  </Default3DPreviewCamera>
                </Show>
              )
            })()}
          </AutoCanvas>
        </Root>
      </Show>
      <div class={ui.thumbnailBar}>
        <span class={ui.thumbnailName}>{props.name}</span>
        <span class={ui.thumbnailMeta}>
          {(props.flame.renderSettings.dimensions ?? 2) === 3 && (
            <span class={ui.dimBadge} title="3D flame">
              3D
            </span>
          )}
          {props.savedAt && formatRecentDate(props.savedAt)}
          {hasTracks() && (
            <span
              class={ui.animatedBadge}
              title={`${props.tracks!.length} animation track${props.tracks!.length !== 1 ? 's' : ''}`}
            >
              <svg
                viewBox="0 0 14 14"
                width="10"
                height="10"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M7 2 L11 7 L7 12 L3 7 Z"
                  fill="currentColor"
                  opacity="0.3"
                />
                <path d="M7 2 L11 7 L7 12 L3 7 Z" />
                <line x1="0.5" y1="5" x2="2" y2="5" opacity="0.6" />
                <line x1="0.5" y1="7" x2="2" y2="7" opacity="0.6" />
                <line x1="0.5" y1="9" x2="2" y2="9" opacity="0.6" />
              </svg>
              {props.tracks!.length}
            </span>
          )}
        </span>
      </div>
    </button>
  )
}

export function WelcomeScreen(props: WelcomeScreenProps) {
  const recents = () => loadRecentFlames()

  const INITIAL_VISIBLE = 10

  // Animated examples -- one per unique exampleId to avoid duplicates
  const animExamples: GalleryItem[] = (() => {
    const seen = new Set<string>()
    const result: GalleryItem[] = []
    for (const anim of animationDefs) {
      if (!seen.has(anim.exampleId)) {
        seen.add(anim.exampleId)
        result.push({
          id: anim.id,
          name: anim.name,
          flame: getAnimationFlame(anim),
          tracks: anim.tracks,
          config: anim.config,
        })
      }
    }
    return result
  })()

  // Static examples (no animation)
  const staticExamples: GalleryItem[] = Object.entries(examples).map(
    ([id, flame]) => ({
      id,
      name: id,
      flame,
    }),
  )

  const recentItems: GalleryItem[] = recents().map((r) => ({
    id: r.id,
    name: r.name,
    flame: r.flame,
    tracks: r.tracks,
    config: r.config,
    savedAt: r.savedAt,
    ...(r.audio ? { audio: r.audio } : {}),
  }))

  const [showAllAnimated, setShowAllAnimated] = createSignal(false)
  const [showAllStatic, setShowAllStatic] = createSignal(false)

  const [detectedTier] = createResource(
    () => props.hardwareTier ?? '__detect__',
    async (key) => {
      if (key !== '__detect__') return key as HardwareTier
      return await detectHardwareTier()
    },
  )

  createEffect(() => {
    const detected = detectedTier()
    if (detected && !props.hardwareTier) {
      props.onHardwareTierChange?.(detected)
    }
  })

  const effectiveTier = () => props.hardwareTier ?? detectedTier()

  const visibleAnimated = () =>
    showAllAnimated() ? animExamples : animExamples.slice(0, INITIAL_VISIBLE)
  const visibleStatic = () =>
    showAllStatic() ? staticExamples : staticExamples.slice(0, INITIAL_VISIBLE)

  const handleSelect = (
    flame: FlameDescriptor,
    tracks?: TimelineTrack[],
    audio?: AudioMapping,
    config?: TimelineConfig,
  ) => {
    props.onSelectFlame?.(flame, tracks, audio, config)
    props.onEnter()
  }

  return (
    <Portal>
      <div
        class={ui.backdrop}
        onClick={(e) => {
          if (e.target === e.currentTarget) props.onEnter()
        }}
      >
        <ComputeGate capacity={COMPUTE_GATE_CAPACITY}>
          <div class={ui.card}>
            <div class={ui.gallerySection}>
              <Show
                when={!detectedTier.loading}
                fallback={
                  <div class={ui.galleryLoading}>
                    <span>Detecting hardware capabilities...</span>
                  </div>
                }
              >
                <div class={ui.galleryHeader}>
                  <span class={ui.galleryTitle}>Recent</span>
                </div>
                <Show
                  when={recentItems.length > 0}
                  fallback={
                    <div class={ui.galleryEmpty}>
                      <span>No recent flames yet</span>
                    </div>
                  }
                >
                  <div class={ui.galleryGrid}>
                    <For each={recentItems}>
                      {(item) => (
                        <FlameThumbnail
                          flame={item.flame}
                          name={item.name}
                          tracks={item.tracks}
                          config={item.config}
                          savedAt={item.savedAt}
                          onClickWithTracks={(flame, tracks) => {
                            handleSelect(flame, tracks, item.audio, item.config)
                          }}
                        />
                      )}
                    </For>
                  </div>
                </Show>

                <div
                  class={ui.galleryHeader}
                  style={{ 'margin-top': '1.25rem' }}
                >
                  <span class={ui.galleryTitle}>Animated Examples</span>
                </div>
                <div class={ui.galleryGrid}>
                  <For each={visibleAnimated()}>
                    {(item) => (
                      <FlameThumbnail
                        flame={item.flame}
                        name={item.name}
                        tracks={item.tracks}
                        config={item.config}
                        onClickWithTracks={(flame, tracks) => {
                          handleSelect(flame, tracks, undefined, item.config)
                        }}
                      />
                    )}
                  </For>
                </div>
                <Show when={animExamples.length > INITIAL_VISIBLE}>
                  <button
                    class={ui.showMoreBtn}
                    onClick={() => setShowAllAnimated((v) => !v)}
                  >
                    {showAllAnimated()
                      ? 'Show less'
                      : `Show more (${animExamples.length - INITIAL_VISIBLE} more)`}
                  </button>
                </Show>

                <div
                  class={ui.galleryHeader}
                  style={{ 'margin-top': '1.25rem' }}
                >
                  <span class={ui.galleryTitle}>Examples</span>
                </div>
                <div class={ui.galleryGrid}>
                  <For each={visibleStatic()}>
                    {(item) => (
                      <FlameThumbnail
                        flame={item.flame}
                        name={item.name}
                        onClick={handleSelect}
                      />
                    )}
                  </For>
                </div>
                <Show when={staticExamples.length > INITIAL_VISIBLE}>
                  <button
                    class={ui.showMoreBtn}
                    onClick={() => setShowAllStatic((v) => !v)}
                  >
                    {showAllStatic()
                      ? 'Show less'
                      : `Show more (${staticExamples.length - INITIAL_VISIBLE} more)`}
                  </button>
                </Show>
              </Show>
            </div>

            <div class={ui.content}>
              <div class={ui.branding}>
                <h1 class={ui.title}>Lumen Apeiron</h1>
                <p class={ui.subtitle}>
                  Chaos Master — create and animate fractal flames using the
                  chaos game algorithm
                </p>
              </div>

              <Show when={props.onStartTour}>
                <div class={ui.tourSection}>
                  <span class={ui.tourSectionTitle}>Guided Tours</span>
                  <div class={ui.tourButtons}>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('example1-creation')}
                    >
                      <span class={ui.tourBtnTitle}>Example 1 Creation</span>
                      <span class={ui.tourBtnSubtitle}>
                        Recreate the first example
                      </span>
                    </button>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('example2-creation')}
                    >
                      <span class={ui.tourBtnTitle}>Example 2 Creation</span>
                      <span class={ui.tourBtnSubtitle}>Spirals & Color</span>
                    </button>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('flame-creation')}
                    >
                      <span class={ui.tourBtnTitle}>Flame Creation</span>
                      <span class={ui.tourBtnSubtitle}>
                        Build a fractal from scratch
                      </span>
                    </button>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('app')}
                    >
                      <span class={ui.tourBtnTitle}>App Tour</span>
                      <span class={ui.tourBtnSubtitle}>
                        Canvas, controls &amp; sharing
                      </span>
                    </button>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('sidebar')}
                    >
                      <span class={ui.tourBtnTitle}>Sidebar Tour</span>
                      <span class={ui.tourBtnSubtitle}>
                        Parameters, variations &amp; editing
                      </span>
                    </button>
                    <button
                      class={ui.tourBtn}
                      onClick={() => props.onStartTour?.('timeline')}
                    >
                      <span class={ui.tourBtnTitle}>Timeline Tour</span>
                      <span class={ui.tourBtnSubtitle}>
                        Animation &amp; keyframes
                      </span>
                    </button>
                  </div>
                </div>
              </Show>

              <div class={ui.actions}>
                <button class={ui.startBtn} onClick={props.onEnter}>
                  Start
                </button>

                {/* The quieter alternative to Start: a way into the app that
                    shows the work first. Deliberately unstyled-looking next to
                    the primary — no gradient, no shadow — so the hierarchy
                    reads at a glance. */}
                <Show when={props.onBrowseGallery}>
                  <button
                    class={ui.browseBtn}
                    onClick={() => props.onBrowseGallery?.()}
                  >
                    Browse the gallery
                  </button>
                </Show>

                <label class={ui.dontShow}>
                  <Checkbox
                    checked={props.showDontShowAgain ?? false}
                    onChange={(checked, ev) => {
                      props.onDontShowAgainChange?.(checked, ev)
                    }}
                  />
                  <span>Don't show on startup</span>
                </label>
              </div>

              <div class={ui.hardwareTierSection}>
                <span class={ui.hardwareTierLabel}>Hardware Tier</span>
                <div class={ui.hardwareTierPills}>
                  {hardwareTiers.map((tier) => (
                    <button
                      class={ui.hardwareTierPill}
                      classList={{
                        [ui.hardwareTierPillActive!]: tier === effectiveTier(),
                      }}
                      onClick={() => props.onHardwareTierChange?.(tier)}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>

              <div class={ui.techPills}>
                <span class={`${ui.techPill} ${ui.techPillCyan}`}>WebGPU</span>
                <span class={`${ui.techPill} ${ui.techPillBlue}`}>TypeGPU</span>
                <span class={`${ui.techPill} ${ui.techPillGreen}`}>
                  SolidJS
                </span>
                <a
                  class={`${ui.techPill} ${ui.supportPill}`}
                  href="https://ko-fi.com/chaosmatters"
                  target="_blank"
                  title="Support Lumen Apeiron"
                >
                  <Heart />
                  Support
                </a>
                <Show when={props.onShowAbout}>
                  <button
                    class={`${ui.techPill} ${ui.aboutPill}`}
                    onClick={() => props.onShowAbout?.()}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                    v{DISPLAY_VERSION}
                  </button>
                </Show>
              </div>
            </div>
          </div>
        </ComputeGate>
      </div>
    </Portal>
  )
}
