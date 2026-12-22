// Starting an export must leave the workspace alone. A job looks up the GPU
// device as a resource, and the workspace sits under one Suspense boundary:
// suspended, that one takes every panel off the page and puts it back.
import { cleanup, render } from '@solidjs/testing-library'
import { Suspense } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { deepClone } from '@/utils/clone'
import { dismissJob, enqueueImageJob } from '@/utils/exportJobs'
import { defaultConfig } from '@/utils/timeline'
import { ExportJobHost } from './ExportJobHost'

const lookup = vi.hoisted(() => vi.fn(() => new Promise(() => {})))
vi.mock('@/lib/WebgpuAdapter', async (original) => ({
  ...(await original<object>()),
  getWebgpuComponents: lookup,
}))

const started: string[] = []

afterEach(() => {
  cleanup()
  started.splice(0).forEach(dismissJob)
})

describe('the export job host', () => {
  it('leaves the workspace on the page while a job looks up its device', () => {
    const view = render(() => (
      <ToastProvider>
        <Suspense fallback={<p>Loading</p>}>
          <p>Workspace</p>
          <ExportJobHost />
        </Suspense>
      </ToastProvider>
    ))
    const flame = deepClone(examples.example1)
    started.push(
      enqueueImageJob({
        name: 'flame',
        flame,
        authoredFlame: flame,
        quality: 0.5,
        dimensions: { width: 64, height: 64 },
        palette: undefined,
        blendFlame: undefined,
        blendWeight: 0,
        embedFlame: false,
        embedAnimation: false,
        condenseHidden: false,
        tracks: [],
        config: defaultConfig(),
        audio: undefined,
        session: undefined,
      }),
    )
    expect(lookup).toHaveBeenCalled()
    expect(view.queryByText('Workspace')).not.toBeNull()
    expect(view.queryByText('Loading')).toBeNull()
  })
})
