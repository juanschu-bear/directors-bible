import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickPlan, shrinkPlans, SOURCE_LIMIT } from '../lib/shrink'

test('a 4K clip keeps 4K and gets a 1080p choice', () => {
  const [keep, hd] = shrinkPlans({ width: 3840, height: 2160, duration: 210 })
  assert.equal(keep.res, '4K')
  assert.equal(keep.width, 3840)
  assert.equal(keep.bitrate, 30e6)
  assert.ok(keep.fits)
  assert.deepEqual([hd.width, hd.height, hd.res], [1920, 1080, '1080p'])
  assert.ok(hd.bytes < keep.bytes)
})

test('a vertical phone clip keeps its shape', () => {
  const [keep, hd] = shrinkPlans({ width: 2160, height: 3840, duration: 60 })
  assert.equal(keep.res, '4K')
  assert.deepEqual([hd.width, hd.height], [1080, 1920])
})

test('a 1080p clip has only one choice', () => {
  const plans = shrinkPlans({ width: 1920, height: 1080, duration: 600 })
  assert.equal(plans.length, 1)
  assert.equal(plans[0].res, '1080p')
})

test('a long 4K clip lowers its data rate to stay under the limit', () => {
  const [keep] = shrinkPlans({ width: 3840, height: 2160, duration: 20 * 60 })
  assert.ok(keep.bitrate < 30e6 && keep.bitrate >= 12e6)
  assert.ok(keep.bytes <= SOURCE_LIMIT)
  assert.ok(keep.fits)
})

test('a very long 4K clip only fits as 1080p, and the choice falls back to it', () => {
  const plans = shrinkPlans({ width: 3840, height: 2160, duration: 40 * 60 })
  assert.equal(plans[0].fits, false)
  assert.equal(plans[1].fits, true)
  assert.equal(pickPlan(plans, 'keep')?.key, 'hd')
})

test('more than 1 hour fits nowhere', () => {
  const plans = shrinkPlans({ width: 3840, height: 2160, duration: 3700 })
  assert.ok(plans.every((p) => !p.fits))
  assert.equal(pickPlan(plans, 'hd'), null)
})

test('odd sizes become even, which video encoders need', () => {
  const [keep] = shrinkPlans({ width: 1281, height: 721, duration: 30 })
  assert.equal(keep.width % 2, 0)
  assert.equal(keep.height % 2, 0)
})
