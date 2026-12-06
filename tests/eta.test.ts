import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addSample, blendSpeed, etaSeconds, spoken, type Sample } from '../lib/eta'

const run = (points: [number, number][]) => points.reduce<Sample[]>((s, [t, p]) => addSample(s, t, p), [])

test('remaining time follows the recent pace', () => {
  // 10 % per 10 seconds: 50 % left means about 50 seconds.
  const s = run([[0, 0], [10_000, 0.1], [20_000, 0.2], [30_000, 0.3], [40_000, 0.4], [50_000, 0.5]])
  assert.equal(etaSeconds(s, 0), 50)
})

test('a faster line shows up within the window', () => {
  const slow = run([[0, 0], [60_000, 0.1]])
  const fast = [[70_000, 0.2], [80_000, 0.3], [90_000, 0.4]].reduce((x, [t, p]) => addSample(x, t, p), slow)
  assert.ok((etaSeconds(fast, 0) ?? 0) < 120)
})

test('no guess in the first seconds or before the first percent', () => {
  assert.equal(etaSeconds(run([[0, 0], [2000, 0.05]]), 0), null)
  assert.equal(etaSeconds(run([[0, 0], [8000, 0.01]]), 0), null)
})

test('the remembered speed blends old and new', () => {
  assert.equal(blendSpeed(null, 200_000), 200_000)
  assert.equal(blendSpeed(200_000, 400_000), 300_000)
})

test('durations are rounded the way people say them', () => {
  assert.deepEqual(spoken(23), { h: 0, m: 0, s: 20 })
  assert.deepEqual(spoken(58), { h: 0, m: 1, s: 0 })
  assert.deepEqual(spoken(18 * 60 + 20), { h: 0, m: 18, s: 0 })
  assert.deepEqual(spoken(65 * 60), { h: 1, m: 5, s: 0 })
})
