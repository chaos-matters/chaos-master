import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { examples } from '@/flame/examples'
import { cancelSessionRecording, startSessionRecording, } from '@/recorder/recorder'
import { deckRecorderOffset, recorderExportPending, recorderOffset, recorderSavePending, recorderVisible, setDeckRecorderOffset, setDeckRecorderVisible, setRecorderExportPending, setRecorderOffset, setRecorderSavePending, setRecorderVisible, } from './recorderUi'

describe('recorder visibility guard', () => {
  beforeEach(() => {
    cancelSessionRecording()
    setRecorderExportPending(false)
    setRecorderSavePending(false)
    setRecorderVisible(true)
  })

  afterEach(() => {
    cancelSessionRecording()
    setRecorderExportPending(false)
    setRecorderSavePending(false)
    setRecorderVisible(true)
  })

  it('keeps the recorder visible until an active recording ends', () => {
    expect(startSessionRecording(examples.example1)).toEqual({ ok: true })

    setRecorderVisible(false)
    expect(recorderVisible()).toBe(true)

    cancelSessionRecording()
    setRecorderVisible(false)
    expect(recorderVisible()).toBe(false)
  })

  it('keeps the recorder visible until a caption save settles', () => {
    setRecorderSavePending(true)
    expect(recorderSavePending()).toBe(true)

    setRecorderVisible(false)
    expect(recorderVisible()).toBe(true)

    setRecorderSavePending(false)
    setRecorderVisible(false)
    expect(recorderVisible()).toBe(false)
  })

  it('keeps the recorder visible until a live interface export settles', () => {
    setRecorderExportPending(true)
    expect(recorderExportPending()).toBe(true)

    setRecorderVisible(false)
    expect(recorderVisible()).toBe(true)

    setRecorderExportPending(false)
    setRecorderVisible(false)
    expect(recorderVisible()).toBe(false)
  })
})

describe("the tablet recorder's place", () => {
  afterEach(() => {
    setDeckRecorderVisible(false)
    setDeckRecorderOffset(null)
    setRecorderOffset(null)
  })

  it('is the corner every time it is shown', () => {
    setDeckRecorderVisible(true)
    setDeckRecorderOffset({ x: 420, y: 380 })
    setDeckRecorderVisible(false)

    setDeckRecorderVisible(true)
    expect(deckRecorderOffset()).toBeNull()
  })

  it('stays where it was dragged while it is up', () => {
    setDeckRecorderVisible(true)
    setDeckRecorderOffset({ x: 420, y: 380 })

    setDeckRecorderVisible(true)
    expect(deckRecorderOffset()).toEqual({ x: 420, y: 380 })
  })

  it('is not the desktop recorder one', () => {
    setRecorderOffset({ x: 900, y: 40 })

    setDeckRecorderVisible(true)
    expect(deckRecorderOffset()).toBeNull()
    expect(recorderOffset()).toEqual({ x: 900, y: 40 })
  })
})
