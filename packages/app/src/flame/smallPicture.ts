// The small picture of a canvas that keeps up with the music
// (flame/musicPicture.ts): the colour pass draws it here, and `show` stretches
// it over the canvas, in full or as the cover that fades off the full one.

const SHOW = /* wgsl */ `
struct Cover { texel: vec2f, alpha: f32, unused: f32 }
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var between: sampler;
@group(0) @binding(2) var<uniform> cover: Cover;

@vertex fn whole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0, 1);
}

@fragment fn show(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let colour = textureSampleLevel(picture, between, at.xy * cover.texel, 0);
  return vec4f(colour.rgb, cover.alpha);
}`

export function createSmallPicture(
  device: GPUDevice,
  format: GPUTextureFormat,
  size: readonly [number, number],
  canvasSize: readonly [number, number],
) {
  const texture = device.createTexture({
    label: 'small picture',
    format,
    size: [...size],
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  })
  const view = texture.createView()
  const cover = device.createBuffer({
    label: 'small picture cover',
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const module = device.createShaderModule({
    label: 'small picture',
    code: SHOW,
  })
  const pipeline = device.createRenderPipeline({
    label: 'small picture',
    layout: 'auto',
    vertex: { module },
    fragment: {
      module,
      targets: [
        {
          format,
          blend: {
            color: {
              srcFactor: 'src-alpha',
              dstFactor: 'one-minus-src-alpha',
            },
            alpha: { srcFactor: 'zero', dstFactor: 'one' },
          },
        },
      ],
    },
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: view },
      {
        binding: 1,
        resource: device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
        }),
      },
      { binding: 2, resource: { buffer: cover } },
    ],
  })
  return {
    /** What the colour pass draws the small picture into. */
    view,
    /** Lays the picture over `canvas`: all of it at `alpha` 1, which leaves nothing of what was there. */
    show(encoder: GPUCommandEncoder, canvas: GPUTextureView, alpha: number) {
      const [width, height] = canvasSize
      device.queue.writeBuffer(
        cover,
        0,
        new Float32Array([1 / width, 1 / height, alpha, 0]),
      )
      const pass = encoder.beginRenderPass({
        label: 'small picture',
        colorAttachments: [
          {
            view: canvas,
            loadOp: alpha < 1 ? 'load' : 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 1],
          },
        ],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindGroup)
      pass.draw(3)
      pass.end()
    },
    destroy() {
      texture.destroy()
      cover.destroy()
    },
  }
}
