import '@/commands/builtins'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDuelView, setDuelSidebarOpen } from '@/arcade/duel'
import { setActiveTab } from '@/lib/activeTab'
import { backDepth, popBack } from '@/lib/backStack'
import { setGlassPanels } from '@/lib/glass'
import { haptic } from '@/lib/haptics'
import { openDuel } from '@/test/openDuel'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { PEEK_HEIGHT, setRailDetent, SHEET_TRANSITION_MS } from './detents'
import { EditorRail } from './EditorRail'

// The real module is safe to call here: every method delegates to NO_HAPTICS
// until the native ports load, which they never do on the web. Restating all
// eight as a mock only created a second copy to keep in step with the module.
const impactLight = vi.spyOn(haptic, 'impactLight')
const impactMedium = vi.spyOn(haptic, 'impactMedium')
const selectionChanged = vi.spyOn(haptic, 'selectionChanged')
const selectionStart = vi.spyOn(haptic, 'selectionStart')
const selectionEnd = vi.spyOn(haptic, 'selectionEnd')

function mount(extra: Partial<Parameters<typeof EditorRail>[0]> = {}) {
  const ctx = createMockCommandContext()
  const props = {
    ctx,
    flame: ctx.flameDescriptor,
    onRandomize: vi.fn(),
    onMutate: vi.fn(),
    onQuickExport: vi.fn(),
    onOpenExportOptions: vi.fn(),
    onCoveredHeightChange: vi.fn(),
    ...extra,
  }
  const { unmount } = render(() => <EditorRail {...props} />)
  return { ...props, unmount }
}

const sheet = () => screen.getByTestId('editor-rail-sheet')

/** Pointer events carry the moment the input happened; fireEvent cannot set it. */
function pointerAt(type: string, clientY: number, timeStamp: number) {
  const event = new window.PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientY,
    pointerId: 1,
  })
  Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  return event
}

describe('EditorRail', () => {
  beforeEach(() => {
    window.innerHeight = 852
    window.dispatchEvent(new Event('resize'))
    // The detent outlives the component (it survives the remount at the
    // rail-or-deck threshold), so each test starts it back at the floor.
    setRailDetent('peek')
    impactLight.mockClear()
    impactMedium.mockClear()
    selectionChanged.mockClear()
    selectionStart.mockClear()
    selectionEnd.mockClear()
  })
  afterEach(() => {
    cleanup()
    closeDuelView()
  })

  it('builds the leading slot once', () => {
    // Written as a JSX attribute, `leading` compiles to a getter, so reading
    // it in the Show and again in the body constructed two shell bars. The
    // first kept its signals, effects and collapse timer alive under the
    // Show's memo until the whole rail disposed.
    let built = 0
    const Probe = () => {
      built++
      return <span />
    }
    const ctx = createMockCommandContext()
    render(() => (
      <EditorRail
        ctx={ctx}
        flame={ctx.flameDescriptor}
        onRandomize={vi.fn()}
        onMutate={vi.fn()}
        onQuickExport={vi.fn()}
        onOpenExportOptions={vi.fn()}
        leading={<Probe />}
      />
    ))
    expect(built).toBe(1)
  })

  it('starts at peek with four chips and the shutter', () => {
    mount()
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
    expect(
      screen.getAllByRole('tab').map((t) => t.textContent?.trim()),
    ).toEqual(['Variations', 'Shape', 'Colour', 'Vary'])
    expect(screen.getByRole('button', { name: 'Save image' })).toBeTruthy()
  })

  it('opens to medium on a chip tap and back to peek on the same chip', () => {
    const props = mount()
    const shape = screen.getByRole('tab', { name: 'Shape' })
    fireEvent.pointerDown(shape)
    fireEvent.click(shape)
    expect(sheet().style.height).toBe('375px')
    expect(shape.getAttribute('aria-selected')).toBe('true')
    expect(impactLight).toHaveBeenCalledTimes(2) // touch-down, then the latch
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(
      375 - PEEK_HEIGHT,
    )
    fireEvent.click(shape)
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(0)
  })

  it('switches panels without changing the detent', () => {
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Colour' }))
    expect(sheet().style.height).toBe('375px')
    expect(
      screen.getByRole('tab', { name: 'Colour' }).getAttribute('aria-selected'),
    ).toBe('true')
  })

  it('names the panel after its chip, and points every chip at the panel', () => {
    mount()
    const shape = () => screen.getByRole('tab', { name: 'Shape' })
    // The panel is built on the first open. Before it there is nothing to
    // point at, and a reference to a missing id is an error of its own.
    expect(shape().hasAttribute('aria-controls')).toBe(false)

    fireEvent.click(shape())
    // Four tabs with no tab panel: a screen reader announced the chips as
    // tabs and then found nothing they controlled.
    const panel = screen.getByRole('tabpanel', { name: 'Shape' })
    expect(panel.id).not.toBe('')
    for (const chip of screen.getAllByRole('tab'))
      expect(chip.getAttribute('aria-controls')).toBe(panel.id)

    // One panel for the four chips: it takes the name of whichever is open.
    fireEvent.click(screen.getByRole('tab', { name: 'Colour' }))
    expect(screen.getByRole('tabpanel', { name: 'Colour' })).toBe(panel)
  })

  it('follows a drag and settles by velocity, never below peek', () => {
    mount()
    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent(grabber, pointerAt('pointerdown', 800, 1000))
    fireEvent(grabber, pointerAt('pointermove', 700, 1100))
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT + 100}px`)
    // 1 px/ms, let go at once: a flick, so up a detent though peek is nearer.
    fireEvent(grabber, pointerAt('pointerup', 700, 1110))
    expect(sheet().style.height).toBe('375px')
    fireEvent(grabber, pointerAt('pointerdown', 500, 2000))
    fireEvent(grabber, pointerAt('pointermove', 900, 2100))
    fireEvent(grabber, pointerAt('pointerup', 900, 2110))
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
  })

  it('fills the sheet while a drag from peek grows it', () => {
    mount()
    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 800, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 700, pointerId: 1 })
    // Growing an empty sheet and filling it on release reads as a pop.
    const body = screen.getByTestId('editor-rail-body')
    expect(body.hidden).toBe(false)
  })

  it('keeps the panel mounted, and hides it once the sheet has shrunk', () => {
    vi.useFakeTimers()
    mount()
    const shape = screen.getByRole('tab', { name: 'Shape' })
    fireEvent.click(shape)
    const body = screen.getByTestId('editor-rail-body')
    expect(body.hidden).toBe(false)

    fireEvent.click(shape)
    // The sheet is still shrinking; emptying it now shows bare glass.
    expect(body.hidden).toBe(false)
    vi.advanceTimersByTime(SHEET_TRANSITION_MS + 1)
    expect(body.hidden).toBe(true)

    // Reopening reuses the same panel: every variation preview would
    // otherwise build its WebGPU context and its snapshot again.
    fireEvent.click(shape)
    expect(screen.getByTestId('editor-rail-body')).toBe(body)
    expect(body.hidden).toBe(false)
    vi.useRealTimers()
  })

  it('keeps the panel up when the keyboard shrinks the viewport', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Variations' }))
    const body = screen.getByTestId('editor-rail-body')
    expect(body.hidden).toBe(false)

    // A landscape phone with the keyboard open: 180px of visual viewport, so
    // medium floors onto peek although the sheet is still at medium. Hiding
    // the panel here takes the focus out of the field the keyboard was
    // opened for, which closes the keyboard and grows the viewport back.
    window.innerHeight = 180
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(SHEET_TRANSITION_MS + 1)
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
    expect(sheet().dataset['detent']).toBe('medium')
    expect(body.hidden).toBe(false)
    vi.useRealTimers()
  })

  it('waits for the focus to leave the panel before hiding it', () => {
    vi.useFakeTimers()
    mount()
    const vary = screen.getByRole('tab', { name: 'Vary' })
    fireEvent.click(vary)
    const body = screen.getByTestId('editor-rail-body')
    const inside = screen.getByRole('button', { name: 'Randomize' })
    inside.focus()
    fireEvent.focusIn(body)

    // Hiding the panel under the focus is what closes the keyboard, so the
    // sheet collapses without it and the panel follows once the focus goes.
    fireEvent.click(vary)
    vi.advanceTimersByTime(SHEET_TRANSITION_MS + 1)
    expect(body.hidden).toBe(false)

    inside.blur()
    fireEvent.focusOut(body)
    vi.advanceTimersByTime(SHEET_TRANSITION_MS + 1)
    expect(body.hidden).toBe(true)
    vi.useRealTimers()
  })

  it('settles a flick, and drops it once the finger has rested', () => {
    mount()
    const grabber = screen.getByTestId('editor-rail-grabber')

    // 50px in 16ms: a flick, and it goes one detent up from 146.
    grabber.dispatchEvent(pointerAt('pointerdown', 800, 0))
    grabber.dispatchEvent(pointerAt('pointermove', 750, 16))
    grabber.dispatchEvent(pointerAt('pointerup', 750, 32))
    expect(sheet().style.height).toBe('375px')

    // The same movement, but the finger rests on the sheet for a second and
    // a half before it lifts. That is a placement, not a flick: the sheet
    // settles at the detent nearest where it stands.
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
    grabber.dispatchEvent(pointerAt('pointerdown', 800, 1000))
    grabber.dispatchEvent(pointerAt('pointermove', 750, 1016))
    grabber.dispatchEvent(pointerAt('pointerup', 750, 2516))
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT}px`)
  })

  it('starts a drag from the height on screen, not the one it is opening to', () => {
    mount()
    const el = sheet()
    // The sheet is part-way through its 280ms opening when the finger lands.
    el.getBoundingClientRect = () => ({ height: 200 }) as DOMRect
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))

    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 500, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 450, pointerId: 1 })
    expect(sheet().style.height).toBe('250px')
  })

  it('freezes the sheet where it stands as the finger lands', () => {
    mount()
    const el = sheet()
    // The sheet is part-way through its 280ms opening when the finger lands.
    el.getBoundingClientRect = () => ({ height: 200 }) as DOMRect
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(el.style.height).toBe('375px')

    // The transition stops here, not at the first move: it would otherwise
    // keep travelling under the finger and jump by the distance it covered.
    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 500, pointerId: 1 })
    expect(el.style.height).toBe('200px')
    expect(el.classList.contains('dragging')).toBe(true)
  })

  it('leaves the detent alone when the grabber is tapped, not dragged', () => {
    mount()
    const el = sheet()
    el.getBoundingClientRect = () => ({ height: 200 }) as DOMRect
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))

    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 500, pointerId: 1 })
    fireEvent.pointerUp(grabber, { clientY: 500, pointerId: 1 })
    // Nothing moved, so the sheet keeps going where it was going; settling
    // from the frozen height would send a half-open sheet back to peek.
    expect(el.style.height).toBe('375px')
    expect(el.dataset['detent']).toBe('medium')
  })

  it('brackets the drag with a selection start and end', () => {
    mount()
    const grabber = screen.getByTestId('editor-rail-grabber')
    // Both plugins drop selectionChanged until a generator is prepared, so
    // the detent ticks are silent without the pair around them.
    fireEvent.pointerDown(grabber, { clientY: 800, pointerId: 1 })
    expect(selectionStart).toHaveBeenCalledTimes(1)
    expect(selectionEnd).not.toHaveBeenCalled()
    fireEvent.pointerMove(grabber, { clientY: 500, pointerId: 1 })
    expect(selectionChanged).toHaveBeenCalled()
    fireEvent.pointerUp(grabber, { clientY: 500, pointerId: 1 })
    expect(selectionEnd).toHaveBeenCalledTimes(1)
  })

  it('lets the sheet go when a second finger lands', () => {
    mount()
    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 800, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 700, pointerId: 1 })
    expect(sheet().style.height).toBe(`${PEEK_HEIGHT + 100}px`)

    // A pinch begins on the sheet. Tracking two fingers against one start
    // point walks the sheet around, so the drag ends where it stands.
    const second = new window.TouchEvent('touchstart', { bubbles: true })
    Object.defineProperty(second, 'touches', { value: [{}, {}] })
    document.dispatchEvent(second)
    const settled = sheet().style.height
    expect(settled).not.toBe(`${PEEK_HEIGHT + 100}px`)

    fireEvent.pointerMove(grabber, { clientY: 400, pointerId: 2 })
    expect(sheet().style.height).toBe(settled)
  })

  it('keeps the large detent clear of the top bar', () => {
    mount()
    // happy-dom applies no stylesheet, so the dock's padding is written here
    // as an iPhone 15 resolves it: the top bar's bottom plus the 8px gap
    // above the sheet, and the home indicator below it.
    const dock = screen.getByRole('region', { name: 'Editor controls' })
    dock.style.paddingTop = '119px'
    dock.style.paddingBottom = '42px'
    window.dispatchEvent(new Event('resize'))

    const grabber = screen.getByTestId('editor-rail-grabber')
    fireEvent.pointerDown(grabber, { clientY: 800, pointerId: 1 })
    fireEvent.pointerMove(grabber, { clientY: 0, pointerId: 1 })
    expect(sheet().style.height).toBe('691px')
    fireEvent.pointerUp(grabber, { clientY: 0, pointerId: 1 })
    expect(sheet().style.height).toBe('691px')
  })

  it('fires the shutter on tap and export options on a long press', () => {
    vi.useFakeTimers()
    const props = mount()
    const shutter = screen.getByRole('button', { name: 'Save image' })
    fireEvent.pointerDown(shutter)
    fireEvent.pointerUp(shutter)
    fireEvent.click(shutter)
    expect(props.onQuickExport).toHaveBeenCalledTimes(1)
    fireEvent.pointerDown(shutter)
    vi.advanceTimersByTime(600)
    fireEvent.pointerUp(shutter)
    fireEvent.click(shutter)
    expect(props.onOpenExportOptions).toHaveBeenCalledTimes(1)
    expect(props.onQuickExport).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('says what holding the shutter does, without drawing anything', () => {
    mount()
    const shutter = screen.getByRole('button', { name: 'Save image' })
    // The name says what a tap does. The hold was announced nowhere and
    // shown nowhere, so only someone who already knew could find it.
    expect(shutter.title).toBe('Save image, or hold for export options')
    const hint = document.getElementById(
      shutter.getAttribute('aria-describedby') ?? '',
    )
    expect(hint?.textContent).toBe('Hold for export options')
    // Read out, never drawn: the peek row keeps the controls it has.
    expect(hint?.hidden).toBe(true)
  })

  it('re-reports the covered height when the viewport changes', () => {
    const props = mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(
      375 - PEEK_HEIGHT,
    )
    // The phone is rotated: medium is 173 now, so the canvas must pan back.
    window.innerHeight = 393
    window.dispatchEvent(new Event('resize'))
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(
      173 - PEEK_HEIGHT,
    )
  })

  it('gives the canvas back when it unmounts', () => {
    const props = mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(
      375 - PEEK_HEIGHT,
    )
    props.unmount()
    expect(props.onCoveredHeightChange).toHaveBeenLastCalledWith(0)
  })

  it('reaches Mutate and Randomize through the Vary chip', () => {
    const props = mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Vary' }))
    // A real tap is a pointerdown then a click; the haptic rides the first.
    const randomize = screen.getByRole('button', { name: 'Randomize' })
    fireEvent.pointerDown(randomize)
    fireEvent.click(randomize)
    const mutate = screen.getByRole('button', { name: 'Mutate' })
    fireEvent.pointerDown(mutate)
    fireEvent.click(mutate)
    expect(props.onRandomize).toHaveBeenCalledTimes(1)
    expect(props.onMutate).toHaveBeenCalledTimes(1)
    expect(impactMedium).toHaveBeenCalledTimes(1)
  })

  it('comes back at the detent it had before the layout changed', () => {
    const first = mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(sheet().style.height).toBe('375px')

    // Crossing the rail-or-deck threshold unmounts this surface and mounts
    // the other one; the canvas is handed back on the way out.
    first.unmount()
    expect(first.onCoveredHeightChange).toHaveBeenLastCalledWith(0)

    const second = mount()
    expect(sheet().style.height).toBe('375px')
    expect(second.onCoveredHeightChange).toHaveBeenLastCalledWith(
      375 - PEEK_HEIGHT,
    )
  })

  it('docks the shell in front of the chips', () => {
    mount({ leading: <button type="button">Create, navigation</button> })
    const row = screen.getByTestId('editor-rail-leading')
    const firstChip = screen.getAllByRole('tab')[0]!
    expect(row.textContent).toBe('Create, navigation')
    // Leading means leading: the capsule comes before the first chip.
    expect(
      row.compareDocumentPosition(firstChip) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('answers back one detent at a time', () => {
    mount()
    setRailDetent('large')
    expect(backDepth()).toBe(1)

    expect(popBack()).toBe(true)
    expect(sheet().dataset.detent).toBe('medium')
    expect(popBack()).toBe(true)
    expect(sheet().dataset.detent).toBe('peek')

    // Peek is the floor: the rail is never dismissed, so back leaves the
    // registry and the next press is the app's to answer.
    expect(backDepth()).toBe(0)
    expect(popBack()).toBe(false)
  })

  it('leaves the tab order while a destination covers it', () => {
    mount()
    const dock = screen.getByRole('region', { name: 'Editor controls' })
    expect(dock.hasAttribute('inert')).toBe(false)

    // Home overlays the editor and the editor stays mounted, so without this
    // a keyboard or screen reader walked the rail, the chips and the capsule
    // behind it - fourteen controls that used to be unmounted here.
    setActiveTab('home')
    expect(dock.hasAttribute('inert')).toBe(true)
    // Out of reach, not gone: the sheet, its detent and the chip row are all
    // still here, which is the whole reason this stays mounted.
    expect(sheet().getAttribute('data-detent')).toBe('peek')
    expect(screen.getAllByRole('tab')).toHaveLength(4)

    setActiveTab('workspace')
    expect(dock.hasAttribute('inert')).toBe(false)

    // A duel's stage covers it the same way. This layout has no sidebar to
    // raise, so a stage that steps aside for one shows these controls.
    openDuel()
    expect(dock.hasAttribute('inert')).toBe(true)
    setDuelSidebarOpen(true)
    expect(dock.hasAttribute('inert')).toBe(false)
  })

  it('is glass past peek only with the Glass panels setting on', () => {
    try {
      // Off, the open sheet is solid, as it always was.
      setGlassPanels(false)
      mount()
      fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
      expect(sheet().classList.contains('opaque')).toBe(true)
      expect(sheet().classList.contains('glassPanel')).toBe(false)
      cleanup()
      setRailDetent('peek')

      setGlassPanels(true)
      mount()
      // Peek is the top bar's kind of glass either way.
      expect(sheet().classList.contains('glassPanel')).toBe(false)
      fireEvent.click(screen.getByRole('tab', { name: 'Shape' }))
      expect(sheet().classList.contains('glassPanel')).toBe(true)
      expect(sheet().classList.contains('opaque')).toBe(false)
    } finally {
      // The setting's default.
      setGlassPanels(true)
    }
  })
})
