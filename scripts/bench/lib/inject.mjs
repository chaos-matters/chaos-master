// The probe the benchmark installs in every page before the app's own code
// runs (Playwright addInitScript). It changes nothing the app does: it wraps
// the WebGPU entry points to record what they were given and how long the
// JavaScript call took, and it listens to the browser's performance entries.
//
// Everything lands in `window.__bench`, which the runner reads at the end.
// This function is serialised into the page, so it must not close over
// anything from this module.
/* global performance, requestAnimationFrame, PerformanceObserver, GPU, GPUAdapter, GPUDevice, GPUQueue, GPUCanvasContext -- used only inside functions that run in the page */
export function installProbes(config) {
  const settings = { welcomeKey: 'chaos-master-welcome-dismissed', ...config }
  try {
    localStorage.setItem(settings.welcomeKey, 'true')
  } catch {
    // Storage can be unavailable; the welcome overlay only costs the editor
    // scenario its first frame, which the runner then reports as missing.
  }
  if (globalThis.top !== globalThis.self || globalThis.__bench) return

  const now = () => performance.now()
  const bench = {
    installedAt: now(),
    adapters: [],
    devices: 0,
    modules: [],
    codes: {},
    pipelines: [],
    submits: 0,
    firstSubmitMs: undefined,
    canvases: [],
    longTasks: [],
    paints: {},
    lcpMs: undefined,
    events: [],
    errors: [],
  }
  globalThis.__bench = bench

  const fnv1a = (text) => {
    let hash = 0x811c9dc5
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index)
      hash = Math.imul(hash, 0x01000193)
    }
    return (hash >>> 0).toString(16).padStart(8, '0')
  }

  const observe = (type, onEntry, extra = {}) => {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) onEntry(entry)
      }).observe({ type, buffered: true, ...extra })
    } catch {
      // An entry type this browser does not support is simply not recorded.
    }
  }
  observe('longtask', (entry) => {
    bench.longTasks.push({ startMs: entry.startTime, ms: entry.duration })
  })
  observe('paint', (entry) => {
    bench.paints[entry.name] = entry.startTime
  })
  observe('largest-contentful-paint', (entry) => {
    bench.lcpMs = entry.startTime
  })
  observe(
    'event',
    (entry) => {
      bench.events.push({
        name: entry.name,
        startMs: entry.startTime,
        ms: entry.duration,
        processingMs: entry.processingEnd - entry.processingStart,
        delayMs: entry.processingStart - entry.startTime,
      })
    },
    { durationThreshold: 16 },
  )

  if (typeof GPUDevice === 'undefined' || typeof GPUQueue === 'undefined') {
    bench.webgpu = false
    return
  }
  bench.webgpu = true

  const moduleHash = new WeakMap()
  const shaderModules = []
  // The original method, read off the prototype; each wrapper calls it with
  // its own `this`.
  const original = (proto, name) =>
    Object.getOwnPropertyDescriptor(proto, name)?.value

  const gpuProto = GPU.prototype
  const requestAdapter = original(gpuProto, 'requestAdapter')
  gpuProto.requestAdapter = function (options) {
    const startedMs = now()
    return requestAdapter.call(this, options).then((adapter) => {
      if (adapter) {
        const info = adapter.info ?? {}
        bench.adapters.push({
          atMs: now(),
          requestMs: now() - startedMs,
          vendor: info.vendor ?? '',
          architecture: info.architecture ?? '',
          device: info.device ?? '',
          description: info.description ?? '',
          isFallbackAdapter:
            info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false,
          features: [...adapter.features].sort(),
        })
      } else {
        bench.adapters.push({ atMs: now(), none: true })
      }
      return adapter
    })
  }

  const adapterProto = GPUAdapter.prototype
  const requestDevice = original(adapterProto, 'requestDevice')
  adapterProto.requestDevice = function (descriptor) {
    return requestDevice.call(this, descriptor).then((device) => {
      bench.devices += 1
      void device.lost.then((info) => {
        bench.errors.push(`device lost (${info.reason}): ${info.message}`)
      })
      device.addEventListener('uncapturederror', (event) => {
        if (bench.errors.length < 50) {
          bench.errors.push(`uncaptured: ${event.error.message.slice(0, 400)}`)
        }
      })
      return device
    })
  }

  const deviceProto = GPUDevice.prototype
  const createShaderModule = original(deviceProto, 'createShaderModule')
  deviceProto.createShaderModule = function (descriptor) {
    const startedMs = now()
    const module = createShaderModule.call(this, descriptor)
    const ms = now() - startedMs
    const code = descriptor.code
    const hash = `${code.length.toString(16)}-${fnv1a(code)}`
    if (!(hash in bench.codes)) bench.codes[hash] = code
    moduleHash.set(module, hash)
    shaderModules.push(module)
    bench.modules.push({
      atMs: startedMs,
      ms,
      hash,
      label: descriptor?.label ?? '',
    })
    return module
  }

  const stageModules = (descriptor) =>
    [
      descriptor?.compute?.module,
      descriptor?.vertex?.module,
      descriptor?.fragment?.module,
    ]
      .filter(Boolean)
      .map((module) => moduleHash.get(module) ?? '?')

  for (const kind of ['createComputePipeline', 'createRenderPipeline']) {
    const sync = original(deviceProto, kind)
    deviceProto[kind] = function (descriptor) {
      const startedMs = now()
      const pipeline = sync.call(this, descriptor)
      bench.pipelines.push({
        atMs: startedMs,
        ms: now() - startedMs,
        kind,
        async: false,
        label: descriptor?.label ?? '',
        modules: stageModules(descriptor),
      })
      return pipeline
    }
    const asyncName = `${kind}Async`
    const asynchronous = original(deviceProto, asyncName)
    deviceProto[asyncName] = function (descriptor) {
      const startedMs = now()
      const record = {
        atMs: startedMs,
        ms: undefined,
        kind: asyncName,
        async: true,
        label: descriptor?.label ?? '',
        modules: stageModules(descriptor),
      }
      bench.pipelines.push(record)
      const promise = asynchronous.call(this, descriptor)
      promise.then(
        () => {
          record.ms = now() - startedMs
        },
        (error) => {
          record.ms = now() - startedMs
          record.error = String(error?.message ?? error).slice(0, 400)
        },
      )
      return promise
    }
  }

  const canvasRecords = new WeakMap()
  const contextProto = GPUCanvasContext.prototype
  const getCurrentTexture = original(contextProto, 'getCurrentTexture')
  contextProto.getCurrentTexture = function () {
    const texture = getCurrentTexture.call(this)
    let record = canvasRecords.get(this)
    if (!record) {
      record = {
        id: bench.canvases.length,
        firstTextureMs: now(),
        firstSubmitMs: undefined,
        firstDoneMs: undefined,
        firstFrameRafMs: undefined,
        frames: 0,
        width: 0,
        height: 0,
        pending: false,
      }
      canvasRecords.set(this, record)
      bench.canvases.push(record)
    }
    record.width = this.canvas.width
    record.height = this.canvas.height
    record.pending = true
    return texture
  }

  const queueProto = GPUQueue.prototype
  const submit = original(queueProto, 'submit')
  queueProto.submit = function (commandBuffers) {
    const submittedMs = now()
    submit.call(this, commandBuffers)
    bench.submits += 1
    bench.firstSubmitMs ??= submittedMs
    for (const record of bench.canvases) {
      if (!record.pending) continue
      record.pending = false
      record.frames += 1
      if (record.firstSubmitMs === undefined) {
        record.firstSubmitMs = submittedMs
        // The GPU finishing that frame includes any pipeline compilation it
        // waited for in the GPU process, which the JS calls do not show.
        this.onSubmittedWorkDone().then(
          () => {
            record.firstDoneMs = now()
          },
          () => {},
        )
        requestAnimationFrame((timestamp) => {
          record.firstFrameRafMs = timestamp
        })
      }
    }
  }

  // Read at the end: compilation messages for every module, so a shader
  // that only warns (or fails) on one side shows up in the comparison.
  bench.collectCompilationInfo = async () => {
    const out = {}
    await Promise.all(
      shaderModules.map(async (module) => {
        try {
          const info = await module.getCompilationInfo()
          const messages = info.messages
            .filter((message) => message.type !== 'info')
            .map(
              (message) =>
                `${message.type} ${message.lineNum}:${message.linePos} ${message.message}`,
            )
          if (messages.length > 0) out[moduleHash.get(module)] = messages
        } catch {
          // getCompilationInfo is best effort.
        }
      }),
    )
    return out
  }
}
