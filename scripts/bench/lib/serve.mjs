// Static file server for one built side of a benchmark run.
//
//   node scripts/bench/lib/serve.mjs <dist-dir> <port>
//
// Serves the Vite build the way the production hosts do: the exact file, else
// the folder's index.html, else the SPA index.html. Nothing is compressed or
// cached, so both sides pay the same transfer cost on every run. It binds
// 127.0.0.1 only and prints `READY <port>` once it listens.
//
// It is a child of run.mjs, which stops it by PID. It also exits by itself
// when its stdin closes: run.mjs holds the other end of that pipe, so the
// server cannot outlive the runner even if the runner is killed outright.
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
}

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The file a request path maps to, or undefined when it escapes the root. */
export function resolveRequestPath(root, urlPath) {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(urlPath, 'http://x').pathname)
  } catch {
    return undefined
  }
  const candidate = normalize(join(root, pathname))
  if (candidate !== root && !candidate.startsWith(`${root}/`)) return undefined
  if (isFile(candidate)) return candidate
  const folderIndex = join(candidate, 'index.html')
  if (isFile(folderIndex)) return folderIndex
  const htmlSibling = `${candidate}.html`
  if (isFile(htmlSibling)) return htmlSibling
  // A path that names a file type (an asset) and is missing is a real 404;
  // anything else is an app route.
  if (extname(pathname) !== '') return undefined
  return join(root, 'index.html')
}

function main() {
  const [rootArgument, portArgument] = process.argv.slice(2)
  if (!rootArgument || !portArgument) {
    console.error('usage: serve.mjs <dist-dir> <port>')
    process.exit(2)
  }
  const root = resolve(rootArgument)
  const port = Number(portArgument)
  if (!isFile(join(root, 'index.html'))) {
    console.error(`serve.mjs: ${root} has no index.html`)
    process.exit(2)
  }

  const server = createServer((request, response) => {
    const file = resolveRequestPath(root, request.url ?? '/')
    if (!file) {
      response.writeHead(404, { 'Content-Type': 'text/plain' })
      response.end('not found')
      return
    }
    response.writeHead(200, {
      'Content-Type':
        CONTENT_TYPES[extname(file).toLowerCase()] ??
        'application/octet-stream',
      'Content-Length': statSync(file).size,
      'Cache-Control': 'no-store',
    })
    if (request.method === 'HEAD') {
      response.end()
      return
    }
    createReadStream(file).pipe(response)
  })

  server.on('error', (error) => {
    console.error(`serve.mjs: ${error.message}`)
    process.exit(1)
  })
  server.listen(port, '127.0.0.1', () => {
    console.log(`READY ${port}`)
  })

  const stop = () => {
    server.close()
    server.closeAllConnections()
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  // The runner holds our stdin; EOF means it is gone.
  process.stdin.on('end', stop)
  process.stdin.on('error', stop)
  process.stdin.resume()
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  main()
