/**
 * A dynamic import that asks again for the stylesheets it did not get.
 *
 * Vite's loader adds a <link> per stylesheet a chunk needs and rejects when
 * one fails. It asks for each address once per page: on the next import it
 * goes straight to the code, and what that draws has no styles. So the links
 * that failed are kept here, and asked for again before the next import.
 */

interface FailedLink {
  link: HTMLLinkElement
  /** The request on its way, true once it is there. */
  retry?: Promise<boolean> | undefined
}

/** By address, for the whole page: two windows can share a stylesheet. */
const failed = new Map<string, FailedLink>()

/** The browser never retries a link by itself; a fresh copy of it loads. */
function request(entry: FailedLink): Promise<boolean> {
  const again = entry.link.cloneNode() as HTMLLinkElement
  return new Promise((resolve) => {
    again.addEventListener('load', () => {
      resolve(true)
    })
    again.addEventListener('error', () => {
      resolve(false)
    })
    entry.link.replaceWith(again)
    entry.link = again
  })
}

function askAgain([href, entry]: [string, FailedLink]): Promise<boolean> {
  return (entry.retry ??= request(entry).then((loaded) => {
    if (loaded) failed.delete(href)
    else entry.retry = undefined
    return loaded
  }))
}

/** `load`, to be called as often as it takes. */
export function withStyles<M>(load: () => Promise<M>): () => Promise<M> {
  /** The stylesheets this chunk failed on. One that another window is missing
   *  may be gone for good, and is no reason to refuse this one. */
  const own = new Set<string>()

  return async () => {
    await Promise.all([...failed].map(askAgain))
    const missing = [...own].find((href) => failed.has(href))
    if (missing !== undefined) throw new Error(`could not load ${missing}`)
    own.clear()

    // A link's error does not bubble, so it is caught on the way down.
    const note = (ev: Event) => {
      const link = ev.target
      if (!(link instanceof HTMLLinkElement) || link.rel !== 'stylesheet') {
        return
      }
      // Known already: another window's request for it just failed again.
      if (failed.has(link.href)) return
      failed.set(link.href, { link })
      own.add(link.href)
    }
    document.addEventListener('error', note, true)
    try {
      return await load()
    } finally {
      document.removeEventListener('error', note, true)
    }
  }
}
