import { beforeEach, describe, expect, it } from 'vitest'
import { createMusicPace, FADE_MS, SMALL_POINTS, SMALL_SIDE } from './musicPace'
import type { Pace } from './musicPace'

const FRAME = { allowed: true, fresh: false, parked: false, awaited: false }
const FRESH = { ...FRAME, fresh: true }

let now = 0
let canvas: ReturnType<typeof createMusicPace>

/** The music moves the shape `times` times, 33 ms apart, and a frame follows each. */
function music(times: number) {
  for (let i = 0; i < times; i++) {
    now += 33
    canvas.restarted(true, now)
    canvas.next(now, FRESH)
  }
}
const took = (...ms: number[]) => {
  ms.forEach((m) => {
    canvas.took(m)
  })
}

/** Frames with nothing new, `ms` long in all. */
function stand(ms: number) {
  for (const end = now + ms; now < end; now += 16) canvas.next(now, FRAME)
}

describe('the picture a canvas draws to music', () => {
  beforeEach(() => {
    now = 1000
    canvas = createMusicPace()
  })

  it('keeps the points per pixel when it is small', () => {
    expect(SMALL_POINTS).toBe(SMALL_SIDE * SMALL_SIDE)
  })

  it('stays full on a GPU that keeps up, however long the music plays', () => {
    took(4, 5, 4, 6, 5)
    music(300)
    expect(canvas.pace()).toBe('full')
  })

  it('goes small where a full picture takes too long', () => {
    took(120, 118, 121, 119, 120)
    music(2)
    expect(canvas.pace()).toBe('full')
    music(1)
    expect(canvas.pace()).toBe('small')
  })

  it('does not take one slow picture for a slow GPU', () => {
    took(5, 400, 5, 380, 5)
    music(30)
    expect(canvas.pace()).toBe('full')
  })

  it('stays full for an edit, however slow the GPU is', () => {
    took(120, 120, 120, 120, 120)
    for (let i = 0; i < 30; i++) {
      now += 33
      canvas.restarted(false, now)
      canvas.next(now, FRESH)
    }
    expect(canvas.pace()).toBe('full')
  })

  describe('after the shape stands', () => {
    beforeEach(() => {
      took(120, 120, 120, 120, 120)
      music(10)
      expect(canvas.pace()).toBe('small')
    })

    it('waits out a short rest in the music', () => {
      stand(300)
      expect(canvas.pace()).toBe('small')
      music(1)
      stand(300)
      expect(canvas.pace()).toBe('small')
    })

    it('draws the full picture unseen, then fades it in', () => {
      stand(450)
      expect(canvas.pace()).toBe('back')
      expect(canvas.cover(now)).toBe(1)
      canvas.drew(3)
      expect(canvas.next(now, FRAME)).toBe('back')
      canvas.drew(1)
      expect(canvas.next(now, FRAME)).toBe('fade')
      expect(canvas.cover(now)).toBe(1)
      expect(canvas.cover(now + FADE_MS / 2)).toBeCloseTo(0.5)
      now += FADE_MS
      expect(canvas.next(now, FRAME)).toBe('full')
      expect(canvas.cover(now)).toBe(0)
    })

    it('fades the full picture in after one batch when its colours change', () => {
      stand(450)
      expect(canvas.next(now, { ...FRAME, awaited: true })).toBe('back')
      canvas.drew(1)
      expect(canvas.next(now, FRAME)).toBe('fade')
    })

    it('hears of colours that change in the very frame that starts it', () => {
      now += 450
      expect(canvas.next(now, { ...FRAME, awaited: true })).toBe('back')
      canvas.drew(1)
      expect(canvas.next(now, FRAME)).toBe('fade')
    })

    it.each([
      ['small', 0, 450],
      ['back', 450, 16],
      ['fade', 450, 16],
    ])(
      'draws no frame unseen behind a dialog, from %s on',
      (pace, ms, later) => {
        stand(ms)
        if (pace === 'fade') {
          canvas.drew(4)
          canvas.next(now, FRAME)
        }
        expect(canvas.pace()).toBe(pace)
        now += later
        expect(canvas.next(now, { ...FRAME, parked: true })).toBe('full')
      },
    )

    it('shows a flame at once that it has not drawn yet, as after a page that covered it', () => {
      canvas.restarted(true, now)
      now += 5000
      expect(canvas.next(now, FRESH)).toBe('full')
    })

    it('goes straight on small when the music does', () => {
      stand(450)
      music(1)
      expect(canvas.pace()).toBe('small')
    })

    it('shows an edit at once', () => {
      stand(450)
      canvas.restarted(false, now)
      expect(canvas.pace()).toBe('full')
    })

    it('is full at once where it is not allowed', () => {
      expect(canvas.next(now, { ...FRAME, allowed: false })).toBe('full')
    })
  })
})

/**
 * Three seconds of a song that moves the shape in every frame, then two of
 * silence, on a GPU that needs `pictureMs` for a full picture, by the time in
 * the song, and `smallMs` for a small one.
 */
function playSong(
  pictureMs: (ms: number) => number,
  { allowed = true, smallMs = (full: number) => full * SMALL_POINTS } = {},
) {
  const song = createMusicPace()
  const stopMs = 3000
  const playing: Pace[] = []
  const after: Pace[] = []
  let backMs: number | undefined
  for (let ms = 0; ms < stopMs + 2000;) {
    const moving = ms < stopMs
    if (moving) song.restarted(true, ms)
    const pace = song.next(ms, { ...FRAME, allowed, fresh: moving })
    const seen = moving ? playing : after
    if (seen.at(-1) !== pace) seen.push(pace)
    if (!moving && pace === 'full') backMs ??= ms - stopMs
    const full = pictureMs(ms)
    const small = smallMs(full)
    ms += Math.max(16, pace === 'small' ? small : full)
    if (pace === 'full') song.took(full)
    if (pace === 'small') song.took(small / SMALL_POINTS)
    if (pace === 'back') song.drew(1)
  }
  return { playing, after, backMs }
}

describe('a song, on a GPU', () => {
  it.each([3, 20, 35, 45])(
    'that keeps up, at %d ms a picture: full all the time',
    (ms) => {
      const song = playSong(() => ms)
      expect(song.playing).toEqual(['full'])
      expect(song.after).toEqual(['full'])
    },
  )

  it.each([60, 119])(
    "that can't keep up, at %d ms a picture: small to the music, full about a second after",
    (ms) => {
      const song = playSong(() => ms)
      expect(song.playing).toEqual(['full', 'small'])
      expect(song.after).toEqual(['small', 'back', 'fade', 'full'])
      expect(song.backMs).toBeLessThan(1300)
    },
  )

  it('that only stumbles at the start: full again while the music plays', () => {
    const song = playSong((ms) => (ms < 800 ? 90 : 12))
    expect(song.playing).toEqual(['full', 'small', 'full'])
    expect(song.after).toEqual(['full'])
  })

  it('that stumbles, and needs some time for a picture of any size: full again too', () => {
    const song = playSong((ms) => (ms < 800 ? 90 : 21), {
      smallMs: (full) => 9 + (full - 9) * SMALL_POINTS,
    })
    expect(song.playing).toEqual(['full', 'small', 'full'])
  })

  it('that looks faster by its small pictures than it is: one try, then small to the end', () => {
    const song = playSong(() => 60, { smallMs: (full) => full / 6 })
    expect(song.playing).toEqual(['full', 'small', 'full', 'small'])
  })

  it('where no canvas may draw smaller: full, whatever a picture takes', () => {
    expect(playSong(() => 119, { allowed: false }).playing).toEqual(['full'])
  })
})
