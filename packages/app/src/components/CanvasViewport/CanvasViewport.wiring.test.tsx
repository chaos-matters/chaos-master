/**
 * CanvasViewport's wiring to what draws the canvas: the 2D camera shows the
 * zoom the music makes of the flame and writes the authored one, the cameras
 * take the framing's view shift, beside the deck and the sidebar and above the rail's
 * glass sheet, and Flam3 takes the export hook cut to the part on show and
 * the edge fade for what covers the canvas, on the 2D path and the 3D one
 * alike. A tap on the canvas is the editor's, and in show mode nobody's.
 * The framing test mocks the canvas away; here it renders,
 * with the cameras and Flam3 standing in as probes that keep the props they
 * were given.
 */
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import app from '@/App.module.css'
import { closeDuelView, setDuelSidebarOpen } from '@/arcade/duel'
import { examples } from '@/flame/examples'
import { setExportFrame } from '@/flame/renderStats'
import { setActiveTab } from '@/lib/activeTab'
import { setLeadingCover, setTrailingCover } from '@/lib/canvasFraming'
import { setGlassPanels } from '@/lib/glass'
import { enterShowMode, exitShowMode } from '@/stores/showMode'
import { openDuel } from '@/test/openDuel'
import { CanvasViewport, EDGE_FADE_COLOR } from './CanvasViewport'
import type { JSXElement } from 'solid-js'
import type { CanvasViewportProps } from './CanvasViewport'
import type { ExportImageType } from '@/flame/exportImageType'
import type { ViewShift } from '@/lib/canvasFraming'

interface CameraProps {
  viewShift: () => ViewShift
  zoom?: [() => number, unknown]
  viewZoom?: () => number
  position?: [() => { x: number; y: number }, unknown]
  rotation?: () => number
  theta?: [() => number, unknown]
  phi?: [() => number, unknown]
  radius?: [() => number, unknown]
  target?: [() => ArrayLike<number>, unknown]
  fov?: [() => number, unknown]
  roll?: [() => number, unknown]
  children: JSXElement
}

/** What the probes kept of the props they were given. */
interface Seen {
  camera2D?: CameraProps
  camera3D?: CameraProps
  flam3?: {
    covered?: boolean
    musicFrame?: () => unknown
    onExportImage?: ExportImageType
    edgeFadeColor: { x: number; y: number; z: number; w: number }
  }
}

const seen = vi.hoisted<Seen>(() => ({}))

vi.mock('@/lib/AutoCanvas', () => ({
  AutoCanvas: (props: { children: JSXElement }) => props.children,
}))
vi.mock('@/lib/WheelZoomCamera2D', () => ({
  WheelZoomCamera2D: (props: CameraProps) => {
    seen.camera2D = props
    return props.children
  },
}))
vi.mock('@/lib/WheelZoomCamera3D', () => ({
  WheelZoomCamera3D: (props: CameraProps) => {
    seen.camera3D = props
    return props.children
  },
}))
vi.mock('@/flame/Flam3', () => ({
  Flam3: (props: NonNullable<typeof seen.flam3>) => {
    seen.flam3 = props
    return null
  },
}))
vi.mock('@/components/ExportJobs/ExportJobHost', () => ({
  ExportJobHost: () => null,
}))
vi.mock('@/components/ExportJobs/ExportJobTracker', () => ({
  ExportJobTracker: () => null,
}))
vi.mock('@/components/ProgressBar/ProgressBar', () => ({
  ProgressBar: () => null,
}))
// The same 1100 x 820 canvas box as the framing test's tablet.
vi.mock('@/utils/useElementSize', () => ({
  useElementSize: () => () => ({
    width: 1100,
    height: 820,
    widthPX: 1100,
    heightPX: 820,
  }),
}))

/** A 380 px deck over the 1100 px canvas. */
const COVERED = 380 / 1100
/** 200 px of it under the glass sidebar. */
const COVERED_LEFT = 200 / 1100
/** Px of the 820 px canvas the rail's sheet covers above peek: a quarter. */
const SHEET = 205

const flat = examples.example1
const deep = {
  ...flat,
  renderSettings: { ...flat.renderSettings, dimensions: 3 as const },
}

const musicFrame = () => []
const [mayDrawSmaller, setMayDrawSmaller] = createSignal(true)

function mountViewport(
  effectiveFlame: typeof flat = flat,
  capture?: ExportImageType,
  railInset: number | (() => number) = 0,
  zoomFactor = 1,
  onCanvasClick = () => {},
  bar?: () => JSXElement,
) {
  const props = {
    railInset: typeof railInset === 'function' ? railInset : () => railInset,
    isMobile: () => false,
    showSidebar: () => true,
    onCanvasClick,
    onToggleMobileSidebar: () => {},
    flameDescriptor: flat,
    effectiveFlame: Object.assign(() => effectiveFlame, {
      zoomFactor: () => zoomFactor,
      musicFrame: () => (mayDrawSmaller() ? musicFrame : undefined),
    }),
    effectiveZoom: () => flat.renderSettings.camera.zoom,
    setFlameZoom: (zoom: number) => zoom,
    effectivePosition: () => ({ x: 0, y: 0 }),
    effectiveRotation: () => 0,
    effectiveTheta: () => 0.1,
    effectivePhi: () => 0.2,
    effectiveRadius: () => 3,
    effectiveTarget3D: () => new Float32Array([0, 0, 0]),
    effectiveFov: () => 50,
    effectiveRoll: () => 0,
    hoveredVariationType: () => null,
    hoveredCustomVarDef: () => null,
    hoveredBlendName: () => null,
    blendIntent: () => 'blend',
    exportDimensions: () => undefined,
    onExportImage: () => capture,
    theme: () => 'dark',
    canvasPixelRatio: () => 1,
  }
  return render(() => (
    <CanvasViewport {...(props as unknown as CanvasViewportProps)}>
      {bar?.()}
    </CanvasViewport>
  ))
}

afterEach(() => {
  exitShowMode()
  setExportFrame(undefined)
  closeDuelView()
  setActiveTab('workspace')
  setTrailingCover(0)
  setLeadingCover(0)
  setGlassPanels(true)
  vi.unstubAllGlobals()
  cleanup()
  delete seen.camera2D
  delete seen.camera3D
  delete seen.flam3
})

describe('a tap on the canvas', () => {
  it('reaches the editor, except in show mode', () => {
    const onCanvasClick = vi.fn()
    const { container } = mountViewport(flat, undefined, 0, 1, onCanvasClick)
    const canvas = container.querySelector('[data-tour-target="canvas"]')!

    enterShowMode()
    fireEvent.click(canvas)
    expect(onCanvasClick).not.toHaveBeenCalled()

    exitShowMode()
    fireEvent.click(canvas)
    expect(onCanvasClick).toHaveBeenCalledOnce()
  })

  it('is not a click on the bottom bar, which lies over it', () => {
    // On a narrow window a tap on the canvas slides the sidebar away: Blend's
    // button slid in the sidebar and the same click took it out again.
    const onCanvasClick = vi.fn()
    const pressed = vi.fn()
    const view = mountViewport(flat, undefined, 0, 1, onCanvasClick, () => (
      <div class={app.bottomBar}>
        <button onClick={pressed}>Blend...</button>
      </div>
    ))
    fireEvent.click(view.getByRole('button', { name: 'Blend...' }))
    expect(pressed).toHaveBeenCalledOnce()
    expect(onCanvasClick).not.toHaveBeenCalled()
  })

  it('is not a click on a bar button that takes itself away', () => {
    // Record, Discard and "Remove blend flame" are gone from the bar by the
    // time their click reaches the canvas.
    const onCanvasClick = vi.fn()
    const [shown, setShown] = createSignal(true)
    const view = mountViewport(flat, undefined, 0, 1, onCanvasClick, () => (
      <div class={app.bottomBar}>
        {shown() && <button onClick={() => setShown(false)}>Discard</button>}
      </div>
    ))
    fireEvent.click(view.getByRole('button', { name: 'Discard' }))
    expect(view.queryByRole('button', { name: 'Discard' })).toBeNull()
    expect(onCanvasClick).not.toHaveBeenCalled()
  })
})

describe('the 2D camera', () => {
  it('shows the zoom the music makes of the flame, and gestures keep the authored one', () => {
    const own = flat.renderSettings.camera.zoom
    mountViewport(flat, undefined, 0, 1.25)
    expect(seen.camera2D?.viewZoom?.()).toBeCloseTo(own * 1.25, 12)
    expect(seen.camera2D?.zoom?.[0]()).toBe(own)
  })

  it('shows the camera zoom itself with no music on the flame', () => {
    mountViewport()
    expect(seen.camera2D?.viewZoom?.()).toBe(flat.renderSettings.camera.zoom)
  })

  it("shows a main-canvas export's frame through that frame's camera, and gestures keep the document's", () => {
    // A playhead held after a seek made the camera read the keyframe track,
    // so a video with a zoom keyframe and a zoom row lost the music's zoom.
    mountViewport(flat, undefined, 0, 1.25)
    const own = flat.renderSettings.camera.zoom
    const frame = structuredClone(flat)
    frame.renderSettings.camera = {
      ...frame.renderSettings.camera,
      zoom: own * 3,
      position: [0.3, -0.1],
      rotation: 0.4,
    }
    setExportFrame(frame)
    expect(seen.camera2D?.viewZoom?.()).toBe(own * 3)
    expect(seen.camera2D?.zoom?.[0]()).toBe(own)
    expect(seen.camera2D?.position?.[0]().x).toBeCloseTo(0.3, 6)
    expect(seen.camera2D?.position?.[0]().y).toBeCloseTo(-0.1, 6)
    expect(seen.camera2D?.rotation?.()).toBe(0.4)

    setExportFrame(undefined)
    expect(seen.camera2D?.viewZoom?.()).toBeCloseTo(own * 1.25, 12)
    expect(seen.camera2D?.position?.[0]()).toEqual({ x: 0, y: 0 })
    expect(seen.camera2D?.rotation?.()).toBe(0)
  })
})

describe('the 3D camera', () => {
  it("shows a main-canvas export's frame through that frame's camera", () => {
    mountViewport(deep)
    expect(seen.camera3D?.theta?.[0]()).toBe(0.1)
    const frame = structuredClone(deep)
    frame.renderSettings.camera3D = {
      theta: 1.1,
      phi: 1.2,
      radius: 7,
      target: [1, 2, 3],
      fov: 40,
      roll: 0.3,
    }
    setExportFrame(frame)
    expect(seen.camera3D?.theta?.[0]()).toBe(1.1)
    expect(seen.camera3D?.phi?.[0]()).toBe(1.2)
    expect(seen.camera3D?.radius?.[0]()).toBe(7)
    expect(Array.from(seen.camera3D?.target?.[0]() ?? [])).toEqual([1, 2, 3])
    expect(seen.camera3D?.fov?.[0]()).toBe(40)
    expect(seen.camera3D?.roll?.[0]()).toBe(0.3)
  })
})

describe('the cameras', () => {
  it('take the shift that frames the flame beside what covers the canvas', () => {
    mountViewport()
    expect(seen.camera2D?.viewShift()).toEqual({ x: 0, y: 0 })

    setTrailingCover(380)
    expect(seen.camera2D?.viewShift().x).toBeCloseTo(-COVERED)
    expect(seen.camera2D?.viewShift().y).toBe(0)

    setTrailingCover(0)
    setLeadingCover(200)
    expect(seen.camera2D?.viewShift().x).toBeCloseTo(COVERED_LEFT)
  })

  it('give a 3D flame the same shift', () => {
    setTrailingCover(380)
    mountViewport(deep)

    expect(seen.camera2D).toBeUndefined()
    expect(seen.camera3D?.viewShift().x).toBeCloseTo(-COVERED)
  })

  it("take the shift that frames the flame above the rail's glass sheet", () => {
    // Half the 205 px the sheet covers, 102.5 of the canvas's 410 px
    // half-height: the slide the opaque sheet gives the canvas instead.
    mountViewport(flat, undefined, SHEET)
    expect(seen.camera2D?.viewShift()).toEqual({ x: 0, y: 0.25 })
    cleanup()

    mountViewport(deep, undefined, SHEET)
    expect(seen.camera3D?.viewShift()).toEqual({ x: 0, y: 0.25 })
  })

  it("take no shift for the rail's opaque sheet, which slides the canvas", () => {
    setGlassPanels(false)
    mountViewport(flat, undefined, SHEET)
    expect(seen.camera2D?.viewShift()).toEqual({ x: 0, y: 0 })
  })

  it('move with the sheet to a new detent, not ahead of it', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    )
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const runFrame = (now: number) => {
      for (const callback of frames.splice(0)) callback(now)
    }
    const [railInset, setRailInset] = createSignal(0)
    mountViewport(flat, undefined, railInset)

    setRailInset(SHEET)
    expect(seen.camera2D?.viewShift().y).toBe(0)
    runFrame(0)
    runFrame(70)
    const partWay = seen.camera2D?.viewShift().y ?? 0
    expect(partWay).toBeGreaterThan(0)
    expect(partWay).toBeLessThan(0.25)
    runFrame(280)
    expect(seen.camera2D?.viewShift()).toEqual({ x: 0, y: 0.25 })
  })
})

describe.each([
  ['a flat flame', flat],
  ['a 3D flame', deep],
])('Flam3, for %s,', (_, flame) => {
  it('takes the capture through the cut to the part on show', () => {
    const capture = vi.fn<ExportImageType>()
    mountViewport(flame, capture)

    const handed = seen.flam3?.onExportImage
    // Wrapped, not the capture itself, so what leaves the canvas is cut.
    expect(handed).toBeTypeOf('function')
    expect(handed).not.toBe(capture)
    // With nothing covered the cut is the whole canvas: the capture sees the
    // canvas it would have seen without the framing.
    const canvas = document.createElement('canvas')
    const info = { finalImageReady: true }
    handed?.(canvas, info)
    expect(capture).toHaveBeenCalledWith(canvas, info)
  })

  it('takes no capture when nothing waits for one', () => {
    mountViewport(flame)
    expect(seen.flam3?.onExportImage).toBeUndefined()
  })

  it('fades the edge beside the sidebar, and not while the deck covers it', () => {
    mountViewport(flame)
    expect(seen.flam3?.edgeFadeColor).toBe(EDGE_FADE_COLOR.dark)

    setTrailingCover(380)
    const fade = seen.flam3?.edgeFadeColor
    expect([fade?.x, fade?.y, fade?.z, fade?.w]).toEqual([0, 0, 0, 0])
  })

  it('draws nothing under Home or the Arcade, and an image export still draws', () => {
    mountViewport(flame)
    expect(seen.flam3?.covered).toBe(false)
    setActiveTab('home')
    expect(seen.flam3?.covered).toBe(true)
    setActiveTab('arcade')
    expect(seen.flam3?.covered).toBe(true)
    setActiveTab('workspace')
    expect(seen.flam3?.covered).toBe(false)

    cleanup()
    mountViewport(flame, vi.fn<ExportImageType>())
    setActiveTab('home')
    expect(seen.flam3?.covered).toBe(false)
  })

  it('hears of the music in the flame, while it may draw it smaller', () => {
    mountViewport(flame)
    expect(seen.flam3?.musicFrame).toBe(musicFrame)
    setMayDrawSmaller(false)
    expect(seen.flam3?.musicFrame).toBeUndefined()
    setMayDrawSmaller(true)
    expect(seen.flam3?.musicFrame).toBe(musicFrame)
  })

  it('draws nothing under a duel, until the sidebar is raised over it', () => {
    mountViewport(flame)
    openDuel()
    expect(seen.flam3?.covered).toBe(true)
    // The sidebar's randomizer keeps a picture of this canvas for every flame
    // in its history: stopped, it handed over the flame from before the duel.
    setDuelSidebarOpen(true)
    expect(seen.flam3?.covered).toBe(false)
    setDuelSidebarOpen(false)
    expect(seen.flam3?.covered).toBe(true)
    closeDuelView()
    expect(seen.flam3?.covered).toBe(false)
  })

  it("does not fade it while the rail's glass sheet covers the canvas's foot", () => {
    mountViewport(flame, undefined, SHEET)
    const fade = seen.flam3?.edgeFadeColor
    expect([fade?.x, fade?.y, fade?.z, fade?.w]).toEqual([0, 0, 0, 0])
  })
})
