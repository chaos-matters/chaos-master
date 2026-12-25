// Pins how a video export picks its sound codec (AAC, else Opus at 48 kHz,
// else none) and how the track is fitted to the video: cut to its length, or
// looped to fill it as the export's audio modulation loops the track.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canEncodeSound, chooseSoundCodec, fitToLength } from './soundEncoder'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** A browser with WebCodecs whose audio encoder takes `codecs`. */
function stubEncoders(codecs: string[]) {
  const asked: AudioEncoderConfig[] = []
  vi.stubGlobal('VideoEncoder', vi.fn())
  vi.stubGlobal('VideoFrame', vi.fn())
  vi.stubGlobal('AudioEncoder', {
    isConfigSupported: (config: AudioEncoderConfig) => {
      asked.push(config)
      return Promise.resolve({ supported: codecs.includes(config.codec) })
    },
  })
  return asked
}

const mono44 = { numberOfChannels: 1, sampleRate: 44100 }

describe('chooseSoundCodec', () => {
  it('takes AAC where the browser encodes it', async () => {
    stubEncoders(['mp4a.40.2', 'opus'])
    expect(await chooseSoundCodec(mono44)).toBe('aac')
  })

  it('takes Opus at 48 kHz where AAC is missing, as in Chrome for Linux', async () => {
    const asked = stubEncoders(['opus'])
    expect(await chooseSoundCodec(mono44)).toBe('opus')
    expect(
      asked.map((c) => [c.codec, c.sampleRate, c.numberOfChannels]),
    ).toEqual([
      ['mp4a.40.2', 44100, 1],
      ['opus', 48000, 1],
    ])
  })

  it('has none when the encoder takes neither', async () => {
    stubEncoders([])
    expect(await chooseSoundCodec(mono44)).toBeUndefined()
    expect(await canEncodeSound(mono44)).toBe(false)
  })

  it('has none without WebCodecs video, which the sound rides in', async () => {
    stubEncoders(['mp4a.40.2'])
    vi.stubGlobal('VideoEncoder', undefined)
    expect(await chooseSoundCodec(mono44)).toBeUndefined()
  })

  it('has none without an audio encoder', async () => {
    vi.stubGlobal('VideoEncoder', vi.fn())
    vi.stubGlobal('VideoFrame', vi.fn())
    expect(await chooseSoundCodec(mono44)).toBeUndefined()
  })
})

describe('fitToLength', () => {
  const track = [Float32Array.of(1, 2, 3, 4), Float32Array.of(5, 6, 7, 8)]

  it('cuts a longer track to the video', () => {
    expect(fitToLength(track, 3).map((c) => [...c])).toEqual([
      [1, 2, 3],
      [5, 6, 7],
    ])
  })

  it('loops a shorter track to fill the video', () => {
    expect(fitToLength(track, 10).map((c) => [...c])).toEqual([
      [1, 2, 3, 4, 1, 2, 3, 4, 1, 2],
      [5, 6, 7, 8, 5, 6, 7, 8, 5, 6],
    ])
  })

  it('keeps a track as long as the video whole', () => {
    expect(fitToLength(track, 4).map((c) => [...c])).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ])
  })

  it('fills with silence when the track is empty', () => {
    expect([...fitToLength([new Float32Array(0)], 3)[0]!]).toEqual([0, 0, 0])
  })
})
