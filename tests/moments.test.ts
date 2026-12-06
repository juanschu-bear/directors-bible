import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readMoments, snap, phrases, momentCount, transcriptText, HOOK_MAX_S, type Word } from '../lib/moments/shared'
import { momentsPrompt, MOMENTS_SYSTEM } from '../lib/moments/prompt'

const words: Word[] = [
  { w: 'El', t: 0, e: 0.2 }, { w: 'ser', t: 0.3, e: 0.5 }, { w: 'humano', t: 0.6, e: 1.1 }, { w: 'se', t: 1.2, e: 1.4 }, { w: 'queda.', t: 1.5, e: 2.4 },
  { w: 'Culturas', t: 3.5, e: 4.1 }, { w: 'es', t: 4.2, e: 4.3 }, { w: 'lo', t: 4.4, e: 4.5 }, { w: 'más', t: 4.6, e: 4.9 }, { w: 'grave.', t: 5.0, e: 5.9 },
  { w: 'Viven', t: 20, e: 20.5 }, { w: '100%', t: 20.6, e: 21.5 }, { w: 'del', t: 21.6, e: 21.8 }, { w: 'exterior.', t: 21.9, e: 23 },
]
let n = 0
const id = () => `m${++n}`

test('a moment starts and ends on the edges of words, never inside one', () => {
  assert.deepEqual(snap(0.4, 2.0, words, 30), { from: 0.3, to: 2.4 })
  assert.deepEqual(snap(3.2, 5.95, words, 30), { from: 3.5, to: 5.9 })
  // Without words the times stay, held inside the clip.
  assert.deepEqual(snap(-2, 40, [], 30), { from: 0, to: 30 })
})

test('the answer becomes moments: snapped, too short and too long ones dropped, twins merged, in time order', () => {
  const answer = `Hier ist es: ${JSON.stringify({
    summary: 'Worum es geht.', language: 'es',
    moments: [
      { from: 19.8, to: 23.1, kind: 'number', title: '100 % von außen', line: 'Viven 100% del exterior.', strength: 2, why: 'Zahl.' },
      { from: 0, to: 2.5, kind: 'hook', title: 'Gewohnheit', line: 'El ser humano se queda.', strength: 3, why: 'Ohne Anlauf.' },
      { from: 0.2, to: 2.3, kind: 'hook', title: 'Doppelt, schwächer', line: '', strength: 1, why: '' },
      { from: 3.5, to: 4.0, kind: 'punch', title: 'Zu kurz', line: '', strength: 3, why: '' },
      { from: 0, to: 25, kind: 'hook', title: 'Zu lang für einen Einstieg', line: '', strength: 3, why: '' },
      { from: 3.4, to: 6, kind: 'contrast', title: 'Kultur', line: 'Culturas es lo más grave.', strength: 3, why: 'Polarisiert.' },
    ],
  })} Ende.`
  const r = readMoments(answer, words, 30, id)
  assert.equal(r.summary, 'Worum es geht.')
  assert.deepEqual(r.moments.map((m) => m.title), ['Gewohnheit', 'Kultur', '100 % von außen'])
  assert.deepEqual([r.moments[0].from, r.moments[0].to], [0, 2.4])
  assert.deepEqual([r.moments[2].from, r.moments[2].to], [20, 23])
  assert.ok(r.moments.every((m) => m.kind !== 'hook' || m.to - m.from <= HOOK_MAX_S))
})

test('a stronger twin replaces the weaker one it overlaps', () => {
  const r = readMoments(JSON.stringify({ moments: [
    { from: 0, to: 2.4, kind: 'hook', title: 'Schwach', strength: 1 },
    { from: 0.3, to: 2.4, kind: 'hook', title: 'Stark', strength: 3 },
  ] }), words, 30, id)
  assert.equal(r.moments.length, 1)
  assert.equal(r.moments[0].title, 'Stark')
  assert.equal(r.moments[0].strength, 3)
})

test('an unreadable answer is an error, never an empty reading', () => {
  assert.throws(() => readMoments('Keine Momente gefunden.', words, 30), /moments_unreadable/)
  assert.throws(() => readMoments('{"moments":[{"from":0,"to":3,"kind":"joke","title":"x","strength":2}]}', words, 30), /moments_unreadable/)
})

test('words join into phrases where the speaker pauses, and the transcript carries their times', () => {
  assert.deepEqual(phrases(words).map((p) => [p.from, p.to]), [[0, 2.4], [3.5, 5.9], [20, 23]])
  assert.match(transcriptText(words), /^\[0\.0-2\.4\] El ser humano se queda\./)
})

test('a clip card counts all moments and those that can open a clip', () => {
  const m = (kind: 'hook' | 'punch', strength: 1 | 2 | 3) => ({ id: 'x', from: 0, to: 3, kind, title: '', line: '', strength, why: '' })
  assert.deepEqual(momentCount([m('hook', 3), m('punch', 2), m('hook', 1)]), { all: 3, hooks: 2, strong: 1 })
})

test('the brief keeps the platform words and the prompt carries what was measured, in the language of the page', () => {
  assert.match(MOMENTS_SYSTEM, /Extended Expert/)
  assert.match(MOMENTS_SYSTEM, /Never invent spoken words/)
  const p = momentsPrompt({
    lang: 'de', words, frames: [1, 15],
    measures: { duration: 30, width: 1080, height: 1920, hasAudio: true, cuts: [12.5], motion: [2, 0.1, 3], loudness: [-12, -50, -8], silences: [{ from: 2.4, to: 3.5 }], beats: [], tempo: null },
    hooks: [{ line: 'Si tú te quieres mantener pobre', form: 'irony', views: 33100 }],
    voice: [{ name: 'Tempo', value: 'schnell', note: '', avoid: false }, { name: 'Floskeln', value: 'Hallo zusammen', note: '', avoid: true }],
  })
  assert.match(p, /Write title, why and summary in German/)
  assert.match(p, /\(portrait\)/)
  assert.match(p, /Frozen seconds: 1/)
  assert.match(p, /33100 \| irony \| Si tú te quieres mantener pobre/)
  assert.match(p, /avoid Floskeln: Hallo zusammen/)
  assert.doesNotMatch(p, /beats per minute/)
})

test('a long moment keeps its full words from the transcript, cut to a readable length', () => {
  const long: Word[] = Array.from({ length: 300 }, (_, i) => ({ w: `palabra${i}`, t: i * 0.3, e: i * 0.3 + 0.25 }))
  const r = readMoments(JSON.stringify({ summary: 'x', language: 'es', moments: [{ from: 3, to: 60, kind: 'story', title: 'Una historia', line: 'palabra10 palabra11', strength: 3, why: 'w' }] }), long, 90, () => 'a')
  assert.equal(r.moments.length, 1)
  assert.ok(r.moments[0].line.startsWith('palabra10 palabra11 palabra12'))
  assert.ok(r.moments[0].line.length <= 400)
  assert.ok(r.moments[0].line.endsWith('…'))
})

test('text that runs too long is cut instead of losing the whole answer', () => {
  const r = readMoments(JSON.stringify({ summary: 's'.repeat(900), language: 'es', moments: [{ from: 0, to: 5, kind: 'hook', title: 't'.repeat(200), line: '', strength: 2, why: 'w'.repeat(500), board: 'b'.repeat(100) }] }), words, 30, () => 'a')
  assert.equal(r.summary.length, 600)
  assert.equal(r.moments[0].title.length, 90)
  assert.equal(r.moments[0].why.length, 240)
  assert.equal(r.moments[0].board?.length, 60)
})
