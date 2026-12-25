/**
 * A favicon.ico made from one picture: a PNG frame per size browsers and
 * systems ask for, packed by `encodeIco`.
 */
import { encodeIco } from './icoEncoder'
import type { IcoFrame } from './icoEncoder'

export const ICO_SIZES = [16, 32, 48, 256]

function toPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
}

async function frameAt(image: HTMLImageElement, size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  context?.drawImage(image, 0, 0, size, size)
  const png = context && (await toPng(canvas))
  if (!png) throw new Error(`could not draw the icon at ${size} px`)
  return {
    width: size,
    height: size,
    png: new Uint8Array(await png.arrayBuffer()),
  } satisfies IcoFrame
}

/**
 * Throws when the picture cannot be read or drawn, or is `null`: the browser
 * gave none.
 */
export async function icoFromPng(png: Blob | null): Promise<Blob> {
  if (!png) throw new Error('no picture to make the icon from')
  const url = URL.createObjectURL(png)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return encodeIco(
      await Promise.all(ICO_SIZES.map((size) => frameAt(image, size))),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}
