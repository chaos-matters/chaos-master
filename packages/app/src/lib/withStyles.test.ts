// A chunk whose stylesheet failed gets it on the next import, over a stand-in
// for Vite's loader, which adds each link once per page and never again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withStyles } from './withStyles'

/** Addresses that do not load for now. */
let missing: string[] = []
/** Every request for a stylesheet, by address. */
let requests: string[]

/** What Vite's loader has asked for, by address. */
const asked = new Set<string>()

/** Vite's loader for one chunk that needs `hrefs`. */
function chunk(...hrefs: string[]) {
  return withStyles(async () => {
    const answers = await Promise.allSettled(
      hrefs
        .filter((href) => !asked.has(href))
        .map((href) => {
          asked.add(href)
          const link = document.createElement('link')
          link.rel = 'stylesheet'
          link.href = href
          document.head.append(link)
          return new Promise((resolve, reject) => {
            link.addEventListener('load', resolve)
            link.addEventListener('error', () => {
              reject(new Error(`Unable to preload CSS for ${href}`))
            })
          })
        }),
    )
    const bad = answers.find((answer) => answer.status === 'rejected')
    if (bad) throw bad.reason
    return 'module'
  })
}

const links = () => [...document.head.querySelectorAll('link')]
const hrefs = () => links().map((link) => link.getAttribute('href'))

beforeEach(() => {
  requests = []
  // happy-dom answers a link while it is being added. A browser answers later,
  // each link in a task of its own, and here by what is missing.
  const answers = new WeakSet<Event>()
  vi.spyOn(HTMLLinkElement.prototype, 'dispatchEvent').mockImplementation(
    function (this: HTMLLinkElement, event) {
      if (answers.has(event)) {
        return EventTarget.prototype.dispatchEvent.call(this, event)
      }
      const href = this.getAttribute('href')!
      requests.push(href)
      setTimeout(() => {
        const answer = new Event(missing.includes(href) ? 'error' : 'load')
        answers.add(answer)
        this.dispatchEvent(answer)
      })
      return true
    },
  )
})

afterEach(async () => {
  // Nothing stays failed for the next test.
  missing = []
  await chunk()()
  links().forEach((link) => {
    link.remove()
  })
  asked.clear()
  vi.restoreAllMocks()
})

describe('withStyles', () => {
  it('asks again for a stylesheet that failed, in its place', async () => {
    const load = chunk('/help.css')
    missing = ['/help.css']
    await expect(load()).rejects.toThrow('/help.css')
    const dead = links()[0]

    missing = []
    await expect(load()).resolves.toBe('module')
    expect(hrefs()).toEqual(['/help.css'])
    expect(links()).not.toContain(dead)

    const loaded = links()
    await load()
    expect(links()).toEqual(loaded)
  })

  it('brings back every stylesheet of a window that failed twice', async () => {
    const load = chunk('/editor.css', '/share.css')
    missing = ['/editor.css', '/share.css']
    await expect(load()).rejects.toThrow()
    await expect(load()).rejects.toThrow('/editor.css')
    const dead = links()

    missing = []
    await expect(load()).resolves.toBe('module')
    expect(hrefs()).toEqual(['/editor.css', '/share.css'])
    expect(links().filter((link) => dead.includes(link))).toEqual([])
  })

  it('opens a window while the stylesheet of another is gone for good', async () => {
    missing = ['/help-of-an-old-release.css']
    const help = chunk('/help-of-an-old-release.css')
    await expect(help()).rejects.toThrow()

    await expect(chunk('/migration.css')()).resolves.toBe('module')
    await expect(help()).rejects.toThrow('/help-of-an-old-release.css')
  })

  it('brings back a stylesheet two windows share, whichever is opened', async () => {
    missing = ['/shared.css']
    await expect(chunk('/shared.css')()).rejects.toThrow()
    const dead = links()[0]

    missing = []
    await chunk('/shared.css', '/migration.css')()
    expect(hrefs()).toEqual(['/shared.css', '/migration.css'])
    expect(links()).not.toContain(dead)
  })

  it('asks once for two windows opened together', async () => {
    missing = ['/shared.css']
    const first = chunk('/shared.css')
    await expect(first()).rejects.toThrow()

    missing = []
    await Promise.all([first(), chunk('/shared.css')()])
    expect(hrefs()).toEqual(['/shared.css'])
    expect(requests).toEqual(['/shared.css', '/shared.css'])
  })
})
