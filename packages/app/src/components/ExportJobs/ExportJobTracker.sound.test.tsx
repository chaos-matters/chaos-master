// A finished background video whose track the browser could not encode says
// No sound in the tracker, beside its size and frame count; one with its
// sound says nothing about it.
import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { examples } from '@/flame/examples'
import { dismissJob, enqueueAnimationJob, setJobResult, } from '@/utils/exportJobs'
import { ExportJobTracker } from './ExportJobTracker'
import type { AnimationJobSpec } from '@/utils/exportJobs'

let job: string | undefined

afterEach(() => {
  if (job) dismissJob(job)
  job = undefined
  cleanup()
})

function finishedVideo(soundless: boolean | undefined) {
  job = enqueueAnimationJob({
    name: 'Aurora',
    flame: examples.example1,
    frameStart: 0,
    frameEnd: 119,
    playCount: 1,
  } as AnimationJobSpec)
  setJobResult(job, {
    blobUrl: 'blob:video',
    width: 640,
    height: 360,
    frames: 120,
    soundless,
  })
  render(() => <ExportJobTracker />)
}

describe('the export tracker on a finished video', () => {
  it('says No sound when the track could not be encoded', () => {
    finishedVideo(true)
    expect(screen.getByText(/640 × 360 · 120f · No sound/)).toBeTruthy()
  })

  it('says nothing about sound otherwise', () => {
    finishedVideo(undefined)
    expect(screen.getByText(/640 × 360 · 120f/)).toBeTruthy()
    expect(screen.queryByText(/No sound/)).toBeNull()
  })
})
