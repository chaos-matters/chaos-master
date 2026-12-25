import '@/commands/builtins'
import { afterEach, describe, expect, it } from 'vitest'
import { clearNarration, narration, narrationLog } from '@/arcade/narration'
import { executeCommand, preflightReplayCommand } from '@/commands/registry'
import { examples } from '@/flame/examples'
import { cancelSessionRecording, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { createReplayVideoDriver } from '@/recorder/replayVideo'
import { SESSION_FORMAT_VERSION } from '@/recorder/schema'
import { createFlameSandbox } from '@/recorder/synthesize/sandbox'
import { createMockCommandContext } from '@/webmcp/testUtils'

describe('lesson.note', () => {
  afterEach(() => {
    clearNarration()
    cancelSessionRecording()
  })

  it.each([
    [
      'exported',
      () =>
        createReplayVideoDriver({
          version: SESSION_FORMAT_VERSION,
          app: { version: 'test', flameSchemaVersion: '1.0' },
          createdAt: new Date(0).toISOString(),
          initial: examples.example1,
          actions: [{ t: 0, id: 'lesson.note', args: ['From the take.'] }],
          unnamedWriteCount: 0,
        }).advanceTo(0),
    ],
    [
      'checked',
      () =>
        createFlameSandbox(examples.example1).execute('lesson.note', [
          'From the take.',
        ]),
    ],
  ])(
    "leaves the agent's last sentence alone in a take that is %s",
    (_, run) => {
      executeCommand('lesson.note', createMockCommandContext(), 'Live.')
      run()
      expect(narration()).toBe('Live.')
      expect(narrationLog()).toHaveLength(1)
    },
  )

  it('sets the narration and is recorded like any command', () => {
    const ctx = createMockCommandContext()
    startSessionRecording(ctx.flameDescriptor())
    executeCommand('lesson.note', ctx, 'Adding a spherical variation next.')
    expect(narration()).toBe('Adding a spherical variation next.')
    expect(narrationLog()).toHaveLength(1)
    const session = stopSessionRecording()
    // The label IS the sentence: a replay step list reading "Narration" for
    // every line tells the viewer nothing.
    expect(session?.actions[0]).toMatchObject({
      id: 'lesson.note',
      args: ['Adding a spherical variation next.'],
      label: 'Adding a spherical variation next.',
    })
  })

  it('rejects empty, non-string and oversized text at preflight', () => {
    expect(preflightReplayCommand('lesson.note', [''])).toBeTypeOf('string')
    expect(preflightReplayCommand('lesson.note', [42])).toBeTypeOf('string')
    expect(preflightReplayCommand('lesson.note', ['x'.repeat(401)])).toBeTypeOf(
      'string',
    )
    expect(preflightReplayCommand('lesson.note', ['fine'])).toBeUndefined()
  })
})
