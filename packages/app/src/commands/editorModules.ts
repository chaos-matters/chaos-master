/**
 * The parts of the editor's context that live in modules of the app and not in
 * the workspace: the agent's voice, the viewer's recording, their Glide.
 *
 * A command never imports these (eslint.config.js refuses it): it uses what
 * its world gives it, so a take that is exported or checked can't reach them.
 */
import { pushNarration } from '@/arcade/narration'
import { getGlideRuntime, setGlideEnabled, setGlideQualityPreference, } from '@/flame/glide/runtime'
import { recorderStream } from '@/recorder/recorder'
import { DEFAULT_SEAT } from '@/seats/seatId'
import type { CommandContext } from './types'

export function editorModules() {
  return {
    narrate: pushNarration,
    log: recorderStream(DEFAULT_SEAT),
    glideSwitches: {
      setEnabled: setGlideEnabled,
      setQuality: setGlideQualityPreference,
    },
    glideRuntime: getGlideRuntime,
  } satisfies Partial<CommandContext>
}
