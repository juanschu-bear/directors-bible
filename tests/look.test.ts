import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { lookCode } from '../lib/orders/look-script'

// The look runs as plain JavaScript in the render; here the same code is read and its parts are called directly.
type Stats = { low: number; mid: number; upper: number; high: number; mean: number[]; chroma: number }
const L = new Function('require', `${lookCode}\nreturn { makeCube, gradeOf, lightStrength }`)(createRequire(import.meta.url)) as {
  makeCube: (s: Stats) => string; gradeOf: (s: Stats) => (r: number, g: number, b: number) => number[]; lightStrength: (s: Stats, tone: (x: number) => number) => number
}
const lin = (v: number) => Math.pow(v / 255, 2.2)
const screen = (v: number) => Math.round(v * 255)
// How bright a grey of the clip comes out of the colour table.
const through = (cube: string, v: number) => {
  const rows = cube.trim().split('\n').filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).map((l) => l.split(' ').map(Number))
  const n = Math.round(Math.cbrt(rows.length)), x = (v / 255) * (n - 1), i = Math.floor(x), f = x - i
  const at = (k: number) => rows[Math.min(n - 1, k) * (n * n + n + 1)]
  const a = at(i), b = at(i + 1)
  return screen((0.2126 * (a[0] + (b[0] - a[0]) * f)) + (0.7152 * (a[1] + (b[1] - a[1]) * f)) + (0.0722 * (a[2] + (b[2] - a[2]) * f)))
}

test('the look never burns out a white shirt in a dark room', () => {
  // A speaker at a laptop: dark room, the white shirt the brightest part (measured on the real clip: 5 / 67 / 181 / 207).
  const dark: Stats = { low: lin(5), mid: lin(67), upper: lin(181), high: lin(207), mean: [lin(80), lin(70), lin(60)], chroma: 0.12 }
  const cube = L.makeCube(dark)
  assert.ok(through(cube, 207) <= 222, `the brightest part stays under burning out: ${through(cube, 207)}`)
  assert.ok(through(cube, 181) <= 199, `the shirt gets at most a little brighter: ${through(cube, 181)}`)
  assert.ok(through(cube, 67) >= 51, `the middle doesn't sink into black: ${through(cube, 67)}`)
})

test('flat grey footage still gets the whole grade', () => {
  // A flat classroom recording: grey blacks, dull whites (measured: 46 / 131 / 142 / 163).
  const flat: Stats = { low: lin(46), mid: lin(131), upper: lin(142), high: lin(163), mean: [lin(130), lin(132), lin(135)], chroma: 0.06 }
  const g = L.gradeOf(flat), tone = (x: number) => { const c = g(x, x, x); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
  assert.ok(L.lightStrength(flat, tone) >= 0.7)
  assert.ok(through(L.makeCube(flat), 46) < 30, 'its grey blacks become black')
})
