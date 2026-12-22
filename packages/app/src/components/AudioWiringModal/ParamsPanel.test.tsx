// Pins the wiring editor's envelope sliders: they show the times the envelope
// runs at, reach a three-second attack and a six-second release, and never
// clamp a longer time an imported wiring brought.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { ParamsPanel } from './ParamsPanel'
import type { AudioMappingEntry } from '@/utils/audioAnalysis'

const entry = (
  times: Pick<AudioMappingEntry, 'attackMs' | 'releaseMs'>,
): AudioMappingEntry => ({
  audioFeature: 'rms',
  target: { kind: 'renderSetting', param: 'exposure' },
  sensitivity: 1,
  range: [0.5, 1.5],
  ...times,
})

function renderPanel(value: AudioMappingEntry) {
  const updates: Partial<AudioMappingEntry>[] = []
  render(() => (
    <ParamsPanel
      entry={value}
      sourceByFeature={new Map()}
      onUpdate={(update) => updates.push(update)}
      onDelete={() => undefined}
    />
  ))
  return {
    updates,
    attack: screen.getByRole<HTMLInputElement>('slider', { name: 'Attack' }),
    release: screen.getByRole<HTMLInputElement>('slider', { name: 'Release' }),
  }
}

describe('the envelope sliders', () => {
  afterEach(() => {
    cleanup()
  })

  it('reach a three-second attack and a six-second release', () => {
    const { attack, release } = renderPanel(
      entry({ attackMs: 40, releaseMs: 150 }),
    )
    expect([attack.max, release.max]).toEqual(['3000', '6000'])
  })

  it('show the attack the envelope runs at when a row sets only the release', () => {
    const { attack } = renderPanel(entry({ releaseMs: 300 }))
    expect(attack.value).toBe('300')
    expect(screen.getAllByText('300ms')).toHaveLength(2)
  })

  it('keep an imported time past their end instead of clamping it', () => {
    const { attack, release } = renderPanel(
      entry({ attackMs: 4000, releaseMs: 8000 }),
    )
    expect([attack.value, release.value]).toEqual(['4000', '8000'])
    expect(screen.getByText('8000ms')).toBeTruthy()
  })
})

describe('the range of a row that scales the flame', () => {
  afterEach(() => {
    cleanup()
  })

  const ends = () =>
    ['Range start', 'Range end'].map((name) =>
      screen.getByRole<HTMLInputElement>('spinbutton', { name }),
    )

  it('reads as times the brightness the flame has', () => {
    renderPanel({ ...entry({}), range: [0.6, 1.9], relative: true })
    expect(ends().map((input) => input.value)).toEqual(['0.6', '1.9'])
    expect(screen.getAllByText('×')).toHaveLength(2)
    expect(screen.getByTitle("Times the flame's own brightness")).toBeTruthy()
  })

  it('reads as times the zoom the flame has', () => {
    renderPanel({
      ...entry({}),
      target: { kind: 'renderSetting', param: 'zoom' },
      relative: true,
    })
    expect(screen.getByTitle("Times the flame's own zoom")).toBeTruthy()
  })

  it('stays above 0, where there is no brightness to scale', () => {
    const { updates } = renderPanel({ ...entry({}), relative: true })
    const [start] = ends()
    expect(start!.min).toBe('0.01')
    fireEvent.change(start!, { target: { value: '0' } })
    expect(updates.at(-1)).toEqual({ range: [0.01, 1.5] })
  })

  it('keeps its number when the field is emptied', () => {
    const { updates } = renderPanel({ ...entry({}), relative: true })
    const [start] = ends()
    fireEvent.change(start!, { target: { value: '' } })
    expect(updates).toEqual([])
    expect(start!.value).toBe('0.5')
  })

  it('is a plain value on every other row', () => {
    const { updates } = renderPanel({
      ...entry({}),
      target: { kind: 'renderSetting', param: 'vibrancy' },
    })
    expect(screen.queryByText('×')).toBeNull()
    fireEvent.change(ends()[0]!, { target: { value: '-1' } })
    expect(updates.at(-1)).toEqual({ range: [-1, 1.5] })
  })
})
