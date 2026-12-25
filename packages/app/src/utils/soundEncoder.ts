// The track of a video export, encoded: as AAC, or as Opus where the browser
// has no AAC encoder (Chrome for Linux), cut to the video's length, or looped
// to fill a video that outlasts it, as the export's audio modulation loops it.

export type SoundCodec = 'aac' | 'opus'

/** AAC-LC: the codec string WebCodecs knows AAC by. */
const AAC_CODEC = 'mp4a.40.2'
/** Opus runs at 48 kHz; a track at any other rate is resampled for it. */
export const OPUS_RATE = 48_000
const SOUND_BITRATE = 128_000

function isAudioEncoderSupported(): boolean {
  return typeof globalThis.AudioEncoder !== 'undefined'
}

export function webCodecsSupported(): boolean {
  return (
    typeof globalThis.VideoEncoder !== 'undefined' &&
    typeof globalThis.VideoFrame !== 'undefined'
  )
}

/**
 * The encoder's configuration for `codec`: the probe asks about exactly the
 * one the export then configures. Chrome's Opus encoder hands its OpusHead
 * over as the description, pre-skip included, and the muxer writes that.
 */
function soundConfig(
  codec: SoundCodec,
  numberOfChannels: number,
  trackRate: number,
): AudioEncoderConfig {
  return {
    codec: codec === 'aac' ? AAC_CODEC : 'opus',
    numberOfChannels,
    sampleRate: codec === 'opus' ? OPUS_RATE : trackRate,
    bitrate: SOUND_BITRATE,
  }
}

async function encoderTakes(config: AudioEncoderConfig): Promise<boolean> {
  try {
    const support = await AudioEncoder.isConfigSupported(config)
    return support.supported ?? false
  } catch {
    return false
  }
}

/**
 * The codec this browser can put `track` into a video with: AAC where it has
 * an AAC encoder, else Opus. Undefined when it has neither, or no WebCodecs
 * for the frames: such an export comes out silent.
 */
export async function chooseSoundCodec(track: {
  numberOfChannels: number
  sampleRate: number
}): Promise<SoundCodec | undefined> {
  if (!webCodecsSupported() || !isAudioEncoderSupported()) return undefined
  for (const codec of ['aac', 'opus'] as const) {
    const config = soundConfig(codec, track.numberOfChannels, track.sampleRate)
    if (await encoderTakes(config)) return codec
  }
  return undefined
}

/** Whether this browser can put `track` into a video at all. */
export async function canEncodeSound(track: {
  numberOfChannels: number
  sampleRate: number
}): Promise<boolean> {
  return (await chooseSoundCodec(track)) !== undefined
}

/**
 * Each channel `frames` samples long: the track cut to that length, or
 * looped to fill it.
 */
export function fitToLength(
  channels: readonly Float32Array[],
  frames: number,
): Float32Array[] {
  return channels.map((data) => {
    const out = new Float32Array(frames)
    if (data.length === 0) return out
    for (let at = 0; at < frames; at += data.length) {
      out.set(data.subarray(0, Math.min(data.length, frames - at)), at)
    }
    return out
  })
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
}

/** The track's samples at `sampleRate`, resampled when it has another. */
async function samplesAt(
  buffer: AudioBuffer,
  sampleRate: number,
): Promise<Float32Array[]> {
  if (buffer.sampleRate === sampleRate) return channelsOf(buffer)
  const context = new OfflineAudioContext(
    buffer.numberOfChannels,
    Math.max(1, Math.round(buffer.duration * sampleRate)),
    sampleRate,
  )
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.start()
  return channelsOf(await context.startRendering())
}

export type SoundChunk = {
  chunk: EncodedAudioChunk
  meta: EncodedAudioChunkMetadata | undefined
}

/**
 * `seconds` of the track encoded as `codec`, once the encoder has handed over
 * its last chunk.
 */
export async function encodeSound(
  buffer: AudioBuffer,
  codec: SoundCodec,
  seconds: number,
  track: (encoder: AudioEncoder) => void,
): Promise<SoundChunk[]> {
  const config = soundConfig(codec, buffer.numberOfChannels, buffer.sampleRate)
  const sampleRate = config.sampleRate
  const frames = Math.round(seconds * sampleRate)
  if (frames <= 0) return []
  const channels = fitToLength(await samplesAt(buffer, sampleRate), frames)
  const chunks: SoundChunk[] = []
  let failure: Error | undefined
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      chunks.push({ chunk, meta })
    },
    error: (e) => {
      failure = e instanceof Error ? e : new Error(String(e))
    },
  })
  track(encoder)
  encoder.configure(config)
  // Planar data is one buffer holding each channel in turn.
  const planar = new Float32Array(frames * channels.length)
  channels.forEach((data, i) => {
    planar.set(data, i * frames)
  })
  const audioData = new AudioData({
    format: 'f32-planar',
    sampleRate,
    numberOfFrames: frames,
    numberOfChannels: channels.length,
    timestamp: 0,
    data: planar,
  })
  encoder.encode(audioData)
  audioData.close()
  await encoder.flush()
  encoder.close()
  if (failure) throw failure
  return chunks
}
