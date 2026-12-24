// A command the editor refuses answers the agent with the reason, inside an
// Arcade session and outside one: no success, no step spent, nothing in the
// take, and the document as it was.
import '@/commands/builtins'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pilotStepsRemaining, resetPilot, startPilot } from '@/arcade/pilot'
import { executeCommand, registerCommand } from '@/commands/registry'
import { cancelSessionRecording, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { clearWebMcpContext, setWebMcpContext } from '@/webmcp/contextBridge'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { executeCommandTool } from './executeCommand'

afterEach(() => {
  cancelSessionRecording()
  clearWebMcpContext()
  resetPilot()
})

const LOUD = { commandId: 'flame.setRenderSetting', args: ['exposure', 'loud'] }

describe('execute_command with a value of the wrong type', () => {
  it('answers with the reason and records nothing', async () => {
    const ctx = createMockCommandContext()
    setWebMcpContext(ctx)
    const before = ctx.flameDescriptor().renderSettings.exposure
    expect(startSessionRecording(ctx.flameDescriptor())).toEqual({ ok: true })

    const result = await executeCommandTool.execute(LOUD, {})

    expect(result).toEqual({
      error: 'Set Render Setting refused: exposure takes a number, not "loud"',
    })
    expect(ctx.beforeCommand).not.toHaveBeenCalled()
    expect(ctx.flameDescriptor().renderSettings.exposure).toBe(before)
    expect(stopSessionRecording()?.actions).toEqual([])
  })

  it('spends no step of an Arcade budget', async () => {
    const ctx = createMockCommandContext()
    setWebMcpContext(ctx)
    startPilot({
      mode: 'teach',
      title: 'Driving: teach',
      stepBudget: 3,
      allowed: ['flame.'],
      qualityRankAtStart: 1,
    })

    const result = await executeCommandTool.execute(LOUD, {})

    expect(result).toHaveProperty('error')
    expect(pilotStepsRemaining()).toBe(3)
    const ok = await executeCommandTool.execute(
      { commandId: 'flame.setRenderSetting', args: ['exposure', 0.5] },
      {},
    )
    expect(ok).toMatchObject({ success: true, steps: 1, remaining: 2 })
  })
})

describe('a command refused because of what a stopped replay left', () => {
  it('answers with the reason, about the document as it is now', async () => {
    const ctx = createMockCommandContext()
    setWebMcpContext(ctx)
    // Fine with the flame the replay shows, refused by the one that comes
    // back when the replay hands the workspace over.
    let replayShown = true
    ctx.beforeCommand = () => {
      replayShown = false
    }
    const execute = vi.fn()
    registerCommand({
      id: 'test.needsReplay',
      label: 'Needs Replay',
      description: 'Refuses once the replay is gone',
      validateReplayArgs: () => undefined,
      rejectArgs: () => (replayShown ? undefined : 'the flame has changed'),
      execute,
    })

    const result = await executeCommandTool.execute(
      { commandId: 'test.needsReplay', args: [] },
      {},
    )

    expect(result).toEqual({
      error: 'Needs Replay refused: the flame has changed',
    })
    expect(execute).not.toHaveBeenCalled()
  })
})

describe('a refused command from the editor', () => {
  it('returns false and leaves no step in the take', () => {
    const ctx = createMockCommandContext()
    expect(startSessionRecording(ctx.flameDescriptor())).toEqual({ ok: true })

    expect(
      executeCommand('flame.setRenderSetting', ctx, 'exposure', 'loud'),
    ).toBe(false)
    expect(executeCommand('flame.setRenderSetting', ctx, 'exposure', 2)).toBe(
      true,
    )

    expect(stopSessionRecording()?.actions.map((a) => a.args)).toEqual([
      ['exposure', 2],
    ])
  })
})
