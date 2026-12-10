// UI suite: scripted editor interactions (a slider drag, the variation
// picker and browser, Home and back) with input-to-next-frame latency.
/* global performance, requestAnimationFrame, MessageChannel -- used only inside functions that run in the page */
import { newBenchContext } from '../browser.mjs'
import { metric, readBench, readShaders, waitForMainFrame } from './common.mjs'

/**
 * In the page: times every input event from the browser's input timestamp
 * to the end of its dispatch (all handlers, Solid's delegated ones on the
 * document included) and to the end of the next frame (rAF, then a task).
 */
function installInputTimer() {
  if (globalThis.__benchInputs) return
  const records = []
  globalThis.__benchInputs = records
  let waiting = []
  const awaitFrame = (record) => {
    waiting.push(record)
    if (waiting.length > 1) return
    requestAnimationFrame(() => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => {
        const now = performance.now()
        for (const entry of waiting) entry.frameMs = now - entry.eventMs
        waiting = []
      }
      channel.port2.postMessage(0)
    })
  }
  for (const type of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'click',
    'input',
    'keydown',
  ]) {
    globalThis.addEventListener(
      type,
      (event) => {
        const record = {
          type,
          eventMs: event.timeStamp,
          startMs: performance.now(),
        }
        records.push(record)
        awaitFrame(record)
      },
      { capture: true },
    )
    globalThis.addEventListener(type, () => {
      for (let index = records.length - 1; index >= 0; index -= 1) {
        if (
          records[index].type === type &&
          records[index].endMs === undefined
        ) {
          records[index].endMs = performance.now()
          records[index].handlerMs =
            records[index].endMs - records[index].startMs
          break
        }
      }
    })
  }
}

/** In the page: ms from now until `selector` matches a visible element (polled per frame). */
function timeUntilVisible({ selector, timeoutMs }) {
  const startedAt = performance.now()
  return new Promise((resolve) => {
    const check = () => {
      const element = document.querySelector(selector)
      if (element && element.checkVisibility()) {
        resolve(performance.now() - startedAt)
        return
      }
      if (performance.now() - startedAt > timeoutMs) {
        resolve(undefined)
        return
      }
      requestAnimationFrame(check)
    }
    check()
  })
}

function summarizeInputs(records, type) {
  const picked = records.filter((record) => record.type === type)
  const sortedBy = (key) =>
    picked
      .map((record) => record[key])
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b)
  const quantile = (xs, q) =>
    xs.length === 0
      ? undefined
      : xs[Math.min(xs.length - 1, Math.floor(q * xs.length))]
  const frame = sortedBy('frameMs')
  const handler = sortedBy('handlerMs')
  return {
    n: picked.length,
    p50: quantile(frame, 0.5),
    p95: quantile(frame, 0.95),
    handlerP50: quantile(handler, 0.5),
    handlerP95: quantile(handler, 0.95),
  }
}

async function nextFrame(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          resolve()
        })
      }),
  )
}

/**
 * Scripted editor interactions for UI responsiveness: drag a slider through
 * 30 steps, open the variation picker and the full variation browser, and
 * switch to Home and back.
 */
export async function run({ browser, origin, log }) {
  const viewport = { width: 1920, height: 1080 }
  const context = await newBenchContext(browser, { viewport })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)))
  const steps = {}
  const timings = {}
  try {
    await page.goto(`${origin}/`, { waitUntil: 'load', timeout: 60_000 })
    await waitForMainFrame(page, viewport, 45_000)
    await page.waitForTimeout(1000)
    await page.evaluate(installInputTimer)

    // A slider, dragged one step per frame.
    const slider = page.locator('input[type="range"]:visible').first()
    const box = await slider.boundingBox().catch(() => undefined)
    if (box) {
      const y = box.y + box.height / 2
      await page.mouse.move(box.x + 2, y)
      await page.mouse.down()
      for (let step = 1; step <= 30; step += 1) {
        await page.mouse.move(box.x + 2 + ((box.width - 4) * step) / 30, y)
        await nextFrame(page)
      }
      await page.mouse.up()
      await page.waitForTimeout(300)
      const records = await page.evaluate(() =>
        globalThis.__benchInputs.splice(0),
      )
      steps.slider = {
        ...summarizeInputs(records, 'input'),
        name: await slider.evaluate(
          (element) =>
            element.getAttribute('aria-label') ||
            element.closest('label')?.textContent?.trim().slice(0, 60) ||
            element.name ||
            '',
        ),
      }
    } else {
      log('    ui: no visible slider')
    }

    // The quick variation picker (a click on a variation's type), then the
    // full browser with its previews.
    const variationType = page
      .locator('button[data-tour-target="variation-type"]:visible')
      .first()
    if (await variationType.isVisible().catch(() => false)) {
      const visible = page.evaluate(timeUntilVisible, {
        selector: '[title="Open full browser (with previews and params)"]',
        timeoutMs: 10_000,
      })
      await variationType.click()
      timings.pickerMs = await visible
      const records = await page.evaluate(() =>
        globalThis.__benchInputs.splice(0),
      )
      steps.pickerClick = summarizeInputs(records, 'click')
      const fullBrowser = page.locator(
        '[title="Open full browser (with previews and params)"]',
      )
      if (timings.pickerMs !== undefined && (await fullBrowser.isVisible())) {
        const canvasesBefore = await page.evaluate(
          () => globalThis.__bench.canvases.length,
        )
        const dialog = page.evaluate(timeUntilVisible, {
          selector: 'dialog[open]',
          timeoutMs: 10_000,
        })
        const startedAt = await page.evaluate(() => performance.now())
        await fullBrowser.click()
        timings.fullBrowserMs = await dialog
        // Previews that presented a frame, counted per canvas.
        const previews = await page
          .waitForFunction(
            ({ before, wanted }) =>
              globalThis.__bench.canvases
                .slice(before)
                .filter((canvas) => canvas.firstSubmitMs !== undefined)
                .length >= wanted,
            { before: canvasesBefore, wanted: 8 },
            { timeout: 15_000, polling: 50 },
          )
          .then(() => true)
          .catch(() => false)
        if (previews) {
          timings.previewsMs = await page.evaluate(
            ({ before, started }) => {
              const firsts = globalThis.__bench.canvases
                .slice(before)
                .map((canvas) => canvas.firstSubmitMs)
                .filter((value) => value !== undefined)
                .sort((a, b) => a - b)
              return firsts[7] - started
            },
            { before: canvasesBefore, started: startedAt },
          )
        }
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
        await page.keyboard.press('Escape')
      }
      await page.evaluate(() => globalThis.__benchInputs.splice(0))
    } else {
      log('    ui: no variation type button')
    }

    // Home and back to the editor.
    await page.waitForTimeout(500)
    const home = page.evaluate(timeUntilVisible, {
      selector: 'nav[aria-label="Home sections"]',
      timeoutMs: 10_000,
    })
    await page.evaluate(() => {
      globalThis.location.hash = '#home'
    })
    timings.homeMs = await home
    await page.waitForTimeout(500)
    const backFrame = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const startedAt = performance.now()
          globalThis.location.hash = ''
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve(performance.now() - startedAt)
            })
          })
        }),
    )
    timings.backMs = backFrame
    const bench = await page.evaluate(readBench)
    const shaders = await readShaders(page)
    return {
      ok: Boolean(steps.slider),
      steps,
      timings,
      bench,
      shaders,
      pageErrors,
    }
  } finally {
    await context.close()
  }
}

export function metrics(runs) {
  if (!runs.some((run) => run.ui)) return []
  const step = (name, label) => [
    metric(
      `ui.${name}.frame`,
      `${label}: input to next frame, median`,
      'ms',
      'lower-is-better',
      'raf',
      (run) => run.ui?.steps?.[name]?.p50,
    ),
    metric(
      `ui.${name}.handler`,
      `${label}: handler time, median`,
      'ms',
      'lower-is-better',
      'main',
      (run) => run.ui?.steps?.[name]?.handlerP50,
    ),
  ]
  const timing = (name, label) =>
    metric(
      `ui.${name}`,
      label,
      'ms',
      'lower-is-better',
      'raf',
      (run) => run.ui?.timings?.[name],
    )
  return [
    ...step('slider', 'Slider drag, 30 steps'),
    ...step('pickerClick', 'Variation type click'),
    timing('pickerMs', 'Variation type click until the picker shows'),
    timing('fullBrowserMs', 'Full variation browser until it shows'),
    timing('previewsMs', 'Full browser until 8 previews drew'),
    timing('homeMs', 'Switch to Home until it shows'),
    timing('backMs', 'Back to the editor, two frames'),
  ]
}
