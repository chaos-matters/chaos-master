import '@/commands/builtins'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { pilot, pilotLog, resetPilot, startPilot } from './pilot'
import { finishPilot } from './pilotActions'
import type { PilotDriving, PilotEnded } from './pilot'

function drivingCtx(
  session: Pick<PilotDriving, 'mode' | 'title'> & { topic?: string } = {
    mode: 'teach',
    topic: 'color',
    title: 'Teaching: Colour and tone',
  },
) {
  const ctx = createMockCommandContext()
  ctx.recorder!.stop = vi.fn(
    () =>
      ({
        version: 1,
        actions: [{ t: 0, id: 'flame.setExposure', args: [0.3] }],
      }) as never,
  )
  startPilot({
    ...session,
    stepBudget: 25,
    allowed: ['flame.'],
    qualityRankAtStart: 1,
  })
  return ctx
}

const ended = () => pilot() as PilotEnded

describe('finishPilot', () => {
  afterEach(() => {
    resetPilot()
  })

  it('marks the take saved once the library write settles', async () => {
    const ctx = drivingCtx()
    const result = await finishPilot(ctx, 'finished', { title: 'Warm tones' })
    expect(result).toMatchObject({ phase: 'ended', saved: true })
    expect(ended().sessionName).toBe('Lesson: Colour and tone — Warm tones')
    expect(ended().saved).toBe(true)
    expect(ctx.arcade!.toast).toHaveBeenCalledWith(
      'Saved "Lesson: Colour and tone — Warm tones"',
    )
  })

  it('reports a failed save without losing the take', async () => {
    const ctx = drivingCtx()
    ctx.recorder!.save = vi.fn(() => Promise.reject(new Error('quota')))
    const result = await finishPilot(ctx, 'stopped', { title: 'Warm tones' })

    // The session still ended, and the end card can still name it.
    expect(result).toMatchObject({
      phase: 'ended',
      reason: 'stopped',
      saved: false,
    })
    expect(ended().sessionName).toBe(
      'Lesson (stopped): Colour and tone — Warm tones',
    )
    expect(ended().saved).toBe(false)
    expect(ctx.arcade!.toast).toHaveBeenCalledWith(
      'Could not save "Lesson (stopped): Colour and tone — Warm tones" to your library',
    )
    expect(pilotLog().some((entry) => entry.kind === 'error')).toBe(true)
  })

  it('files a Beats take under Beats, finished or stopped', async () => {
    const beats = {
      mode: 'beats' as const,
      title: 'Wiring your flame to the beat',
    }
    const ctx = drivingCtx(beats)
    await finishPilot(ctx, 'finished', { title: 'Ember Pulse' })
    expect(ended().sessionName).toBe('Beats: Ember Pulse')

    resetPilot()
    const stopped = drivingCtx(beats)
    await finishPilot(stopped, 'stopped')
    expect(ended().sessionName).toBe('Beats (stopped): Beats')
  })

  it('returns `saved` unset when nothing was recorded', async () => {
    const ctx = drivingCtx()
    ctx.recorder!.stop = vi.fn(() => undefined)
    const result = await finishPilot(ctx, 'finished', { title: 'Warm tones' })
    expect(result).toMatchObject({ phase: 'ended' })
    expect((result as PilotEnded).saved).toBeUndefined()
    expect(ctx.recorder!.save).not.toHaveBeenCalled()
  })

  it('leaves `saved` unset while the write is still in flight', async () => {
    const ctx = drivingCtx()
    let release: () => void = () => {}
    ctx.recorder!.save = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const finishing = finishPilot(ctx, 'finished', { title: 'Warm tones' })
    expect(pilot().phase).toBe('ended')
    expect(ended().saved).toBeUndefined()
    release()
    await finishing
    expect(ended().saved).toBe(true)
  })
})
