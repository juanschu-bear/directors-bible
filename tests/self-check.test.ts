import { test } from 'node:test'
import assert from 'node:assert/strict'
import { measuredFindings, readCheck, seenFindings, selfCheck, type CheckContext, type RawCheck } from '../lib/orders/check'
import { areaState, checkState, sortedFindings } from '../lib/orders/check-shared'

const ctx = (c: Partial<CheckContext> = {}): CheckContext => ({ lufs: -14.2, target: -14, speech: true, music: false, captions: true, captionLines: 40, blocks: false, missedBlocks: [], pictures: [], ...c })
const light = (n: number, at: (i: number) => [number, number] = () => [95, 0]) => Array.from({ length: n }, (_, i) => at(i))
const fine: RawCheck = { planned: 25.01, length: 25.03, audio: true, silences: [], blacks: [], freezes: [], light: light(50) }
const kinds = (raw: RawCheck, c?: Partial<CheckContext>) => measuredFindings(raw, ctx(c)).map((f) => f.kind)

test('a film that is as planned has no findings', () => {
  assert.deepEqual(kinds(fine), [])
  const c = selfCheck({ measured: [], seen: [], looked: 25, raw: fine, captions: true, blocks: false })
  assert.equal(checkState(c), 'ok')
  assert.deepEqual(c.areas, ['length', 'sound', 'picture', 'captions', 'look'])
  assert.equal(c.looked, 25)
})

test('a film without sound is held back, and so is one that is silent nearly all the way', () => {
  for (const raw of [{ ...fine, audio: false }, { ...fine, silences: [{ from: 0.2, to: 24.9 }] }]) {
    const f = measuredFindings(raw, ctx())
    assert.deepEqual(f.map((x) => [x.kind, x.level]), [['nosound', 'serious']])
    assert.equal(checkState(selfCheck({ measured: f, seen: [], looked: 25, raw, captions: true, blocks: false })), 'serious')
  }
})

test('silence is told inside a spoken film without music, not at its edges and not under music', () => {
  const raw = { ...fine, silences: [{ from: 0, to: 1.8 }, { from: 9.4, to: 11.2 }, { from: 14, to: 14.9 }, { from: 23.2, to: 25.03 }] }
  const f = measuredFindings(raw, ctx())
  assert.deepEqual(f.map((x) => [x.kind, x.at, x.n]), [['silence', 9.4, 1.8]])
  assert.deepEqual(kinds(raw, { music: true }), [])
  assert.deepEqual(kinds(raw, { speech: false }), [])
})

test('loudness far from the target is told, a film that could not be measured is not', () => {
  assert.deepEqual(kinds(fine, { lufs: -19 }), ['quiet'])
  assert.deepEqual(kinds(fine, { lufs: -9.5 }), ['loud'])
  assert.deepEqual(kinds(fine, { lufs: -16.5 }), [])
  assert.deepEqual(kinds(fine, { lufs: null }), [])
})

test('black picture: short is a hint, a second or more holds the video back, and it is not called dark or frozen as well', () => {
  const dim = light(50, (i) => (i >= 20 && i < 26 ? [2, 0] : [95, 0]))
  const f = measuredFindings({ ...fine, blacks: [{ from: 4, to: 4.6 }, { from: 10, to: 13 }], freezes: [{ from: 10, to: 13 }], light: dim }, ctx())
  assert.deepEqual(f.map((x) => [x.kind, x.level, x.at]), [['black', 'note', 4], ['black', 'serious', 10]])
})

test('a picture that stands still is told only where no picture or graphic was meant', () => {
  const raw = { ...fine, freezes: [{ from: 3, to: 6.5 }, { from: 12, to: 15 }, { from: 20, to: 21 }] }
  assert.deepEqual(measuredFindings(raw, ctx({ pictures: [{ from: 11.8, to: 15.2 }] })).map((x) => [x.kind, x.at, x.n]), [['frozen', 3, 3.5]])
})

test('blown out and very dark stretches are told with their second; a white graphic is not', () => {
  const raw = { ...fine, light: light(50, (i) => (i >= 14 && i < 18 ? [200, 9.4] : i >= 30 && i < 36 ? [12, 0] : i === 40 ? [220, 30] : [95, 0])) }
  const f = measuredFindings(raw, ctx())
  assert.deepEqual(f.map((x) => [x.kind, x.at, x.n]), [['bright', 7, 9], ['dark', 15, undefined]])
  assert.deepEqual(kinds(raw, { pictures: [{ from: 6.5, to: 9.5 }] }), ['dark'])
})

test('a film that came out much shorter, captions that are missing and blocks that could not be set', () => {
  assert.deepEqual(measuredFindings({ ...fine, length: 23.9 }, ctx()).map((x) => [x.kind, x.level, x.n]), [['length', 'note', 1.1]])
  assert.equal(measuredFindings({ ...fine, length: 9 }, ctx())[0].level, 'serious')
  assert.deepEqual(kinds({ ...fine, length: 24.7 }), [])
  assert.deepEqual(kinds(fine, { captionLines: 0 }), ['captions'])
  assert.deepEqual(kinds(fine, { captions: false, captionLines: 0 }), [])
  assert.deepEqual(measuredFindings(fine, ctx({ blocks: true, missedBlocks: [3, 8] })).map((x) => [x.kind, x.area, x.at]), [['block', 'blocks', 3], ['block', 'blocks', 8]])
})

test('measurements that are missing are not judged, and their area is not called checked', () => {
  const raw: RawCheck = { planned: 25 }
  assert.deepEqual(kinds(raw), [])
  assert.deepEqual(selfCheck({ measured: [], seen: null, looked: 0, raw, captions: false, blocks: false }).areas, [])
  // The pass over the film broke off: its length and that it has sound are known from its header, silence and picture were never measured.
  const half: RawCheck = { planned: 25, length: 25, audio: true }
  assert.deepEqual(selfCheck({ measured: measuredFindings(half, ctx()), seen: null, looked: 0, raw: half, captions: false, blocks: false }).areas, ['length'])
  assert.deepEqual(selfCheck({ measured: [], seen: null, looked: 0, raw: { ...half, silences: [], blacks: [], freezes: [] }, captions: false, blocks: false }).areas, ['length', 'sound'])
})

test('what he saw: at most 4, always a hint, on a second inside the film; a broken answer counts as not looked', () => {
  const seen = seenFindings({ findings: [{ at: 14, text: ' Der Untertitel liegt   über dem Mund. ' }, { at: 99, text: 'Gesicht abgeschnitten.', level: 'serious' }, { at: null, text: 'abc' }, { at: 1, text: 'vier' }, { at: 2, text: 'fünf' }] }, 25)!
  assert.equal(seen.length, 4)
  assert.deepEqual(seen[0], { kind: 'seen', area: 'look', level: 'note', at: 14, text: 'Der Untertitel liegt über dem Mund.' })
  assert.equal(seen[1].at, 24.9)
  assert.ok(seen.every((f) => f.level === 'note'))
  assert.deepEqual(seenFindings({ findings: [] }, 25), [])
  assert.equal(seenFindings({ nope: 1 }, 25), null)
  const c = selfCheck({ measured: [], seen: null, looked: 25, raw: fine, captions: false, blocks: false })
  assert.equal(c.looked, 0)
  assert.ok(!c.areas.includes('look'))
})

test('the whole check: serious first, areas carry their state, and it reads back from storage as stored', () => {
  const measured = measuredFindings({ ...fine, blacks: [{ from: 18, to: 20 }], silences: [{ from: 5, to: 7 }] }, ctx())
  const c = selfCheck({ measured, seen: seenFindings({ findings: [{ at: 2, text: 'Der Untertitel verdeckt den Mund.' }] }, 25), looked: 25, raw: fine, captions: true, blocks: false })
  assert.deepEqual(sortedFindings(c).map((f) => f.kind), ['black', 'seen', 'silence'])
  assert.deepEqual([areaState(c, 'picture'), areaState(c, 'sound'), areaState(c, 'look'), areaState(c, 'length')], ['serious', 'note', 'note', 'ok'])
  assert.deepEqual(readCheck(JSON.parse(JSON.stringify(c))), c)
  assert.equal(readCheck(undefined), null)
  assert.equal(readCheck({ looked: 3, areas: ['nope'], findings: [] }), null)
})
