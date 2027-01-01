import { expect, it, vi } from 'vitest'
import { byMouse } from './byMouse'

it.each([
  ['mouse', 1],
  ['touch', 0],
  ['pen', 0],
])('hands on what a %s does %i times', (pointerType, times) => {
  const handle = vi.fn()
  byMouse(handle)(new PointerEvent('pointerenter', { pointerType }))
  expect(handle).toHaveBeenCalledTimes(times)
})
