// The sound of a video export: the loaded track encoded as AAC, or as Opus
// where the browser has no AAC encoder (Chrome for Linux), muxed into the MP4
// beside the frames. Encoded when the video is finalized, so it is cut to the
// video's real length, Stop & Save included, and looped to fill a video that
// outlasts it, as the export's audio modulation loops the track.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import { AVC_PROFILE_ORDER, computeReorderDelayUs, createVideoEncoder, frameGridUs, getAvcCodecString, getDefaultBitrate, } from './videoEncoder'
import type { EncodeResult, VideoEncoderConfig } from './videoEncoder'

// --- Audio encoding ---

export type SoundCodec = 'aac' | 'opus'

/** AAC-LC: the codec string WebCodecs knows AAC by. */
const AAC_CODEC = 'mp4a.40.2'
/** Opus runs at 48 kHz; a track at any other rate is resampled for it. */
const OPUS_RATE = 48_000
const SOUND_BITRATE = 128_000

function isAudioEncoderSupported(): boolean {
  return typeof globalThis.AudioEncoder !== 'undefined'
}

function webCodecsSupported(): boolean {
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

/**
 * Encodes `seconds` of the track into `muxer` as `codec`, and resolves once
 * the encoder has handed over its last chunk.
 */
async function encodeSound(
  muxer: Muxer<ArrayBufferTarget>,
  buffer: AudioBuffer,
  codec: SoundCodec,
  seconds: number,
  track: (encoder: AudioEncoder) => void,
): Promise<void> {
  const config = soundConfig(codec, buffer.numberOfChannels, buffer.sampleRate)
  const sampleRate = config.sampleRate
  const frames = Math.round(seconds * sampleRate)
  if (frames <= 0) return
  const channels = fitToLength(await samplesAt(buffer, sampleRate), frames)
  let failure: Error | undefined
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      muxer.addAudioChunk(chunk, meta)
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
}

// --- Combined A/V pipeline ---

function createAudioVideoPipeline(
  videoConfig: VideoEncoderConfig,
  audioBuffer: AudioBuffer,
  soundCodec: SoundCodec,
  fps: number,
  videoCodecString: string,
): {
  encode: (frame: VideoFrame, frameIndex: number) => Promise<void>
  finalize: () => Promise<EncodeResult>
  cancel: () => void
} {
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: {
      codec: videoConfig.codec,
      width: videoConfig.width,
      height: videoConfig.height,
    },
    audio: {
      codec: soundCodec,
      numberOfChannels: audioBuffer.numberOfChannels,
      sampleRate: soundCodec === 'opus' ? OPUS_RATE : audioBuffer.sampleRate,
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  })

  let videoEncoder: VideoEncoder | undefined
  let audioEncoder: AudioEncoder | undefined
  let cancelled = false
  let asyncError: Error | undefined
  let videoConfigured = false
  let framesEncoded = 0

  type PendingVideoChunk = {
    data: Uint8Array
    type: EncodedVideoChunkType
    ptsUs: number
    meta: EncodedVideoChunkMetadata | undefined
  }
  const pendingVideoChunks: PendingVideoChunk[] = []

  const bitrate =
    videoConfig.bitrate ??
    getDefaultBitrate(videoConfig.width, videoConfig.height, fps)
  const keyFrameInterval = Math.max(1, Math.round(fps * 2))

  // --- Video encoder ---
  const initVideoEncoder = () => {
    if (videoConfigured) return
    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (cancelled) return
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        pendingVideoChunks.push({
          data,
          type: chunk.type,
          ptsUs: chunk.timestamp,
          meta,
        })
      },
      error: (e) => {
        console.error('VideoEncoder error:', e)
        cancelled = true
        asyncError = e instanceof Error ? e : new Error(String(e))
        try {
          videoEncoder?.close()
        } catch {
          /* already closed */
        }
      },
    })
    videoEncoder.configure({
      codec: videoCodecString,
      width: videoConfig.width,
      height: videoConfig.height,
      bitrate,
      framerate: fps,
      ...(videoCodecString.startsWith('avc1')
        ? { avc: { format: 'avc' as const } }
        : {}),
    })
    videoConfigured = true
  }

  // Bound encoder queue like videoEncoder.ts
  const MAX_ENCODE_QUEUE = 4

  const waitForQueueDrain = async () => {
    while (
      !cancelled &&
      videoEncoder !== undefined &&
      videoEncoder.encodeQueueSize > MAX_ENCODE_QUEUE
    ) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          resolve()
        }, 50)
        videoEncoder?.addEventListener(
          'dequeue',
          () => {
            clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
      })
    }
  }

  const encode = async (frame: VideoFrame, frameIndex: number) => {
    if (cancelled) {
      if (asyncError) throw asyncError
      return
    }
    initVideoEncoder()
    await waitForQueueDrain()
    if (cancelled) {
      if (asyncError) throw asyncError
      return
    }
    const keyFrame = frameIndex === 0 || frameIndex % keyFrameInterval === 0
    try {
      videoEncoder!.encode(frame, { keyFrame })
      framesEncoded++
    } catch (e) {
      console.error('VideoEncoder encode error:', e)
      cancelled = true
      try {
        videoEncoder?.close()
      } catch {
        /* already closed */
      }
    }
  }

  const finalize = async (): Promise<EncodeResult> => {
    if (asyncError) throw asyncError
    if (cancelled && framesEncoded === 0) {
      throw new Error('VideoEncoder failed before encoding any frames')
    }
    try {
      // Flush video encoder to get any remaining chunks
      if (!cancelled && videoEncoder) {
        await videoEncoder.flush()
      }

      // Add video chunks with PTS/DTS reorder delay (same logic as videoEncoder.ts)
      const frameDurationUs = Math.round(1e6 / fps)
      const reorderDelayUs = computeReorderDelayUs(
        pendingVideoChunks.map((c) => c.ptsUs),
        fps,
      )
      for (let d = 0; d < pendingVideoChunks.length; d++) {
        const chunk = pendingVideoChunks[d]!
        const dtsUs = frameGridUs(d, fps)
        const ptsUs = chunk.ptsUs + reorderDelayUs
        muxer.addVideoChunkRaw(
          chunk.data,
          chunk.type,
          ptsUs,
          frameDurationUs,
          chunk.meta,
          ptsUs - dtsUs,
        )
      }
      pendingVideoChunks.length = 0

      // The sound, as long as the frames that were encoded.
      await encodeSound(
        muxer,
        audioBuffer,
        soundCodec,
        framesEncoded / fps,
        (encoder) => {
          audioEncoder = encoder
        },
      )
      muxer.finalize()
      return {
        blob: new Blob([target.buffer], { type: 'video/mp4' }),
        mimeType: 'video/mp4',
        usedFallback: false,
      }
    } finally {
      if (!cancelled && videoEncoder) {
        videoEncoder.close()
      }
      if (audioEncoder && audioEncoder.state !== 'closed') {
        audioEncoder.close()
      }
    }
  }

  const cancel = () => {
    cancelled = true
    pendingVideoChunks.length = 0
    try {
      videoEncoder?.close()
    } catch {
      /* already closed */
    }
    try {
      audioEncoder?.close()
    } catch {
      /* already closed */
    }
  }

  return { encode, finalize, cancel }
}

// --- Public API ---

export async function createAudioVideoEncoder(
  videoConfig: VideoEncoderConfig,
  audioBuffer: AudioBuffer,
  fps: number,
): Promise<{
  encodeFrame: (bitmap: ImageBitmap, frameIndex: number) => Promise<void>
  finalize: () => Promise<EncodeResult>
  cancel: () => void
  usedFallback: boolean
  codec: VideoEncoderConfig['codec']
  /** The codec the sound goes in as, undefined when the video is silent. */
  sound: SoundCodec | undefined
}> {
  const sound = await chooseSoundCodec(audioBuffer)
  if (!sound) {
    console.warn(
      `[audioExport] ${!webCodecsSupported() ? 'WebCodecs' : 'no AAC or Opus encoder'}: the video has no sound`,
    )
    return { ...(await createVideoEncoder(videoConfig)), sound: undefined }
  }

  // Probe video codec (same strategy as videoEncoder.ts)
  const codecOrder: VideoEncoderConfig['codec'][] = [
    videoConfig.codec,
    ...(['avc', 'vp9', 'hevc'] as const).filter((c) => c !== videoConfig.codec),
  ]
  const candidates: {
    codec: VideoEncoderConfig['codec']
    codecString: string
  }[] = []
  for (const codec of codecOrder) {
    if (codec === 'avc') {
      for (const profile of AVC_PROFILE_ORDER) {
        candidates.push({
          codec,
          codecString: getAvcCodecString(
            videoConfig.width,
            videoConfig.height,
            profile,
          ),
        })
      }
    } else if (codec === 'hevc') {
      candidates.push({ codec, codecString: 'hvc1.1.6.L93.B0' })
    } else {
      candidates.push({ codec, codecString: 'vp09.00.10.08' })
    }
  }

  let selected = candidates[0]!
  let probeSucceeded = false
  for (const candidate of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: candidate.codecString,
        width: videoConfig.width,
        height: videoConfig.height,
        bitrate:
          videoConfig.bitrate ??
          getDefaultBitrate(videoConfig.width, videoConfig.height, fps),
        framerate: fps,
        ...(candidate.codecString.startsWith('avc1')
          ? { avc: { format: 'avc' as const } }
          : {}),
      })
      if (support.supported ?? false) {
        selected = candidate
        probeSucceeded = true
        break
      }
    } catch {
      // try next
    }
  }

  if (!probeSucceeded) {
    console.warn(
      `[audioExport] no video codec config reported support, trying ${selected.codecString} anyway`,
    )
  }

  const pipeline = createAudioVideoPipeline(
    { ...videoConfig, codec: selected.codec, bitrate: videoConfig.bitrate },
    audioBuffer,
    sound,
    fps,
    selected.codecString,
  )

  return {
    usedFallback: false,
    codec: selected.codec,
    sound,
    encodeFrame: async (bitmap, frameIndex) => {
      const duration = Math.round(1e6 / fps)
      const timestamp = Math.round((frameIndex * 1e6) / fps)
      const frame = new VideoFrame(bitmap, { timestamp, duration })
      try {
        await pipeline.encode(frame, frameIndex)
      } finally {
        frame.close()
        bitmap.close()
      }
    },
    finalize: pipeline.finalize,
    cancel: pipeline.cancel,
  }
}
