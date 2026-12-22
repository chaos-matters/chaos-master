/**
 * On the deck layout the navigation rail is the app's shell and stays on
 * screen, so the Arcade hub starts after its column, as Home does. The hub
 * covered the whole screen there: Create, Library, More and Settings sat
 * under it, and its own back button was the only way out.
 */
import { cleanup, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArcadeHub } from './ArcadeHub'
import ui from './ArcadeHub.module.css'

const [deckFits, setDeckFits] = createSignal(false)

vi.mock('@/stores/workspaceLayoutStore', () => ({
  deckFits: () => deckFits(),
}))

afterEach(() => {
  cleanup()
  setDeckFits(false)
})

describe('the Arcade hub beside the navigation rail', () => {
  it('leaves the rail uncovered on the deck layout only', () => {
    render(() => <ArcadeHub onBackToEditor={vi.fn()} />)
    const hub = screen.getByRole('region', { name: 'Lumen Arcade' })
    expect(hub.classList.contains(ui.deck!)).toBe(false)

    setDeckFits(true)
    expect(hub.classList.contains(ui.deck!)).toBe(true)

    setDeckFits(false)
    expect(hub.classList.contains(ui.deck!)).toBe(false)
  })
})
