import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAss, CAPTION_STYLES } from '../lib/series/captions'
import { cleanTitle, readLength, cutParts, fitFor, fitSpec, frameAt, lengthsOf, maxVideosFor, MAX_OUTPUTS, outputsOf, partsLength, sentences, shorterPlan, toSpec, understoodSchema, videoCount, wholeParts, pictureSchema, type CutClip, type CutPlan } from '../lib/orders/shared'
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
  const plan: CutPlan = { title: '', keep: [{ clip: 0, s: 3 }], zoom: [], broll: [pictureSchema.parse({ at: 0, clip: 1, from: 2, dur: 1 }), pictureSchema.parse({ at: 0, clip: 0, from: 0, dur: 1 })], crop: [] }
  const parts = cutParts(plan, [clip(words), clip([], 10)], { pauses: true, zoom: false, broll: true, maxS: null })
  assert.equal(parts.length, 3)
  assert.deepEqual(parts[1].cover, { source: 1, from: 2, form: 'full' })
  assert.equal(parts[1].pic, 0)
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

test('every version gets a clear name', () => {
  const spec = toSpec(understoodSchema.parse({ formats: ['9:16', '16:9'], captions: ['glow', 'quote'] }), { musicIds: [], clips: 2 })
  const outs = outputsOf(spec, ['Gespräch im Studio', 'Konzert'], 'de', { glow: 'Leuchtwort', quote: 'Zitat' })
  assert.equal(outs.length, 8)
  assert.equal(outs[0].title, 'Gespräch im Studio, Hoch 9:16, Leuchtwort')
  assert.equal(outputsOf({ ...spec, group: 'together' }, ['A', 'B'], 'es', {})[0].title, 'A y más, Vertical 9:16, glow')
  assert.equal(outputsOf({ ...spec, formats: ['9:16', '16:9', '1:1'], captions: ['glow', 'quote', 'pop'] }, ['A', 'B'], 'en').length, 18)
  assert.equal(outputsOf({ ...spec, videos: 2, formats: ['9:16', '16:9', '1:1'], captions: ['glow', 'quote', 'pop'] }, ['A', 'B'], 'en').length, 36)
})

test('4 videos in 2 formats are 4 different videos and 8 files, with the number in the name', () => {
  const spec = toSpec(understoodSchema.parse({ videos: 4, formats: ['9:16', '16:9'], captions: ['glow'] }), { musicIds: [], clips: 1 })
  assert.equal(spec.videos, 4)
  const outs = outputsOf(spec, ['Gespräch im Studio'], 'de')
  assert.equal(outs.length, 8)
  assert.equal(videoCount(spec, 1), 4)
  assert.deepEqual(outs.slice(0, 3).map((o) => o.title), ['Gespräch im Studio, Video 1, Hoch 9:16', 'Gespräch im Studio, Video 1, Quer 16:9', 'Gespräch im Studio, Video 2, Hoch 9:16'])
  assert.equal(new Set(outs.map((o) => o.key)).size, 8)
  // Every clip on its own: the number counts per clip.
  const each = { ...spec, videos: 2, formats: ['9:16'] as const }
  assert.equal(videoCount({ ...each, formats: ['9:16'] }, 3), 6)
  // 1 video keeps the name without a number; a wish without a number is 1 video; nonsense is held in bounds.
  assert.equal(outputsOf({ ...spec, videos: 1 }, ['A'], 'en')[0].title, 'A, Vertical 9:16')
  assert.equal(toSpec(understoodSchema.parse({}), { musicIds: [], clips: 1 }).videos, 1)
  assert.equal(toSpec(understoodSchema.parse({ videos: 99 }), { musicIds: [], clips: 1 }).videos, 12)
})

test('several videos from material without speech each show their own window', () => {
  const a = wholeParts([60], null, 0, 3), b = wholeParts([60], null, 1, 3), c = wholeParts([60], 15, 2, 3)
  assert.deepEqual(a, [{ source: 0, from: 0, to: 20 }])
  assert.deepEqual(b, [{ source: 0, from: 20, to: 40 }])
  assert.deepEqual(c, [{ source: 0, from: 40, to: 55 }])
  // Across 2 clips the window runs over the seam.
  assert.deepEqual(wholeParts([10, 10], null, 1, 2), [{ source: 1, from: 0, to: 10 }])
  assert.deepEqual(wholeParts([10, 10], null, 0, 4).concat(wholeParts([10, 10], null, 1, 4)).map((p) => [p.source, p.from, p.to]), [[0, 0, 5], [0, 5, 10]])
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

test('every piece finds the picture of its moment', () => {
  const frames = { c1: [{ t: 0.5, path: 'a' }, { t: 4, path: 'b' }, { t: 9, path: 'c' }] }
  assert.equal(frameAt(frames, 'c1', 0), 'a')
  assert.equal(frameAt(frames, 'c1', 3.8), 'b')
  assert.equal(frameAt(frames, 'c1', 8), 'b')
  assert.equal(frameAt(frames, 'c1', 30), 'c')
  assert.equal(frameAt(frames, 'nope', 2), null)
})

test('a vertical clip in a landscape version keeps the whole picture instead of a zoomed band', () => {
  const tall = { width: 1080, height: 1920 }, wide = { width: 1920, height: 1080 }
  assert.deepEqual(fitFor(tall, wide), { fit: 'frame', x: 0.5 })
  assert.deepEqual(fitFor(tall, wide, { mode: 'cover', x: 0.3 }), { fit: 'frame', x: 0.5 })
  // Same shape: fills the frame.
  assert.deepEqual(fitFor(tall, { width: 1080, height: 1920 }), { fit: 'cover', x: 0.5 })
  // Narrower: the director's framing.
  assert.deepEqual(fitFor(wide, { width: 1080, height: 1920 }, { mode: 'cover', x: 0.7 }), { fit: 'cover', x: 0.7 })
  assert.deepEqual(fitFor(wide, { width: 1080, height: 1080 }, { mode: 'frame', x: 0.5 }), { fit: 'frame', x: 0.5 })
  assert.deepEqual(fitFor(wide, { width: 1080, height: 1920 }), { fit: 'cover', x: 0.5 })
})

test('5 videos in 2 lengths, 2 formats and 3 styles are 60 files, each with its own name', () => {
  const spec = toSpec(understoodSchema.parse({ videos: 5, lengths: [30, 60], formats: ['9:16', '16:9'], captions: ['glow', 'quote', 'pop'] }), { musicIds: [], clips: 1 })
  assert.deepEqual(lengthsOf(spec), [60, 30])
  assert.equal(spec.length, 60)
  const outs = outputsOf(spec, ['Interview'], 'de', { glow: 'Leuchtwort', quote: 'Zitat', pop: 'Pop' })
  assert.equal(outs.length, 60)
  assert.equal(new Set(outs.map((o) => o.key)).size, 60)
  assert.equal(outs[0].title, 'Interview, Video 1, 60 s, Hoch 9:16, Leuchtwort')
  assert.equal(outs[6].title, 'Interview, Video 1, 30 s, Hoch 9:16, Leuchtwort')
  assert.equal(outs[12].length, 60)
})

test('lengths come longest first, 1 length stays the old single length', () => {
  const spec = toSpec(understoodSchema.parse({ lengths: [30, 'full', 60, 30] }), { musicIds: [], clips: 1 })
  assert.deepEqual(spec.lengths, ['full', 60, 30])
  assert.equal(spec.length, 'full')
  const one = toSpec(understoodSchema.parse({ length: 45 }), { musicIds: [], clips: 1 })
  assert.equal(one.lengths, undefined)
  assert.deepEqual(lengthsOf(one), [45])
  // A series has 1 length only.
  assert.equal(toSpec(understoodSchema.parse({ target: 'series', lengths: [30, 60] }), { musicIds: [], clips: 1 }).lengths, undefined)
})

test('an order never makes more than 120 files: the videos follow down', () => {
  const big = toSpec(understoodSchema.parse({ videos: 12, lengths: ['full', 60, 30, 15], formats: ['9:16', '16:9', '1:1'], captions: ['glow', 'quote', 'pop'] }), { musicIds: [], clips: 1 })
  assert.equal(big.videos, 3)
  assert.equal(maxVideosFor(big, 1), 3)
  assert.equal(outputsOf(big, ['A'], 'en').length, 108)
  assert.equal(fitSpec({ ...big, videos: 12 }, 1).videos, 3)
  // 12 videos in 1 format, 1 style and 1 length still fit.
  const plain = toSpec(understoodSchema.parse({ videos: 12 }), { musicIds: [], clips: 1 })
  assert.equal(plain.videos, 12)
  // Many clips each on their own: even then the list stops at the limit.
  assert.ok(outputsOf({ ...big, videos: 1 }, Array.from({ length: 12 }, (_, i) => `C${i}`), 'en').length <= MAX_OUTPUTS)
})

test('a shorter length keeps the opening and the highest ranked sentences, in the order of the long version', () => {
  const ws: Word[] = []
  // 8 sentences of 2 s each with a pause between them.
  for (let k = 0; k < 8; k++) ws.push(w(`Satz${k}`, k * 3, k * 3 + 1), w('ende.', k * 3 + 1, k * 3 + 2))
  const c = clip(ws, 26)
  assert.equal(c.sentences.length, 8)
  const long: CutPlan = { title: 'T', keep: [0, 1, 2, 3, 4, 5, 6, 7].map((s) => ({ clip: 0, s })), zoom: [3, 6], broll: [pictureSchema.parse({ at: 5, clip: 1, from: 1, dur: 2 }), pictureSchema.parse({ at: 2, clip: 1, from: 4, dur: 2 })], crop: [], rank: [5, 2, 7, 0, 1, 3, 4, 6] }
  const opts = { pauses: true, zoom: true, broll: true }
  const short = shorterPlan(long, [c], 7, opts)
  // 2.25 s per sentence: the opening plus sentences 5 and 2 fit into 7 s, sentence 7 would not.
  assert.deepEqual(short.keep.map((k) => k.s), [0, 2, 5])
  assert.deepEqual(short.zoom, [])
  assert.deepEqual(short.broll.map((b) => [b.at, b.from]), [[2, 1], [1, 4]])
  assert.equal(short.title, 'T')
  const parts = cutParts(short, [c, clip([], 10)], { pauses: true, zoom: true, broll: true, maxS: 7 })
  assert.ok(partsLength(parts) <= 7)
  // Without a ranking the earliest sentences fill the time.
  assert.deepEqual(shorterPlan({ ...long, rank: undefined }, [c], 5, opts).keep.map((k) => k.s), [0, 1])
})

test('with pauses kept, a shorter version is measured with its gaps and never loses its story', () => {
  // 7 sentences of 1.8 s with 0.6 s between them: kept together they run longer than the sum of the sentences.
  const ws: Word[] = []
  for (let k = 0; k < 7; k++) ws.push(w(`Satz${k}`, k * 2.4, k * 2.4 + 0.9), w('fin.', k * 2.4 + 0.9, k * 2.4 + 1.8))
  const c = clip(ws, 18)
  const long: CutPlan = { title: '', keep: [0, 1, 2, 3, 4, 5, 6].map((s) => ({ clip: 0, s })), zoom: [], broll: [], crop: [], rank: [0, 1, 2, 3, 4, 5, 6] }
  const opts = { pauses: false, zoom: false, broll: false }
  const short = shorterPlan(long, [c], 15, opts)
  const parts = cutParts(short, [c], { ...opts, maxS: 15 })
  assert.ok(short.keep.length < 7)
  assert.equal(short.keep[0].s, 0)
  assert.ok(parts.length > 0 && partsLength(parts) <= 15)
  assert.equal(partsLength(parts), partsLength(cutParts(short, [c], { ...opts, maxS: null })))
})

test('lengths are understood however the model writes them', () => {
  assert.deepEqual([60, '60', '60 s', '30 Sekunden', '1 min', 'full', 'Ganzes Video', 'kurz', null].map(readLength), [60, 60, 60, 30, 60, 'full', 'full', null, null])
  const spec = toSpec(understoodSchema.parse({ length: 'full', lengths: ['60 s', '30 s'] }), { musicIds: [], clips: 1 })
  assert.deepEqual(lengthsOf(spec), [60, 30])
  assert.equal(toSpec(understoodSchema.parse({ length: '45' }), { musicIds: [], clips: 1 }).length, 45)
})

test('a wish on a video of the director takes the clips somebody speaks in, without found footage', async () => {
  const { speakersOf } = await import('../lib/orders/wish')
  // Clip b speaks twice, clip a once, the picture clip p and the found clip x: are never spoken in.
  assert.deepEqual(speakersOf({ sources: ['a', 'b', 'p'], cut: { all: ['a', 'b', 'p', 'x:1'], plan: { keep: [{ clip: 1 }, { clip: 0 }, { clip: 1 }, { clip: 3 }] } } }), ['b', 'a'])
  // A video without a cut plan: its own clips, in their order.
  assert.deepEqual(speakersOf({ sources: ['a', 'x:9', 'b', 'a'] }), ['a', 'b'])
  // A video of a series names its clips in its own parts; a plan without parts names none.
  const { partClips } = await import('../lib/orders/wish')
  assert.deepEqual(partClips({ series: 's', item: 0, parts: [{ clipId: 'b', from: 1, to: 4 }, { clipId: 'a', from: 0, to: 2 }, { clipId: 'b', from: 9, to: 12 }] }), ['b', 'a'])
  assert.deepEqual(partClips({ order: 'o' }), [])
  assert.deepEqual(partClips(null), [])
})

test('a wish on a finished video changes only what it names: format, length and captions stay as the video has them', async () => {
  const { keepVideo } = await import('../lib/orders/shared')
  const { understandPrompt } = await import('../lib/orders/prompt')
  const from = { title: 'C9328, Video 5, 30 s, Quer 16:9', format: '16:9' as const, duration: 26, length: 30 as const, style: 'glow' as const }
  // "Mach es kürzer, 20 Sekunden" under a landscape video: the model wrote 9:16 and another style without being asked.
  const said = toSpec(understoodSchema.parse({ target: 'cut', formats: ['9:16'], length: 20, captions: ['board'], asked: { length: true } }), { musicIds: [], clips: 1 })
  const kept = keepVideo(said, understoodSchema.parse({ asked: { length: true } }).asked, from, 1)
  assert.deepEqual(kept.back, ['formats', 'captions'])
  assert.deepEqual(kept.spec.formats, ['16:9'])
  assert.equal(kept.spec.length, 20)
  assert.deepEqual(kept.spec.captions, ['glow'])
  // "Mach dieses Video auch im Hochformat": the wish names the format, so the new one stands.
  const tall = toSpec(understoodSchema.parse({ target: 'cut', formats: ['9:16'], length: 30, captions: ['glow'], asked: { formats: true } }), { musicIds: [], clips: 1 })
  assert.deepEqual(keepVideo(tall, { formats: true, length: false, captions: false }, from, 1), { spec: tall, back: [] })
  // A video without captions keeps none; an older upload says nothing about length and style, so only its format is kept.
  assert.deepEqual(keepVideo(said, { formats: false, length: true, captions: false }, { ...from, style: null }, 1).spec.captions, [])
  const old = keepVideo(said, { formats: false, length: false, captions: false }, { title: 'x', format: '16:9', duration: 40 }, 1)
  assert.deepEqual(old.back, ['formats'])
  // The model is told which video the wish is about, and nothing about it without one.
  const base = { lang: 'de' as const, wish: 'kürzer', clips: [{ name: 'C9328', duration: 300, width: 1920, height: 1080, summary: '', speech: true }], music: [], styleNames: {} }
  assert.match(understandPrompt({ ...base, from }), /The finished video: "C9328, Video 5, 30 s, Quer 16:9", format 16:9, 26 s, length 30, captions glow\./)
  assert.doesNotMatch(understandPrompt(base), /The finished video/)
})
