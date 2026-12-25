// The end of a video with sound, through the real MP4 muxer: the sound is as
// long as the frames that were encoded, and a track that fails to encode
// leaves the video, silent and marked so, rather than no video at all.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioVideoEncoder } from './audioExport'

const FPS = 30
const RATE = 48_000

/** What the sound encoder was given, and how it ends. */
let soundFrames: number[]
let soundEnds: 'well' | 'in an error' | 'never'
/** The OpusHead the encoder describes its sound with. */
let opusHead: Uint8Array

class Chunk {
  readonly byteLength = 4
  constructor(
    readonly type: 'key' | 'delta',
    readonly timestamp: number,
    readonly duration: number,
  ) {}
  copyTo(to: Uint8Array) {
    to.fill(7)
  }
}

type Init = { output: (chunk: Chunk, meta: object) => void }

class FakeVideoEncoder {
  static isConfigSupported = () => Promise.resolve({ supported: true })
  encodeQueueSize = 0
  state = 'configured'
  constructor(readonly init: Init) {}
  configure() {}
  addEventListener() {}
  encode(frame: { timestamp: number }, options: { keyFrame: boolean }) {
    this.init.output(
      new Chunk(options.keyFrame ? 'key' : 'delta', frame.timestamp, 1),
      {
        decoderConfig: {
          codec: 'avc1.640028',
          codedWidth: 64,
          codedHeight: 64,
          description: new Uint8Array(8),
        },
      },
    )
  }
  flush = () => Promise.resolve()
  close() {}
}

class FakeAudioEncoder {
  static isConfigSupported = (config: AudioEncoderConfig) =>
    Promise.resolve({ supported: config.codec === 'opus' })
  state = 'configured'
  private stop: ((e: Error) => void) | undefined
  constructor(readonly init: Init) {}
  configure() {}
  encode(data: { numberOfFrames: number }) {
    soundFrames.push(data.numberOfFrames)
    this.init.output(new Chunk('key', 0, 20_000), {
      decoderConfig: {
        codec: 'opus',
        numberOfChannels: 1,
        sampleRate: RATE,
        description: opusHead,
      },
    })
  }
  flush = () =>
    soundEnds === 'well'
      ? Promise.resolve()
      : new Promise<void>((_, reject) => {
          this.stop = reject
          if (soundEnds === 'in an error') reject(new Error('encoder died'))
        })
  close() {
    this.state = 'closed'
    this.stop?.(new Error('closed'))
  }
}

const track = {
  numberOfChannels: 1,
  sampleRate: RATE,
  duration: 10,
  getChannelData: () => new Float32Array(RATE * 10),
} as unknown as AudioBuffer

/** An export of `frames` frames, stopped there. */
async function exported(frames: number) {
  const encoder = await createAudioVideoEncoder(
    { codec: 'avc', width: 64, height: 64, fps: FPS },
    track,
    FPS,
  )
  for (let i = 0; i < frames; i++) {
    await encoder.encodeFrame({ close: () => {} } as ImageBitmap, i)
  }
  return encoder
}

const bytesOf = async (blob: Blob) =>
  new TextDecoder('latin1').decode(await blob.arrayBuffer())

beforeEach(() => {
  soundFrames = []
  soundEnds = 'well'
  opusHead = new Uint8Array(19)
  vi.stubGlobal('VideoEncoder', FakeVideoEncoder)
  vi.stubGlobal('AudioEncoder', FakeAudioEncoder)
  vi.stubGlobal('EncodedAudioChunk', Chunk)
  vi.stubGlobal(
    'VideoFrame',
    class {
      timestamp: number
      constructor(_: unknown, init: { timestamp: number }) {
        this.timestamp = init.timestamp
      }
      close() {}
    },
  )
  vi.stubGlobal(
    'AudioData',
    class {
      numberOfFrames: number
      constructor(init: { numberOfFrames: number }) {
        this.numberOfFrames = init.numberOfFrames
      }
      close() {}
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('finalizing a video with sound', () => {
  it('writes a sound track as long as the frames, not the track', async () => {
    const result = await (await exported(15)).finalize()

    expect(soundFrames).toEqual([RATE / 2])
    expect(result.soundLost).toBe(false)
    const mp4 = await bytesOf(result.blob)
    expect(mp4).toContain('vide')
    expect(mp4).toContain('soun')
  })

  it('keeps the video when the sound cannot be encoded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    soundEnds = 'in an error'
    const result = await (await exported(15)).finalize()

    expect(result.soundLost).toBe(true)
    const mp4 = await bytesOf(result.blob)
    expect(mp4).toContain('avc1')
    expect(mp4).not.toContain('soun')
  })

  it('keeps the video when the file does not take the sound', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    opusHead = new Uint8Array(3)
    const result = await (await exported(15)).finalize()

    expect(result.soundLost).toBe(true)
    const mp4 = await bytesOf(result.blob)
    expect(mp4).toContain('avc1')
    expect(mp4).not.toContain('soun')
  })

  it('gives nothing back when it is cancelled during the sound', async () => {
    soundEnds = 'never'
    const encoder = await exported(15)
    const result = encoder.finalize()
    await vi.waitFor(() => {
      expect(soundFrames).toHaveLength(1)
    })
    encoder.cancel()
    await expect(result).rejects.toThrow('closed')
  })
})
