import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applySpots, filmToPlan, fixesOf, musicWindows, planStamp, readSpotAnswer, spellWords, spotProblem, type SpotChange, type SpotContext } from '../lib/orders/spots-shared'
import { cutParts, partsLength, sentences, type CutClip, type CutPlan } from '../lib/orders/shared'
import type { Word } from '../lib/moments/shared'

/** 4 sentences of 4 words, 2 seconds each, half a second apart: 0, 2.5, 5 and 7.5. */
const TEXT = ['Hola soy de Onjoko.', 'Esto cambia todo hoy.', 'Nadie lo ve venir.', 'Onjoko te lo muestra.']
const words: Word[] = TEXT.flatMap((s, i) => s.split(' ').map((w, j) => ({ w, t: i * 2.5 + j * 0.5, e: i * 2.5 + j * 0.5 + 0.45 })))
const clips: CutClip[] = [{ duration: 12, words, sentences: sentences(words), video: true }, { duration: 9, words: [], sentences: [], video: true }, { duration: 9, words: [], sentences: [], video: true }]
const pic = (at: number, clip: number, idea: string) => ({ at, kind: 'clip' as const, clip, from: 1, dur: 2, form: 'full' as const, idea, why: '', alts: [{ clip: clip === 1 ? 2 : 1, from: 2 }] })
const plan = (over: Partial<CutPlan> = {}): CutPlan => ({ title: 'Lo que nadie ve', keep: [0, 1, 2, 3].map((s) => ({ clip: 0, s, x: s < 2 ? 0.3 : 0.7 })), zoom: [], broll: [pic(0, 1, 'a'), pic(1, 2, 'b'), pic(3, 1, 'c')], crop: [], ...over })
const ctx = (over: Partial<SpotContext> = {}): SpotContext => ({ people: [0.3, 0.7], music: true, captions: true, speaking: new Set([0]), words: (i) => sentences(words)[i]?.words ?? [], ...over })
const cut = (p: CutPlan, o: { pauses?: boolean; broll?: boolean } = {}) => cutParts(p, clips, { pauses: o.pauses ?? true, zoom: true, broll: o.broll ?? false, maxS: null })
const place = (i: number) => { const s = sentences(words)[i]; return s ? { source: 0, from: s.from, to: s.to } : null }

test('the material reads as 4 sentences', () => assert.deepEqual(clips[0].sentences.map((s) => s.text), TEXT))

test('a sentence taken out does not play, with and without pauses, and comes back exactly as it was', () => {
  for (const pauses of [true, false]) {
    const before = cut(plan(), { pauses }), p = applySpots(plan(), [{ do: 'cut', keep: 1 }], ctx()), after = cut(p, { pauses })
    const inside = (parts: typeof after, t: number) => parts.some((x) => t > x.from && t < x.to)
    assert.ok(inside(before, 3.5) && !inside(after, 3.5), `pauses ${pauses}`)
    assert.ok(inside(after, 1) && inside(after, 6), 'its neighbours still play')
    assert.ok(partsLength(after) < partsLength(before) - 1.5)
    assert.deepEqual(cut(applySpots(p, [{ do: 'back', keep: 1 }], ctx()), { pauses }), before)
  }
})

test('the last sentence cannot be taken out, and nothing is half done', () => {
  const all: SpotChange[] = [0, 1, 2, 3].map((keep) => ({ do: 'cut', keep }))
  const p = plan()
  assert.throws(() => applySpots(p, all, ctx()), /last_sentence/)
  assert.deepEqual(p, plan())
})

test('several pictures go at once, whatever the order of the notes; a change of a picture that goes is dropped', () => {
  const left = (c: SpotChange[]) => applySpots(plan(), c, ctx()).broll.map((b) => b.idea)
  assert.deepEqual(left([{ do: 'pic_out', pic: 0 }, { do: 'pic_out', pic: 1 }]), ['c'])
  assert.deepEqual(left([{ do: 'pic_out', pic: 2 }, { do: 'pic_out', pic: 0 }, { do: 'pic_out', pic: 0 }]), ['b'])
  const p = applySpots(plan(), [{ do: 'pic_out', pic: 0 }, { do: 'pic_form', pic: 0, form: 'split' }, { do: 'pic_form', pic: 2, form: 'circle' }], ctx())
  assert.deepEqual(p.broll.map((b) => [b.idea, b.form]), [['b', 'full'], ['c', 'circle']])
})

test('what this video cannot do is refused before anything changes', () => {
  const why = (c: SpotChange, x: Partial<SpotContext> = {}) => spotProblem(plan(), c, ctx(x))
  assert.equal(why({ do: 'pic_out', pic: 7 }), 'picture_missing')
  assert.equal(why({ do: 'pic_swap', pic: 0, n: 3 }), 'alternative_missing')
  assert.equal(why({ do: 'pic_form', pic: 0, form: 'graphic' }), 'graphic_missing')
  assert.equal(why({ do: 'person', keep: 0, person: 2 }), 'person_missing')
  assert.equal(why({ do: 'music', keep: 0, level: 'down' }, { music: false }), 'no_music')
  assert.equal(why({ do: 'title', text: 'x' }, { captions: false }), 'no_captions')
  assert.equal(why({ do: 'spell', keep: 1, w: 'Onjoko', to: 'ONIOKO', all: false }), 'word_missing')
  assert.equal(why({ do: 'block_out', keep: 0 }), 'block_missing')
  assert.equal(why({ do: 'cut', keep: 9 }), 'sentence_missing')
  assert.equal(why({ do: 'person', keep: 0, person: 1 }), null)
})

test('a word is spelled differently here or everywhere; its time and its full stop stay, and it can go back', () => {
  const spell = (all: boolean) => applySpots(plan(), [{ do: 'spell', keep: 0, w: 'Onjoko', to: 'ONIOKO', all }], ctx())
  const shown = (p: CutPlan) => spellWords(words, fixesOf(p, 0)).map((w) => w.w).join(' ')
  assert.equal(shown(spell(false)), 'Hola soy de ONIOKO. Esto cambia todo hoy. Nadie lo ve venir. Onjoko te lo muestra.')
  assert.equal(shown(spell(true)), 'Hola soy de ONIOKO. Esto cambia todo hoy. Nadie lo ve venir. ONIOKO te lo muestra.')
  assert.deepEqual(spellWords(words, fixesOf(spell(true), 0)).map((w) => [w.t, w.e]), words.map((w) => [w.t, w.e]))
  assert.deepEqual(applySpots(spell(true), [{ do: 'unspell', w: 'Onjoko', to: 'ONIOKO' }], ctx()).keep, plan().keep)
})

test('a corrected word can be corrected again by what the captions show now', () => {
  const shown = (p: CutPlan) => spellWords(words, fixesOf(p, 0)).map((w) => w.w).join(' ')
  const one = applySpots(plan(), [{ do: 'spell', keep: 0, w: 'Onjoko', to: 'Onioco', all: true }], ctx())
  const two = applySpots(one, [{ do: 'spell', keep: 0, w: 'Onioco', to: 'ONIOKO Labs', all: true }], ctx())
  assert.equal(shown(two), 'Hola soy de ONIOKO Labs. Esto cambia todo hoy. Nadie lo ve venir. ONIOKO Labs te lo muestra.')
  assert.deepEqual(two.keep[0].fix, [{ w: 'Onjoko', to: 'ONIOKO Labs' }])
  assert.equal(shown(applySpots(two, [{ do: 'spell', keep: 3, w: 'onioko labs', to: 'Eso', all: false }], ctx())), 'Hola soy de ONIOKO Labs. Esto cambia todo hoy. Nadie lo ve venir. Eso te lo muestra.')
  assert.equal(spotProblem(one, { do: 'spell', keep: 0, w: 'Onjoko', to: 'x', all: false }, ctx()), 'word_missing', 'the old spelling is not in the captions any more')
  assert.deepEqual(applySpots(one, [{ do: 'spell', keep: 0, w: 'Onioco', to: 'Onjoko', all: true }], ctx()).keep, plan().keep, 'spelled as heard again, nothing is left')
})

test('a new correction never pushes out an earlier one, in any sentence it reaches', () => {
  const full = plan(); full.keep[3] = { ...full.keep[3], fix: Array.from({ length: 8 }, (_, i) => ({ w: `x${i}`, to: `y${i}` })) }
  assert.equal(spotProblem(full, { do: 'spell', keep: 0, w: 'Onjoko', to: 'ONIOKO', all: true }, ctx()), 'too_many_words')
  assert.equal(spotProblem(full, { do: 'spell', keep: 0, w: 'Onjoko', to: 'ONIOKO', all: false }, ctx()), null)
  assert.equal(spotProblem(full, { do: 'spell', keep: 1, w: 'cambia', to: 'cambió', all: true }, ctx()), null, 'a full sentence the word is not in does not matter')
})

test('1 word can become 2 and 2 words 1, inside the same time', () => {
  const two = spellWords(words, [{ s: 1, fix: [{ w: 'cambia', to: 'lo cambia' }] }]).slice(4, 9)
  assert.deepEqual(two.map((w) => w.w), ['Esto', 'lo', 'cambia', 'todo', 'hoy.'])
  assert.ok(two[1].t === 3 && two[2].e === 3.45 && Math.abs(two[1].e - two[2].t) < 1e-9)
  const one = spellWords(words, [{ s: 2, fix: [{ w: 'lo ve', to: 'sabe' }] }]).slice(8, 11)
  assert.deepEqual(one, [words[8], { w: 'sabe', t: words[9].t, e: words[10].e }, words[11]])
})

test('the music changes over its sentences only, as they play in the cut; neighbours are 1 window', () => {
  const p = applySpots(plan(), [{ do: 'music', keep: 1, level: 'down' }, { do: 'music', keep: 2, level: 'down' }, { do: 'music', keep: 3, level: 'off' }], ctx())
  const w = musicWindows(cut(p), p.keep, place)
  assert.deepEqual(w.map((x) => x.gain), [0.4, 0])
  assert.ok(w[0].from > 1.9 && w[0].from < 2.4 && w[0].to > w[0].from + 3.5 && w[1].from > w[0].to)
  // A sentence taken out carries its window away with it; what follows moves up.
  const q = applySpots(p, [{ do: 'cut', keep: 1 }], ctx()), v = musicWindows(cut(q), q.keep, place)
  assert.ok(Math.abs(v[0].from - w[0].from) < 0.2 && v[0].to < w[0].to - 1.5)
  const back = applySpots(p, [1, 2, 3].map((keep): SpotChange => ({ do: 'music', keep, level: 'normal' })), ctx())
  assert.deepEqual(back.keep, plan().keep)
})

test('a title changed by hand remembers the one the director wrote', () => {
  const p = applySpots(applySpots(plan(), [{ do: 'title', text: 'Neu' }], ctx()), [{ do: 'title', text: '' }], ctx())
  assert.deepEqual([p.title, p.title0], ['', 'Lo que nadie ve'])
})

test('notes are about the film the user sees, also while a change waits for its cut', () => {
  const film = cut(plan()), p = applySpots(plan(), [{ do: 'cut', keep: 0 }], ctx()), now = cut(p), clipOf = (i: number) => p.keep[i]?.clip
  assert.equal(filmToPlan(5, film, film, clipOf), 5)
  const first = film[0].to - film[0].from
  assert.ok(Math.abs(filmToPlan(5, film, now, clipOf) - (5 - first)) < 0.02)
  assert.equal(filmToPlan(0.5, film, now, clipOf), 0.5, 'what no longer plays stays where it was')
})

test('the answer of the model: broken and impossible changes fall out, every note gets its answer', () => {
  const got = readSpotAnswer({ notes: [
    { n: 1, changes: [{ do: 'pic_out', pic: 1 }, { do: 'pic_out', pic: 12 }, { do: 'explode' }], cannot: null },
    { n: 0, changes: [], cannot: ' Andere Schrift geht hier nicht. ' },
  ] }, 3, plan(), ctx())
  assert.deepEqual(got[0], { changes: [], cannot: 'Andere Schrift geht hier nicht.', lost: false })
  assert.deepEqual(got[1], { changes: [{ do: 'pic_out', pic: 1 }], cannot: null, lost: true })
  assert.deepEqual(got[2], { changes: [], cannot: null, lost: false })
  assert.throws(() => readSpotAnswer({ no: 1 }, 1, plan(), ctx()))
})

test('the stamp of a plan changes with everything a note can point at', () => {
  const base = planStamp(plan())
  assert.equal(planStamp(plan()), base)
  for (const c of [{ do: 'pic_out', pic: 0 }, { do: 'cut', keep: 1 }, { do: 'music', keep: 1, level: 'up' }, { do: 'title', text: 'x' }] as SpotChange[]) assert.notEqual(planStamp(applySpots(plan(), [c], ctx())), base)
})
