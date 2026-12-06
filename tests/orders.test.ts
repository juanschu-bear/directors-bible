import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAss, CAPTION_STYLES } from '../lib/series/captions'
import { cleanTitle, cutParts, outputsOf, partsLength, sentences, toSpec, understoodSchema, wholeParts, type CutClip, type CutPlan } from '../lib/orders/shared'
import { jsonOf } from '../lib/orders/prompt'
import type { Word } from '../lib/moments/shared'

const w = (s: string, t: number, e: number): Word => ({ w: s, t, e })
// 3 sentences, a long pause inside the second one.
const words: Word[] = [w('Hola', 0.5, 0.8), w('a', 0.9, 1.0), w('todos.', 1.1, 1.6), w('Hoy', 2.4, 2.7), w('hablamos', 2.8, 3.4), w('de', 4.6, 4.7), w('cultura.', 4.8, 5.5), w('Vives', 6.4, 6.8), w('100%', 6.9, 7.5), w('afuera.', 7.6, 8.3)]
const clip = (ws: Word[], duration = 9): CutClip => ({ duration, words: ws, sentences: sentences(ws), video: true })

test('sentences break at end marks and long pauses', () => {
  assert.deepEqual(sentences(words).map((s) => s.text), ['Hola a todos.', 'Hoy hablamos', 'de cultura.', 'Vives 100% afuera.'])
})

test('the cut lands on word boundaries and leaves pauses out', () => {
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 0 }, { clip: 0, s: 1 }, { clip: 0, s: 2 }, { clip: 0, s: 3 }], zoom: [], broll: [], crop: [] }
  const parts = cutParts(plan, [clip(words)], { pauses: true, zoom: false, broll: false, maxS: null })
  assert.equal(parts[0].from, 0.42)
  // No stretch spans the pause of 1.2 s between "hablamos" and "de".
  assert.ok(parts.every((p) => !(p.from < 3.5 && p.to > 4.5)))
  assert.ok(partsLength(parts) < 8.3 - 0.42)
})

test('without cutting pauses, sentences in a row stay 1 stretch', () => {
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 1 }, { clip: 0, s: 2 }], zoom: [], broll: [], crop: [] }
  const parts = cutParts(plan, [clip(words)], { pauses: false, zoom: false, broll: false, maxS: null })
  assert.equal(parts.length, 1)
  assert.deepEqual([parts[0].from, parts[0].to], [2.32, 5.65])
})

test('the film never runs longer than the order allows, and the strongest line can open it', () => {
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 3 }, { clip: 0, s: 0 }, { clip: 0, s: 2 }], zoom: [0], broll: [], crop: [] }
  const parts = cutParts(plan, [clip(words)], { pauses: true, zoom: true, broll: false, maxS: 3 })
  assert.equal(parts[0].from, 6.32)
  assert.equal(parts[0].zoom, 1.12)
  assert.ok(partsLength(parts) <= 3.5)
})

test('a covering picture comes from another clip and the voice goes on underneath', () => {
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 3 }], zoom: [], broll: [{ at: 0, clip: 1, from: 2, dur: 1 }, { at: 0, clip: 0, from: 0, dur: 1 }], crop: [] }
  const parts = cutParts(plan, [clip(words), clip([], 10)], { pauses: true, zoom: false, broll: true, maxS: null })
  assert.equal(parts.length, 3)
  assert.deepEqual(parts[1].cover, { source: 1, from: 2 })
  assert.equal(parts[1].source, 0)
  assert.equal(Math.round(partsLength(parts) * 100), Math.round((8.45 - 6.32) * 100))
})

test('the model reading becomes a valid spec, whatever it gets wrong', () => {
  const raw = understoodSchema.parse({ target: 'cut', formats: ['9:16', 'hoch', '16:9', '9:16'], length: 12.6, group: 'together', captions: ['glow', 'fancy'], music: 'nope', count: 99, summary: 'x', suggestions: [{ style: 'quote', why: 'ruhig' }, { style: 'bogus', why: '' }], extra: 1 })
  const spec = toSpec(raw, { musicIds: ['11111111-1111-4111-8111-111111111111'], clips: 1 })
  assert.deepEqual(spec.formats, ['9:16', '16:9'])
  assert.equal(spec.length, 13)
  assert.equal(spec.group, 'each')
  assert.deepEqual(spec.captions, ['glow'])
  assert.equal(spec.musicId, null)
  assert.equal(spec.count, 30)
  assert.deepEqual(spec.suggestions.map((s) => s.style), ['quote'])
  // A broken answer falls back field by field.
  assert.equal(toSpec(understoodSchema.parse({}), { musicIds: [], clips: 2 }).formats[0], '9:16')
})

test('every version gets a clear name and the order never makes more than 12', () => {
  const spec = toSpec(understoodSchema.parse({ formats: ['9:16', '16:9'], captions: ['glow', 'quote'] }), { musicIds: [], clips: 2 })
  const outs = outputsOf(spec, ['Gespräch im Studio', 'Konzert'], 'de', { glow: 'Leuchtwort', quote: 'Zitat' })
  assert.equal(outs.length, 8)
  assert.equal(outs[0].title, 'Gespräch im Studio, Hoch 9:16, Leuchtwort')
  assert.equal(outputsOf({ ...spec, group: 'together' }, ['A', 'B'], 'es', {})[0].title, 'A y más, Vertical 9:16, glow')
  assert.equal(outputsOf({ ...spec, formats: ['9:16', '16:9', '1:1'], captions: ['glow', 'quote', 'pop'] }, ['A', 'B'], 'en').length, 12)
})

test('a file name becomes a clean title', () => {
  assert.equal(cleanTitle('15c06c3d merged 6ab7369c4b1853bc09c57fb5.mp4', 'Video'), 'Video')
  assert.equal(cleanTitle('Gespraech_im-Studio_final.mov'), 'Gespraech im Studio final')
})

test('the JSON in a model answer is found with or without a fence', () => {
  assert.deepEqual(jsonOf('Sure:\n```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(jsonOf('{"b":[1,2]} done'), { b: [1, 2] })
  assert.throws(() => jsonOf('no json'))
})

test('all 12 caption styles write captions, the counter ends on the spoken number', () => {
  for (const style of CAPTION_STYLES) {
    const ass = buildAss({ width: 1080, height: 1920, duration: 9, words, style, title: 'Vives 100% afuera' })
    assert.ok(ass.split('\n').filter((l) => l.startsWith('Dialogue:')).length > 3, style)
    assert.ok(!/undefined|NaN/.test(ass), style)
  }
  const n = buildAss({ width: 1080, height: 1920, duration: 9, words, style: 'number', title: '' })
  assert.match(n, /,Count,,0,0,0,,\{[^}]*\}100%\n/)
  // The typewriter only shows a letter once it is typed.
  assert.match(buildAss({ width: 1080, height: 1920, duration: 9, words, style: 'type', title: '' }), /\{\\alpha&HFF&\\t\(\d+,\d+,\\alpha&H00&\)\}H/)
})

test('neighbouring stretches never overlap, even when only 1 of them moves in', () => {
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 0 }, { clip: 0, s: 1 }, { clip: 0, s: 2 }, { clip: 0, s: 3 }], zoom: [1], broll: [], crop: [] }
  const tight: Word[] = [w('Uno', 0, 0.5), w('dos.', 0.55, 1), w('Tres', 1.1, 1.5), w('cuatro.', 1.55, 2), w('Cinco', 2.05, 2.5), w('seis.', 2.55, 3), w('Siete.', 3.05, 3.5)]
  const parts = cutParts(plan, [clip(tight, 4)], { pauses: true, zoom: true, broll: false, maxS: null })
  for (let i = 1; i < parts.length; i++) assert.ok(parts[i].from >= parts[i - 1].to - 1e-9, `${parts[i - 1].to} > ${parts[i].from}`)
})

test('clips without speech share the length the order allows', () => {
  const parts = wholeParts([30, 30, 30], 15)
  assert.equal(partsLength(parts), 15)
  assert.deepEqual(parts, [{ source: 0, from: 0, to: 15 }])
  const two = wholeParts([10, 30, 30], 25)
  assert.deepEqual(two.map((p) => [p.source, p.to]), [[0, 10], [1, 15]])
  assert.equal(partsLength(wholeParts([4, 6], null)), 10)
})
