// Tests for scripts/bench/lib/browser.mjs: how Chrome is launched on each
// platform. Run with `node --test scripts/bench/*.test.mjs` (part of
// `pnpm test:scripts`).

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { driverShaderCache, launchOptions } from './lib/browser.mjs'

await describe('launchOptions', async () => {
  await it('turns on Vulkan and the Mesa cache switch on Linux', () => {
    const options = launchOptions('headless', { platform: 'linux' })
    assert.ok(options.args.includes('--use-angle=vulkan'))
    assert.ok(
      options.args.includes('--enable-features=Vulkan,CDPScreenshotNewSurface'),
    )
    assert.equal(options.env.MESA_SHADER_CACHE_DISABLE, 'true')
    assert.match(driverShaderCache('linux'), /^off/)
  })

  await it("keeps Chrome's own backend everywhere else", () => {
    for (const platform of ['darwin', 'win32']) {
      const options = launchOptions('headless', { platform })
      assert.ok(options.args.includes('--enable-unsafe-webgpu'), platform)
      assert.ok(
        !options.args.some(
          (arg) => arg.includes('vulkan') || arg.includes('Vulkan'),
        ),
        platform,
      )
      assert.ok(
        !options.args.some((arg) => arg.startsWith('--enable-features')),
        platform,
      )
      assert.equal(options.env.MESA_SHADER_CACHE_DISABLE, undefined, platform)
      assert.match(driverShaderCache(platform), /^left on/)
    }
  })

  await it('names a headed window for window manager rules on Linux', () => {
    const options = launchOptions('headed', {
      platform: 'linux',
      windowClass: 'bench-window',
    })
    assert.equal(options.headless, false)
    assert.ok(options.args.includes('--class=bench-window'))
    assert.equal(options.env.CHROME_DESKTOP, 'bench-window.desktop')
    const elsewhere = launchOptions('headed', {
      platform: 'darwin',
      windowClass: 'bench-window',
    })
    assert.ok(!elsewhere.args.some((arg) => arg.startsWith('--class')))
  })

  await it('opens a window unless asked for headless', () => {
    assert.equal(launchOptions('headless').headless, true)
    assert.equal(launchOptions('headed').headless, false)
  })
})
