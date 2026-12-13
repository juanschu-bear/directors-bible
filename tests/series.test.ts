import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAss, keyword, lines, wordsOnTimeline } from '../lib/series/captions'
import { overlap, planSeries, type PlanClip, type SeriesSettings } from '../lib/series/plan'
import type { Moment, Word } from '../lib/moments/shared'

const w = (s: string, t: number, e: number): Word => ({ w: s, t, e })
const words: Word[] = [w('Viven', 0, 0.4), w('influenciados', 0.5, 1.2), w('100%', 1.3, 1.9), w('del', 2.0, 2.1), w('exterior.', 2.2, 2.9), w('Porque', 3.8, 4.1), w('es', 4.2, 4.3), w('la', 4.4, 4.5), w('cultura', 4.6, 5.2)]

test('lines break after a pause, after a sentence and when they are full', () => {
  assert.deepEqual(lines(words, 3, 30).map((l) => l.map((x) => x.w).join(' ')), ['Viven influenciados 100%', 'del exterior.', 'Porque es la', 'cultura'])
  assert.deepEqual(lines(words, 10, 12).map((l) => l.length), [1, 1, 2, 1, 3, 1])
})

test('the word lifted in a line is a number first, then a word of the title, then the longest long word', () => {
  assert.equal(keyword(words.slice(0, 3), ''), 2)
  assert.equal(keyword([w('Porque', 0, 1), w('cultura', 1, 2)], 'Toda la cultura'), 1)
  assert.equal(keyword([w('Viven', 0, 1), w('influenciados', 1, 2)], ''), 1)
  assert.equal(keyword([w('es', 0, 1), w('la', 1, 2)], ''), -1)
})

test('the words of each part land on the clip timeline, each part with the words of its own clip', () => {
  const other = [w('Hola', 10, 10.5), w('mundo.', 10.6, 11.2)]
  const out = wordsOnTimeline([{ from: 0, to: 3, words }, { from: 10, to: 11.5, words: other }])
  assert.deepEqual(out.map((x) => x.w), ['Viven', 'influenciados', '100%', 'del', 'exterior.', 'Hola', 'mundo.'])
  assert.deepEqual([out[5].t, out[6].e], [3, 4.2])
})

test('the captions script: format, title board, lines in time, a bar except in the calm style', () => {
  const ass = buildAss({ width: 1080, height: 1920, duration: 6, words: [...words, w('{ojo}', 5.3, 5.6)], style: 'headline', title: 'Vives 100% desde afuera' })
  assert.match(ass, /PlayResX: 1080\nPlayResY: 1920/)
  assert.match(ass, /Style: Head,DOS Headline,128,/)
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:03\.20,Title,,0,0,0,,\{\\q0[^}]*\}VIVES 100% DESDE AFUERA/)
  assert.match(ass, /INFLUENCIADOS \{[^}]*\}100%/)
  assert.match(ass, /\\fscx122\\fscy122/)
  assert.doesNotMatch(ass, /\{ojo\}/)
  assert.match(ass, /,Bar,,.*\\p1/)
  const calm = buildAss({ width: 1920, height: 1080, duration: 6, words, style: 'cinema', title: '' })
  assert.doesNotMatch(calm, /,Bar,,/)
  assert.doesNotMatch(calm, /,Title,,/)
  const single = buildAss({ width: 1080, height: 1080, duration: 6, words, style: 'single', title: '' })
  assert.equal(single.split('\n').filter((l) => l.includes(',One,,')).length, words.length)
  assert.match(single, /\}EXTERIOR$/m)
})

const m = (id: string, from: number, to: number, kind: Moment['kind'], strength: 1 | 2 | 3, title = id): Moment => ({ id, from, to, kind, strength, title, line: '', why: '', board: title.toUpperCase() })
const talkClip: PlanClip = { id: 'talk', duration: 93.5, speech: true, moments: [m('a', 0, 6.7, 'hook', 3), m('b', 16.6, 21.4, 'hook', 3), m('c', 37.9, 42.8, 'punch', 2), m('d', 43, 55.4, 'number', 2), m('e', 58.7, 78.9, 'punch', 3), m('f', 81.9, 93.4, 'contrast', 2)] }
const base: SeriesSettings = { count: 10, minS: 15, maxS: 40, format: '9:16', fit: 'cover', styles: ['headline'], musicId: null, musicGain: 0.3, clipIds: [] }

test('the running word leaves out words of a word block, and names those of a block line, so the render can give them back', () => {
  const words: Word[] = [{ w: 'Viven,', t: 0.5, e: 0.9 }, { w: 'exterior,', t: 1.2, e: 1.8 }, { w: 'cultura', t: 2.4, e: 2.9 }]
  const runs = (ass: string) => ass.split('\n').filter((l) => l.startsWith('Dialogue:') && l.split(',')[3] === 'Run')
  // Without a tag the word is left out; with a tag it stays, named with the tag (2 events: shadow and word).
  const plain = runs(buildAss({ width: 1080, height: 1920, duration: 4, words, style: 'run', title: '', mute: [{ from: 1.2, to: 1.8 }] }))
  assert.equal(plain.length, 4)
  assert.ok(plain.every((l) => !l.includes('exterior')))
  const tagged = runs(buildAss({ width: 1080, height: 1920, duration: 4, words, style: 'run', title: '', mute: [{ from: 1.2, to: 1.8, tag: 'b0.1' }] }))
  assert.equal(tagged.length, 6)
  assert.deepEqual(tagged.filter((l) => l.split(',')[4] === 'b0.1').map((l) => l.endsWith('exterior')), [true, true])
  assert.ok(tagged.filter((l) => !l.includes('exterior')).every((l) => l.split(',')[4] === ''))
})

test('a series plan stays inside the ordered length, never continues a hook with another hook, and is the same every time', () => {
  const plan = planSeries([talkClip], base)
  assert.ok(plan.length > 0)
  for (const p of plan) {
    assert.ok(p.duration >= 15 && p.duration <= 40, `${p.duration}`)
    assert.ok(p.parts.slice(1).every((x) => !['a', 'b'].includes(x.momentId)))
  }
  assert.deepEqual(planSeries([talkClip], base), plan)
  // No 2 plans show mostly the same seconds.
  for (let i = 0; i < plan.length; i++) for (let j = i + 1; j < plan.length; j++) assert.ok(overlap(plan[i].parts, plan[j].parts) <= 0.7)
})

test('when the material holds fewer clips than ordered, the best ones come again in the other styles, at most once per style', () => {
  const plan = planSeries([talkClip], { ...base, styles: ['headline', 'single'] })
  const firsts = plan.filter((p) => p.variantOf === null)
  const again = plan.filter((p) => p.variantOf !== null)
  // Every different clip once per style, never the same clip twice in the same style.
  assert.equal(plan.length, Math.min(10, firsts.length * 2))
  assert.ok(again.length > 0)
  for (const a of again) assert.notEqual(a.style, firsts[a.variantOf!].style)
})

test('clips without speech become a montage of short pictures from several clips', () => {
  const silent = (id: string): PlanClip => ({ id, duration: 10, speech: false, moments: [m(`${id}1`, 1, 6, 'visual', 3), m(`${id}2`, 6, 9.5, 'peak', 2)] })
  const plan = planSeries([silent('x'), silent('y'), silent('z')], { ...base, minS: 10, maxS: 20, count: 3 })
  assert.ok(plan.length > 0)
  for (const p of plan) {
    assert.equal(p.kind, 'montage')
    assert.ok(p.parts.every((x) => x.to - x.from <= 4.5 + 1e-9))
    assert.ok(new Set(p.parts.map((x) => x.clipId)).size > 1)
  }
})

test('without moments there is nothing to plan', () => {
  assert.deepEqual(planSeries([{ id: 'n', duration: 9, speech: true, moments: [] }], base), [])
})
