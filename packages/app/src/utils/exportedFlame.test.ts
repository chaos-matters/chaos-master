/**
 * The flame a main-canvas video shows while its camera is steered. What follows
 * the camera in the editor has to follow it in the video.
 */
import { createStore, produce } from 'solid-js/store'
import { afterEach, describe, expect, it } from 'vitest'
import { parseFlameXml } from '@/flame/flameXml'
import { setCameraDuringExportEnabled } from '@/flame/renderStats'
import { createExportedFlame } from './exportedFlame'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

const parsed = parseFlameXml(`<?xml version="1.0" encoding="UTF-8"?>
<flame name="Open" version="Apophysis 7X" size="800 600"
       center="0 0" scale="200" oversample="1" filter="0.5"
       quality="100" background="0 0 0" brightness="4" gamma="2.2">
  <xform weight="1" color="0" linear="1" coefs="1 0 0 1 0 0"/>
</flame>`)

/** An open 3D flame at exposure 0.2, its camera 2 away. */
function open3D(autoExposure3D: boolean) {
  const [flame, setFlame] = createStore<FlameDescriptor>(
    structuredClone(parsed),
  )
  const set = (change: (draft: FlameDescriptor) => void) => {
    setFlame(produce(change))
  }
  set((draft) => {
    Object.assign(draft.renderSettings, {
      dimensions: 3,
      exposure: 0.2,
      autoExposure3D,
      autoExposure3DBase: 0.2,
      autoExposure3DStrength: 1,
      autoExposure3DRefRadius: 2,
    })
    draft.renderSettings.camera3D.radius = 2
  })
  return { flame, set }
}

afterEach(() => {
  setCameraDuringExportEnabled(false)
})

describe('a 3D frame whose camera is steered', () => {
  it.each([
    ['exposes for the distance where Auto exposure is on', true, 0.8931],
    ['keeps its exposure where Auto exposure is off', false, 0.2],
  ])('%s', (_, autoExposure, exposure) => {
    const { flame, set } = open3D(autoExposure)
    setCameraDuringExportEnabled(true)
    const shown = createExportedFlame(flame, set)

    set((draft) => {
      draft.renderSettings.camera3D.radius = 4
    })

    expect(shown.forFrame().renderSettings.camera3D.radius).toBe(4)
    expect(shown.forFrame().renderSettings.exposure).toBeCloseTo(exposure, 4)
  })
})
