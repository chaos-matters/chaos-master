// A video with sound: the frames and the loaded track (soundEncoder.ts) muxed
// into one MP4. The track is encoded when the video is finalized, so it is as
// long as the video really is, Stop & Save included, and a track that fails
// leaves the video silent.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import { chooseSoundCodec, encodeSound, OPUS_RATE, webCodecsSupported, } from './soundEncoder'
import { AVC_PROFILE_ORDER, computeReorderDelayUs, createVideoEncoder, frameGridUs, getAvcCodecString, getDefaultBitrate, } from './videoEncoder'
import type { SoundChunk, SoundCodec } from './soundEncoder'
import type { EncodeResult, VideoEncoderConfig } from './videoEncoder'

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

  /**
   * The sound for the frames that were encoded, or nothing when it cannot be
   * made. The frames are the long part of an export and are done by now, so a
   * sound that fails leaves a silent video rather than none.
   */
  const soundForFrames = async (): Promise<SoundChunk[]> => {
    try {
      return await encodeSound(
        audioBuffer,
        soundCodec,
        framesEncoded / fps,
        (encoder) => {
          audioEncoder = encoder
        },
      )
    } catch (e) {
      if (cancelled) throw e
      console.error('[audioExport] the sound could not be encoded:', e)
      return []
    }
  }

  /** The MP4. One that names a sound track has to have one, so without sound
   *  it names none. */
  const layOut = (sound: readonly SoundChunk[]): ArrayBuffer => {
    const target = new ArrayBufferTarget()
    const muxer = new Muxer({
      target,
      video: {
        codec: videoConfig.codec,
        width: videoConfig.width,
        height: videoConfig.height,
      },
      ...(sound.length > 0
        ? {
            audio: {
              codec: soundCodec,
              numberOfChannels: audioBuffer.numberOfChannels,
              sampleRate:
                soundCodec === 'opus' ? OPUS_RATE : audioBuffer.sampleRate,
            },
          }
        : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    })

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
    for (const { chunk, meta } of sound) muxer.addAudioChunk(chunk, meta)
    muxer.finalize()
    return target.buffer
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
      const sound = await soundForFrames()

      let file: ArrayBuffer | undefined
      if (sound.length > 0) {
        try {
          file = layOut(sound)
        } catch (e) {
          console.error('[audioExport] the file did not take the sound:', e)
        }
      }
      const soundLost = file === undefined
      file ??= layOut([])
      pendingVideoChunks.length = 0
      return {
        blob: new Blob([file], { type: 'video/mp4' }),
        mimeType: 'video/mp4',
        usedFallback: false,
        soundLost,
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
