// Pins release scan S4: two track loads resolved out of order. Only the
// newest load lands, and an analysis lands only on the track it was started
// for, whatever order the decodes and the analyses finish in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioAnalyzer } from './audioAnalysis'
import { createTrackLoads } from './trackLoads'
import type { AudioAnalyzer } from './audioAnalysis'

const track = (name: string) => ({ name }) as unknown as AudioBuffer
const analyzerOf = (name: string) => ({ name }) as unknown as AudioAnalyzer

/** Analyses that finish when the test says so, by track name. */
function harness() {
  const finish = new Map<
    string,
    { done: () => void; fail: (e: unknown) => void }
  >()
  const progress = new Map<string, (done: number, total: number) => void>()
  const signals = new Map<string, AbortSignal>()
  const landed: string[] = []
  const progressSeen: (number | null)[] = []
  const loads = createTrackLoads({
    analyze: (buffer, onProgress, signal) => {
      const name = (buffer as unknown as { name: string }).name
      progress.set(name, onProgress)
      signals.set(name, signal)
      return new Promise((resolve, reject) => {
        finish.set(name, {
          done: () => {
            resolve(analyzerOf(name))
          },
          fail: reject,
        })
      })
    },
    setAnalyzer: (analyzer) =>
      landed.push((analyzer as unknown as { name: string }).name),
    setProgress: (value) => progressSeen.push(value),
  })
  return { loads, finish, progress, signals, landed, progressSeen }
}

/** Lets the 30 ms yield before an analysis pass, and the promises, run. */
async function settle() {
  await vi.advanceTimersByTimeAsync(40)
}

describe('track loads', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the newer track when the older analysis finishes last', async () => {
    const h = harness()
    const a = h.loads.begin()
    expect(h.loads.adopt(a, track('kick'))).toBe(true)
    await settle()
    const b = h.loads.begin()
    expect(h.loads.adopt(b, track('quiet'))).toBe(true)
    await settle()
    // The kick file's pass was stopped when the quiet one took its place.
    expect(h.signals.get('kick')?.aborted).toBe(true)
    h.finish.get('quiet')?.done()
    h.finish.get('kick')?.done()
    await settle()
    expect(h.landed).toEqual(['quiet'])
  })

  it('drops an older decode that lands after a newer load began', async () => {
    const h = harness()
    const older = h.loads.begin()
    const newer = h.loads.begin()
    // The newer decode lands first, the older one after it.
    expect(h.loads.adopt(newer, track('quiet'))).toBe(true)
    expect(h.loads.adopt(older, track('kick'))).toBe(false)
    await settle()
    h.finish.get('quiet')?.done()
    await settle()
    expect(h.finish.has('kick')).toBe(false)
    expect(h.landed).toEqual(['quiet'])
  })

  it('lands nothing after Clear', async () => {
    const h = harness()
    const a = h.loads.begin()
    h.loads.adopt(a, track('kick'))
    await settle()
    h.progressSeen.length = 0
    h.loads.adopt(h.loads.begin(), undefined)
    h.progress.get('kick')?.(10, 20)
    h.finish.get('kick')?.done()
    await settle()
    expect(h.landed).toEqual([])
    expect(h.progressSeen).toEqual([])
  })

  it('still lands the loaded track while a newer load is only fetching', async () => {
    const h = harness()
    h.loads.adopt(h.loads.begin(), track('kick'))
    await settle()
    h.loads.begin()
    h.finish.get('kick')?.done()
    await settle()
    expect(h.landed).toEqual(['kick'])
  })

  it('says nothing for an analysis stopped by a newer track', async () => {
    // A rejection that escaped would fail this run as unhandled.
    const h = harness()
    h.loads.adopt(h.loads.begin(), track('kick'))
    await settle()
    h.loads.adopt(h.loads.begin(), track('quiet'))
    await settle()
    h.finish.get('kick')?.fail(new DOMException('stopped', 'AbortError'))
    h.finish.get('quiet')?.done()
    await settle()
    expect(h.landed).toEqual(['quiet'])
  })
})

describe('createAudioAnalyzer', () => {
  it('stops at its next yield once aborted', async () => {
    const length = 48_000 * 10
    const buffer = {
      sampleRate: 48_000,
      length,
      duration: 10,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(length),
    } as unknown as AudioBuffer
    const controller = new AbortController()
    let frames = 0
    const pass = createAudioAnalyzer(
      buffer,
      30,
      (done) => {
        frames = done
        if (done === 10) controller.abort()
      },
      controller.signal,
    )
    await expect(pass).rejects.toThrow()
    expect(frames).toBeLessThan(300)
  })
})
