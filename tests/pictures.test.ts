import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cutParts, cutPlanSchema, fittingPictures, pictureSchema, shorterPlan, steadyFraming, type CutClip, type CutPlan } from '../lib/orders/shared'
import { applyChange, applyKeepChange, clearUnderTitle, gapPrompt, graphicsAndSounds, peopleOf, personAt, pickFile, sentencesToPicture, beatSpans, behindWindows, behindRoles, blockMain, plainWord, shownWord } from '../lib/orders/pictures'
import { anglePrice, anglePrompt, angleQuote, angleSpan, partsWithAngle } from '../lib/orders/angle-plan'
import { angleScript, syncCode } from '../lib/orders/angle-script'
import { countable, graphicsAss, quoted } from '../lib/orders/graphics'
import { orderRenderScript } from '../lib/orders/render-script'
import type { CutPart } from '../lib/orders/shared'
import type { Word } from '../lib/moments/shared'

// 4 sentences of 3 words, each about 3 seconds long, 1 second apart.
const words: Word[] = Array.from({ length: 4 }, (_, s) => [0, 1, 2].map((k) => ({ w: k === 2 ? 'fin.' : `w${s}${k}`, t: s * 4 + k, e: s * 4 + k + 0.9 }))).flat()
const clip = (w: Word[], duration = 16): CutClip => ({ duration, words: w, sentences: [], video: true })
const withSentences = (c: CutClip): CutClip => {
  const out: CutClip['sentences'] = []
  for (let s = 0; s < 4; s++) { const ws = c.words.slice(s * 3, s * 3 + 3); if (ws.length) out.push({ from: ws[0].t, to: ws.at(-1)!.e, text: ws.map((x) => x.w).join(' '), words: ws }) }
  return { ...c, sentences: out }
}
const speaking = withSentences(clip(words))
const plan = (broll: unknown[]): CutPlan => ({ title: '', keep: [0, 1, 2, 3].map((s) => ({ clip: 0, s })), zoom: [], broll: broll.map((b) => pictureSchema.parse(b)), crop: [] })

test('a graphic lies over the speaker without footage, with the speaker in a circle', () => {
  const parts = cutParts(plan([{ at: 1, kind: 'graphic', dur: 2, graphic: { type: 'number', text: '$2.000.000', sub: 'inversionista' } }]), [speaking], { pauses: false, zoom: false, broll: true, maxS: null })
  const g = parts.find((p) => p.graphic)
  assert.ok(g)
  assert.equal(g!.graphic!.text, '$2.000.000')
  assert.equal(g!.graphic!.circle, true)
  assert.equal(g!.cover, undefined)
  assert.equal(g!.pic, 0)
})

test('another moment of the speaking clip only covers when it is far from what is said', () => {
  const near = cutParts(plan([{ at: 1, kind: 'same', clip: 0, from: 4.5, dur: 2, form: 'split' }]), [speaking], { pauses: false, zoom: false, broll: true, maxS: null })
  assert.ok(near.every((p) => !p.cover))
  const far = cutParts(plan([{ at: 1, kind: 'same', clip: 0, from: 13, dur: 2, form: 'split', x: 0.2 }]), [speaking], { pauses: false, zoom: false, broll: true, maxS: null })
  const c = far.find((p) => p.cover)
  assert.deepEqual(c?.cover, { source: 0, from: 13, form: 'split', x: 0.2 })
})

test('a search that found nothing shows its graphic, one without a graphic stays the speaker', () => {
  const withGraphic = cutParts(plan([{ at: 2, kind: 'gap', dur: 2, graphic: { type: 'quote', text: 'una semana', sub: '' } }]), [speaking], { pauses: false, zoom: false, broll: true, maxS: null })
  assert.ok(withGraphic.some((p) => p.graphic?.type === 'quote'))
  const bare = cutParts(plan([{ at: 2, kind: 'gap', dur: 2 }]), [speaking], { pauses: false, zoom: false, broll: true, maxS: null })
  assert.ok(bare.every((p) => !p.graphic && !p.cover))
})

test('old plans without the new picture fields still read', () => {
  const read = cutPlanSchema.parse({ title: '', keep: [{ clip: 0, s: 0 }], broll: [{ at: 0, clip: 1, from: 2, dur: 3 }], crop: [] })
  assert.equal(read.broll[0].kind, 'clip')
  assert.equal(read.broll[0].form, 'full')
  assert.deepEqual(read.broll[0].alts, [])
})

test('a shorter version keeps the sections at the sentences it still has', () => {
  const p: CutPlan = { ...plan([]), story: { about: 'x', beats: [{ name: 'A', at: 0 }, { name: 'B', at: 2 }, { name: 'C', at: 3 }] }, rank: [0, 3, 1, 2] }
  const short = shorterPlan(p, [speaking], 7, { pauses: false, zoom: false, broll: false })
  assert.deepEqual(short.keep, [{ clip: 0, s: 0 }, { clip: 0, s: 3 }])
  assert.deepEqual(short.story?.beats, [{ name: 'A', at: 0 }, { name: 'B', at: 1 }])
})

test('swapping a picture keeps the old one as an alternative; a graphic and taking it out work too', () => {
  const p = plan([{ at: 1, kind: 'clip', clip: 1, from: 2, dur: 3, alts: [{ clip: 2, from: 5 }], graphic: { type: 'card', text: 'Extended Expert', sub: '' } }])
  const swapped = applyChange(p, 0, { kind: 'alt', n: 0 }, new Set([0]))
  assert.equal(swapped.broll[0].clip, 2)
  assert.equal(swapped.broll[0].from, 5)
  assert.deepEqual(swapped.broll[0].alts, [{ clip: 1, from: 2 }])
  const back = applyChange(swapped, 0, { kind: 'alt', n: 0 }, new Set([0]))
  assert.equal(back.broll[0].clip, 1)
  const graphic = applyChange(p, 0, { kind: 'graphic' }, new Set([0]))
  assert.equal(graphic.broll[0].kind, 'graphic')
  assert.equal(graphic.broll[0].form, 'graphic')
  const split = applyChange(p, 0, { kind: 'form', form: 'split' }, new Set([0]))
  assert.equal(split.broll[0].form, 'split')
  assert.equal(applyChange(p, 0, { kind: 'remove' }, new Set([0])).broll.length, 0)
  const own = applyChange(plan([{ at: 1, kind: 'clip', clip: 1, from: 2, dur: 3, alts: [{ clip: 0, from: 13 }] }]), 0, { kind: 'alt', n: 0 }, new Set([0]))
  assert.equal(own.broll[0].kind, 'same')
})

test('every picture gets a whoosh, every graphic a hit, never 2 sounds within a second', () => {
  const { items, sfx } = graphicsAndSounds([
    { source: 0, from: 0, to: 2 },
    { source: 0, from: 2, to: 4, cover: { source: 1, from: 0 } },
    { source: 0, from: 4, to: 4.5 },
    { source: 0, from: 4.5, to: 7, graphic: { type: 'number', text: '7 días', sub: '', circle: true } },
  ])
  assert.deepEqual(sfx, [{ t: 1.7, kind: 'whoosh' }, { t: 4.5, kind: 'hit' }])
  assert.deepEqual(items.map((x) => [x.at, x.dur]), [[4.5, 2.5]])
})

test('numbers count up in their own way of writing them', () => {
  assert.deepEqual(countable('$2.000.000'), { prefix: '$', value: 2000000, sep: '.', suffix: '' })
  assert.deepEqual(countable('7 días'), { prefix: '', value: 7, sep: '', suffix: ' días' })
  assert.equal(countable('una semana'), null)
  const ass = graphicsAss({ width: 1080, height: 1920, items: [{ at: 1, dur: 2.5, g: { type: 'number', text: '$2.000.000', sub: 'el inversionista' } }] })
  assert.match(ass, /PlayResY: 1920/)
  assert.match(ass, /\$1.000.000|\$933.333/)
  assert.match(ass, /\}\$2\.000\.000$/m)
  assert.match(ass, /EL INVERSIONISTA/)
  assert.equal(graphicsAss({ width: 1080, height: 1920, items: [] }), '')
})

test('a quote gets 1 pair of marks of its language and long cards break into lines', () => {
  assert.equal(quoted('«Actúa como el inversionista»'), '“Actúa como el inversionista”')
  assert.equal(quoted('Ich übe das Gespräch vorher'), '„Ich übe das Gespräch vorher“')
  assert.equal(quoted('Practice it before'), '“Practice it before”')
  const ass = graphicsAss({ width: 1080, height: 1920, items: [{ at: 1, dur: 3, g: { type: 'quote', text: 'Actúa como el inversionista', sub: 'una semana' } }, { at: 5, dur: 3, g: { type: 'card', text: 'Dónde se quebró tu confianza', sub: 'Tu reporte' } }] })
  assert.match(ass, /}“Actúa como el\\Ninversionista”$/m)
  assert.match(ass, /}Dónde se quebró tu\\Nconfianza$/m)
})

test('under the title board a graphic plays without the circle and a circle picture fills the frame', () => {
  const g = { type: 'number' as const, text: '$2.000.000', sub: '', circle: true }
  const parts: CutPart[] = [
    { source: 0, from: 10, to: 10.4 },
    { source: 0, from: 10.4, to: 12.5, graphic: g },
    { source: 0, from: 12.5, to: 14, cover: { source: 1, from: 3, form: 'circle' } },
    { source: 0, from: 14, to: 17, graphic: g },
  ]
  const out = clearUnderTitle(parts)
  assert.equal(out[1].graphic?.circle, false)
  assert.equal(out[2].cover?.form, 'full')
  assert.equal(out[3].graphic?.circle, true)
  assert.equal(parts[1].graphic?.circle, true)
})

test('the framing follows the speaker without jitter and waits on the first one found', () => {
  const list = [{ clip: 0, x: null }, { clip: 0, x: 0.2 }, { clip: 0, x: 0.24 }, { clip: 0, x: 0.6 }, { clip: 0, x: null }, { clip: 1, x: null }]
  assert.deepEqual(steadyFraming(list, () => 0.5), [0.2, 0.2, 0.2, 0.6, 0.6, 0.5])
})

test('a change of speaker is a cut of its own, the same speaker stays 1 stretch', () => {
  const p: CutPlan = { ...plan([]), keep: [{ clip: 0, s: 0, x: 0.2 }, { clip: 0, s: 1, x: 0.2 }, { clip: 0, s: 2, x: 0.6 }] }
  const parts = cutParts(p, [speaking], { pauses: false, zoom: false, broll: false, maxS: null })
  assert.deepEqual(parts.map((x) => x.x), [0.2, 0.6])
  assert.equal(parts[0].to, parts[1].from)
  assert.ok(orderRenderScript.includes("look(part.source,part.zoom,part.x,part.fit)"))
})

test('the copied clip is the smallest mp4 with a short side of at least 720', () => {
  const f = (w: number, h: number) => ({ file_type: 'video/mp4', width: w, height: h, link: `https://x.test/${w}x${h}.mp4`, quality: 'hd' })
  assert.equal(pickFile({ video_files: [f(2160, 3840), f(720, 1280), f(1080, 1920), f(360, 640)] })?.width, 720)
  assert.equal(pickFile({ video_files: [f(360, 640), f(540, 960)] })?.width, 540)
  assert.equal(pickFile({ video_files: [] }), null)
})

test('a gap is generated from 1 description without text in the picture', () => {
  const p = gapPrompt(pictureSchema.parse({ at: 0, kind: 'gap', query: 'week of negotiation timelapse', idea: 'Eine Woche Verhandeln im Zeitraffer.' }), true)
  assert.match(p, /^week of negotiation timelapse\. Eine Woche/)
  assert.match(p, /vertical framing, no text, no logos/)
})

test('the render script starts after the look code instead of being swallowed by it', () => {
  assert.match(orderRenderScript, /\n;\(async\(\)=>\{/)
  assert.ok(orderRenderScript.includes('function makeCube('))
  assert.ok(!orderRenderScript.includes('${'))
  // Voices are brought to 1 level and the music is measured, so a guest without a microphone isn't buried under it.
  assert.ok(orderRenderScript.includes("lift='volume='"))
  assert.ok(orderRenderScript.includes("volume='+mdb.toFixed(1)+'dB"))
})

test('a sentence can be framed on another person, the whole room, closer, and its angle switched and moved against the voice', () => {
  const p: CutPlan = { ...plan([]), keep: [{ clip: 0, s: 0, x: 0.2, u: true }, { clip: 0, s: 1, x: 0.6, angle: { clip: 1, from: 3.6, lag: 0.13 } }] }
  assert.deepEqual(applyKeepChange(p, 0, { kind: 'person', x: 0.61234 }).keep[0], { clip: 0, s: 0, x: 0.612, d: { x: 0.2 } })
  const room = applyKeepChange(p, 0, { kind: 'room' })
  assert.equal(room.keep[0].room, true)
  // What the director chose stays from the first change by hand on.
  assert.deepEqual(applyKeepChange(room, 0, { kind: 'zoom', z: 2 }).keep[0], { clip: 0, s: 0, x: 0.2, u: true, z: 2, d: { x: 0.2 } })
  const off = applyKeepChange(p, 1, { kind: 'angle', on: false })
  assert.equal(off.keep[1].angle?.off, true)
  assert.deepEqual(applyKeepChange(off, 1, { kind: 'angle', on: true }).keep[1].angle, { clip: 1, from: 3.6, lag: 0.13 })
  assert.equal(applyKeepChange(p, 1, { kind: 'lips', dir: 'late' }).keep[1].angle?.lag, 0.17)
  assert.equal(applyKeepChange(p, 1, { kind: 'lips', dir: 'early' }).keep[1].angle?.lag, 0.09)
  assert.throws(() => applyKeepChange(p, 0, { kind: 'lips', dir: 'late' }), /angle_missing/)
  assert.throws(() => applyKeepChange(p, 5, { kind: 'room' }), /sentence_missing/)
  assert.equal(p.keep[0].u, true)
})

test('each sentence keeps how close it is framed, the whole room shows the whole picture without moving in', () => {
  const p: CutPlan = { ...plan([]), keep: [{ clip: 0, s: 0, x: 0.2 }, { clip: 0, s: 1, x: 0.2, z: 2 }, { clip: 0, s: 2, x: 0.2, room: true, z: 2 }, { clip: 0, s: 3, x: 0.2, z: 1 }], zoom: [3] }
  const parts = cutParts(p, [speaking], { pauses: false, zoom: true, broll: false, maxS: null })
  assert.deepEqual(parts.map((x) => [x.zoom ?? 1, x.fit ?? '']), [[1, ''], [2, ''], [1, 'frame'], [1, '']])
})

test('a generated angle lies over its sentence, shifted by its lag, and the original comes back when it is switched off', () => {
  // Without an angle, sentences that follow each other run as 1 stretch; the stretch of the angle is measured on the cut that has it.
  const o = { pauses: false, zoom: false, broll: false, maxS: null }
  assert.equal(cutParts(plan([]), [speaking], o).filter((x) => x.keep === 1).length, 0)
  const span = angleSpan(partsWithAngle(plan([]), [speaking], 1, o), 1, 16)!
  assert.deepEqual(span, { from: 2.65, seconds: 5 })
  const angleClip: CutClip = { duration: span.seconds, words: [], sentences: [], video: true }
  const keep = [{ clip: 0, s: 0 }, { clip: 0, s: 1, angle: { clip: 1, from: span.from, lag: 0.13 } }, { clip: 0, s: 2 }]
  const parts = cutParts({ ...plan([]), keep }, [speaking, angleClip], o)
  const a = parts.find((x) => x.keep === 1)!
  assert.equal(a.cover?.source, 1)
  assert.equal(a.cover?.form, 'full')
  assert.equal(a.cover?.from, Math.round((a.from - span.from + 0.13) * 1000) / 1000)
  // The sentence with the angle is its own stretch: its neighbours don't run into it.
  assert.equal(parts.filter((x) => x.keep === 1).length, 1)
  const off = cutParts({ ...plan([]), keep: keep.map((k) => (k.angle ? { ...k, angle: { ...k.angle, off: true } } : k)) }, [speaking, angleClip], o)
  assert.ok(off.every((x) => !x.cover))
  // A short angle (3 seconds of a long sentence) covers the start of its stretch; the rest keeps the speaker.
  const short = cutParts({ ...plan([]), keep }, [speaking, { ...angleClip, duration: 2 }], o).filter((x) => x.keep === 1)
  assert.equal(short.length, 2)
  assert.equal(short[0].cover?.source, 1)
  assert.ok(short[0].cover!.from + (short[0].to - short[0].from) <= 2.05)
  assert.equal(short[1].cover, undefined)
  assert.equal(short[1].from, short[0].to)
})

test('the places a wide clip frames make its people, left to right', () => {
  assert.deepEqual(peopleOf([0.13, 0.6, 0.14, 0.62, 0.12]), [0.13, 0.61])
  assert.deepEqual(peopleOf([]), [])
  assert.equal(personAt([0.13, 0.61], 0.58), 1)
  assert.equal(personAt([0.13, 0.61], 0.37), null)
  assert.equal(personAt([0.13, 0.61], undefined), null)
  assert.equal(peopleOf([0.05, 0.3, 0.5, 0.7, 0.95, 0.96]).length, 4)
})

test('an angle films the stretch of its sentence again with room for the lips, for a price shown before the click', () => {
  const parts: CutPart[] = [{ source: 0, from: 3.92, to: 7.05, keep: 1 }, { source: 0, from: 7.05, to: 9.4, keep: 1, pic: 0, cover: { source: 2, from: 0, form: 'full' } }, { source: 0, from: 9.4, to: 12, keep: 2 }]
  assert.deepEqual(angleSpan(parts, 1, 60), { from: 3.52, seconds: 7 })
  assert.deepEqual(angleSpan(parts, 1, 9), { from: 2, seconds: 7 })
  assert.equal(angleSpan(parts, 1, 5), null)
  assert.equal(angleSpan(parts, 4, 60), null)
  assert.deepEqual(anglePrice(1), { seconds: 3, usd: 0.69 })
  assert.deepEqual(anglePrice(7), { seconds: 7, usd: 1.61 })
  assert.equal(anglePrice(80).seconds, 30)
  assert.match(anglePrompt(4), /^Turn @video_1 into multi-camera coverage/)
  assert.equal(anglePrompt(4).split(', then ').length, 2)
  assert.equal(anglePrompt(12).split(', then ').length, 4)
})

test('the crop centres the person, moves in around them and can show the whole room for 1 sentence', () => {
  assert.ok(orderRenderScript.includes('const centre=(p,full,win)=>Math.max(0,Math.min(full-win,p*full-win/2));'))
  assert.ok(orderRenderScript.includes("(mode||f.fit)==='frame'"))
  assert.ok(orderRenderScript.includes("vf+=',scale='+zw+':-2,crop='"))
  assert.ok(!angleScript.includes('${'))
  assert.ok(angleScript.includes("p.mode==='cut'") && angleScript.includes("p.mode==='take'"))
  assert.ok(syncCode.includes('const LAG_USUAL=0.13;'))
})

test('several cameras film the first 3 seconds or the whole sentence, with positions that suit the place', () => {
  const parts: CutPart[] = [{ source: 0, from: 3.92, to: 9.4, keep: 1 }]
  assert.deepEqual(angleSpan(parts, 1, 60, 'short'), { from: 3.52, seconds: 3 })
  assert.deepEqual(angleSpan(parts, 1, 60, 'full'), { from: 3.52, seconds: 7 })
  const inside = anglePrompt(6, { who: 'the man in the white t-shirt at the laptop', place: 'warm living room', outdoor: false, views: ['drone', 'behind', 'low'] })
  assert.match(inside, /the man in the white t-shirt at the laptop keeps saying/)
  assert.match(inside, /Same warm living room, same light/)
  // A drone only outside: inside it is left out and the usual positions fill up.
  assert.ok(!inside.includes('drone'))
  assert.match(inside, /from behind over the shoulder, then a low angle close to the face, then from the side in profile/)
  const outside = anglePrompt(10, { outdoor: true, views: ['drone', 'wide', 'behind', 'side'] })
  assert.match(outside, /an aerial drone shot slowly circling above, then a wide shot/)
  assert.match(outside, /the person keeps saying/)
  assert.equal(anglePrompt(3, { views: ['side', 'side', 'low'] }).split(', then ').length, 2)
})

test('a clip too short for the whole sentence still offers its first 3 seconds', () => {
  // 4.5 s of a 5 s clip: the whole sentence needs 6 s and does not fit, the first 3 s do.
  const long: CutPart[] = [{ source: 0, from: 0.3, to: 4.8, keep: 2 }]
  assert.deepEqual(angleQuote(long, 2, 5), { short: { seconds: 3, usd: 0.69 }, full: null, whole: false })
  // The same sentence in a long clip offers both.
  assert.deepEqual(angleQuote(long, 2, 60), { short: { seconds: 3, usd: 0.69 }, full: { seconds: 6, usd: 1.38 }, whole: false })
  // A short sentence: the 3 seconds are the whole sentence.
  assert.deepEqual(angleQuote([{ source: 0, from: 1, to: 2.6, keep: 0 }], 0, 60), { short: { seconds: 3, usd: 0.69 }, full: null, whole: true })
  // Not even 3 seconds in the clip: no price at all.
  assert.equal(angleQuote([{ source: 0, from: 0.2, to: 2.2, keep: 0 }], 0, 2.5), null)
})

test('wide clips keep their own picture budget for the speaker look', () => {
  const kept = [...Array.from({ length: 45 }, (_, s) => ({ clip: 0, s })), ...Array.from({ length: 5 }, (_, s) => ({ clip: 1, s }))]
  const asked = sentencesToPicture(kept, (clip) => clip === 1, 40)
  // The 5 sentences of the wide clip are all asked, though 45 narrow ones come first.
  assert.equal(asked.filter((k) => k.clip === 1).length, 5)
  assert.deepEqual(asked.slice(0, 5).map((k) => k.clip), [1, 1, 1, 1, 1])
  assert.equal(asked.filter((k) => k.clip === 0).length, 40)
})

test('a part of the story starts at its first sentence in the cut, never falls back to the opening', () => {
  // Sentence 2 opens "Der Ausblick" but was cut out: the part starts at sentence 3. Sentence 0 is not in the cut either.
  const keepAt = new Map([[1, 0], [3, 4.2], [4, 7.9], [6, 12.1]])
  const beats = [{ name: 'Der Gegensatz', at: 0 }, { name: 'Der Ausblick', at: 2 }, { name: 'Fremdgesteuert', at: 5 }]
  assert.deepEqual(beatSpans(beats, keepAt, 20), [
    { name: 'Der Gegensatz', from: 0, to: 4.2 },
    { name: 'Der Ausblick', from: 4.2, to: 12.1 },
    { name: 'Fremdgesteuert', from: 12.1, to: 20 },
  ])
  // A part with nothing of its own in the cut gives way to the next one instead of claiming the same moment.
  assert.deepEqual(beatSpans([{ name: 'A', at: 0 }, { name: 'B', at: 1 }], new Map([[1, 0], [2, 3]]), 9), [{ name: 'B', from: 0, to: 9 }])
  // Sentences 1 and 2 run as 1 stretch: sentence 2 still plays (at 2.4), so the part it opens starts there and isn't dropped.
  assert.deepEqual(beatSpans([{ name: 'A', at: 0 }, { name: 'B', at: 2 }], new Map([[0, 0], [1, 1.1], [2, 2.4]]), 6), [{ name: 'A', from: 0, to: 2.4 }, { name: 'B', from: 2.4, to: 6 }])
  // A part after the last kept sentence is left out.
  assert.deepEqual(beatSpans([{ name: 'A', at: 0 }, { name: 'Z', at: 9 }], new Map([[0, 0], [1, 2]]), 5), [{ name: 'A', from: 0, to: 5 }])
})

test('the director leaves out pictures that only loosely fit, graphics always stay', () => {
  const pic = (o: Record<string, unknown>) => pictureSchema.parse({ at: 0, idea: 'x', why: 'y', ...o })
  const beer = pic({ at: 3, kind: 'clip', clip: 2, fit: 3 })
  const book = pic({ at: 1, kind: 'clip', clip: 1, fit: 4 })
  const number = pic({ at: 5, kind: 'graphic', fit: 2, graphic: { type: 'number', text: '100 %' } })
  const listener = pic({ at: 6, kind: 'same', clip: 0, fit: 2 })
  const old = pic({ at: 7, kind: 'clip', clip: 3 })
  assert.deepEqual(fittingPictures([beer, book, number, listener, old]).map((b) => b.at), [1, 5, 7])
  // A rating outside 1 to 5 is not read as a rating.
  assert.equal(pic({ kind: 'clip', fit: 9 }).fit, undefined)
})

test('words behind the head stand where they are said, never over a picture, and words said in quick succession build 1 group', () => {
  const words = [
    { w: 'Entonces,', t: 10.0, e: 10.4 }, { w: 'cosas', t: 11.0, e: 11.4 }, { w: 'crearon', t: 12.5, e: 13.0 }, { w: 'influencia.', t: 13.6, e: 14.4 },
    { w: 'Viven,', t: 15.0, e: 15.4 }, { w: 'cultura,', t: 21.0, e: 21.5 }, { w: 'un', t: 25.6, e: 25.9 }, { w: 'Éxito', t: 26.0, e: 26.5 },
  ]
  // 3 stretches: sentence 0 (10 to 14.6), a picture over sentence 1 (14.8 to 20), sentence 2 (20.8 to 27).
  const parts: CutPart[] = [{ source: 0, from: 10, to: 14.6, keep: 0 }, { source: 0, from: 14.8, to: 20, keep: 1, cover: { source: 1, from: 0 } }, { source: 0, from: 20.8, to: 27, keep: 2 }]
  const sentences = [{ source: 0, from: 10, to: 14.5 }, { source: 0, from: 15, to: 20 }, { source: 0, from: 20.9, to: 27 }]
  const of = (picks: { at: number; w: string; main?: boolean }[], after = 0) => behindWindows(parts, picks, (at) => sentences[at] ?? null, () => words, after)
  // "crearon" at 2.5 s of the video and "influencia" 1.1 s later build 1 group that ends with its stretch at 4.6 s; "viven" lies under the
  // picture and drops; "un éxito" is found as a phrase, without its accent, and keeps it on screen. Its stretch starts at 9.8 s, the
  // phrase 4.8 s into it, and it ends with its stretch at 16 s. The 2 groups take the 2 colours in turn.
  assert.deepEqual(of([{ at: 0, w: 'crearon' }, { at: 0, w: 'influencia' }, { at: 1, w: 'viven' }, { at: 2, w: 'un exito' }]), [
    { at: 0, from: 2.44, to: 4.6, text: 'crearon', part: 0, tone: 0, lines: [{ at: 0, text: 'crearon', t: 2.5, e: 3, role: 'lead' }, { at: 0, text: 'influencia', t: 3.6, e: 4.4, role: 'hero' }] },
    { at: 2, from: 14.54, to: 16, text: 'un éxito', part: 2, tone: 1, lines: [{ at: 2, text: 'un éxito', t: 14.6, e: 15.5, role: 'hero' }] },
  ])
  // A group that would start less than 4 s after the one before drops: "cultura" comes 5.56 s after the first group started, but "cosas"
  // only 1 s into the video would crowd "influencia": it joins the block instead. A block holds 5 lines at most: without a mark the last line is its
  // main word, a line with a figure is its number.
  assert.deepEqual(of([{ at: 0, w: 'cosas' }, { at: 0, w: 'crearon' }, { at: 0, w: 'influencia' }, { at: 0, w: 'entonces' }]).map((g) => g.lines.map((l) => [l.text, l.role])), [[['entonces', 'lead'], ['cosas', 'lead'], ['crearon', 'lead'], ['influencia', 'hero']]])
  const roles = (...l: [string, boolean?][]) => behindRoles(l.map(([text, main]) => ({ text, main })))
  assert.deepEqual(roles(['influenciados'], ['100%'], ['del'], ['exterior', true], ['la cultura'], ['porque']), ['lead', 'num', 'lead', 'hero', 'ghost', 'ghost'])
  assert.deepEqual(roles(['these'], ['2'], ['luxury']), ['lead', 'num', 'hero'])
  assert.deepEqual(roles(['100%']), ['hero'])
  // The marked word is the main word; only the first line after it trails behind it.
  assert.deepEqual(of([{ at: 0, w: 'entonces' }, { at: 0, w: 'cosas', main: true }, { at: 0, w: 'crearon' }, { at: 0, w: 'influencia' }]).map((g) => g.lines.map((l) => [l.text, l.role])), [[['entonces', 'lead'], ['cosas', 'hero'], ['crearon', 'ghost']]])
  // A block never takes lines of another sentence, even in the same stretch: the next sentence's word comes too soon and drops.
  const one: CutPart[] = [{ source: 0, from: 0, to: 10, keep: 0 }]
  const near = behindWindows(one, [{ at: 0, w: 'uno' }, { at: 1, w: 'dos' }], (at) => [{ source: 0, from: 0, to: 4 }, { source: 0, from: 4.2, to: 9 }][at] ?? null, () => [{ w: 'uno', t: 3, e: 3.4 }, { w: 'dos', t: 4.5, e: 4.9 }])
  assert.deepEqual(near.map((g) => g.lines.map((l) => [l.at, l.text])), [[[0, 'uno']]])
  // Nothing under the title board of the first seconds: a word that would come in before it is over is left out.
  assert.deepEqual(of([{ at: 0, w: 'cosas' }, { at: 0, w: 'influencia' }], 2.6).map((g) => g.lines.map((l) => l.text)), [['influencia']])
  assert.equal(plainWord('Influencia.'), 'influencia')
  assert.equal(shownWord('«Cultura,»'), 'cultura')
})

test('changing the word block of a sentence keeps the director main word, and a removed block stays removed', () => {
  const plan = cutPlanSchema.parse({ keep: [{ clip: 0, s: 0 }, { clip: 0, s: 1 }], behind: [{ at: 1, w: 'cosas' }, { at: 1, w: 'crearon', main: true }, { at: 1, w: 'ellos' }] })
  // Another main word: every line of the sentence keeps the director's main word, only 1 line is the main word.
  const swapped = applyKeepChange(plan, 1, { kind: 'words', lines: [{ w: 'cosas', main: true }, { w: 'crearon' }, { w: 'ellos', main: true }] })
  assert.deepEqual(swapped.behind, [{ at: 1, w: 'cosas', d: 'crearon', main: true }, { at: 1, w: 'crearon', d: 'crearon' }, { at: 1, w: 'ellos', d: 'crearon' }])
  // A word taken in and spaces tidied; at most 5 lines.
  const more = applyKeepChange(swapped, 1, { kind: 'words', lines: [{ w: ' la   cultura ' }, { w: 'a' }, { w: 'b' }, { w: 'c' }, { w: 'd' }, { w: 'e' }] })
  assert.deepEqual(more.behind?.map((b) => b.w), ['la cultura', 'a', 'b', 'c', 'd'])
  assert.ok(more.behind?.every((b) => b.d === 'crearon'))
  const removed = applyKeepChange(swapped, 1, { kind: 'words', lines: [] })
  assert.deepEqual(removed.behind, [{ at: 1, w: '', d: 'crearon' }])
  // A sentence where the director had none: set by hand, and the director's "none" is kept.
  assert.deepEqual(applyKeepChange(plan, 0, { kind: 'words', lines: [{ w: 'cosas' }] }).behind?.slice(0, 1), [{ at: 0, w: 'cosas', d: null }])
  // Without a mark the director's main word is the one its roles make the main word.
  assert.equal(blockMain(cutPlanSchema.parse({ keep: [{ clip: 0, s: 0 }], behind: [{ at: 0, w: 'these' }, { at: 0, w: '2' }, { at: 0, w: 'luxury' }] }), 0), 'luxury')
  assert.equal(blockMain(plan, 0), null)
  // A shorter version carries the words of the sentences it keeps.
  const clips: CutClip[] = [{ duration: 30, video: true, words: [], sentences: [{ from: 0, to: 2, text: 'a', words: [{ w: 'a', t: 0, e: 2 }] }, { from: 3, to: 5, text: 'b', words: [{ w: 'b', t: 3, e: 5 }] }] }]
  assert.deepEqual(shorterPlan({ ...plan, rank: [1, 0] }, clips, 2.6, { pauses: true, zoom: false, broll: false }).behind, [])
})

test('the render script carries the words behind the head and stays valid code', async () => {
  const { Script } = await import('node:vm')
  assert.doesNotThrow(() => new Script(orderRenderScript))
  assert.ok(orderRenderScript.includes('async function behindPiece('))
  // The model as the official documentation names its inputs, and the piece written again with its own colour tags.
  assert.ok(orderRenderScript.includes('r1i:rec[0],r2i:rec[1],r3i:rec[2],r4i:rec[3],downsample_ratio:dr'))
  assert.ok(orderRenderScript.includes("...tg.args,'-c:a','copy'"))
  // A piece with a word is kept without loss until the word is in it.
  assert.ok(orderRenderScript.includes("...(later?['-qp','0']:['-crf','16'])"))
})
