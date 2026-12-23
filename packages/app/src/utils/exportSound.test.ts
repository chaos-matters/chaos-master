// Pins what the Render Flame dialog's Sound row says for each case the video
// export really meets: no track, a browser that cannot encode the sound, and
// a track as long as the video, longer (cut) or shorter (looped).
import { describe, expect, it } from 'vitest'
import { exportSoundLabel, exportVideoSeconds } from './exportSound'

describe('exportVideoSeconds', () => {
  it('counts both end frames and every play', () => {
    expect(exportVideoSeconds(0, 149, 30, 1)).toBe(5)
    expect(exportVideoSeconds(0, 149, 30, 2)).toBe(10)
    expect(exportVideoSeconds(30, 59, 30, 1)).toBe(1)
  })

  it('plays at least once', () => {
    expect(exportVideoSeconds(0, 59, 30, 0)).toBe(2)
  })
})

describe('exportSoundLabel', () => {
  it('says None without a track', () => {
    expect(
      exportSoundLabel({
        trackName: undefined,
        trackSeconds: undefined,
        videoSeconds: 5,
        encodable: true,
      }),
    ).toBe('None')
  })

  it('says None when this browser cannot encode the track', () => {
    expect(
      exportSoundLabel({
        trackName: 'Ember Drift',
        trackSeconds: 12,
        videoSeconds: 12,
        encodable: false,
      }),
    ).toBe("None, this browser can't encode audio")
  })

  it('names a track as long as the video', () => {
    expect(
      exportSoundLabel({
        trackName: 'Ember Drift',
        trackSeconds: 12.02,
        videoSeconds: 12,
        encodable: true,
      }),
    ).toBe('Ember Drift')
  })

  it('says a longer track is cut and a shorter one looped to the video', () => {
    expect(
      exportSoundLabel({
        trackName: 'Ember Drift',
        trackSeconds: 12,
        videoSeconds: 5,
        encodable: true,
      }),
    ).toBe('Ember Drift, cut to 5.0 s')
    expect(
      exportSoundLabel({
        trackName: 'Cyber Pulse',
        trackSeconds: 10,
        videoSeconds: 20,
        encodable: true,
      }),
    ).toBe('Cyber Pulse, looped to 20.0 s')
  })

  it('falls back to a generic name for a track without one', () => {
    expect(
      exportSoundLabel({
        trackName: undefined,
        trackSeconds: 5,
        videoSeconds: 5,
        encodable: true,
      }),
    ).toBe('Audio track')
  })
})
