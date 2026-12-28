import { z } from 'zod'
import { MUSIC_LEVELS, sentences, type CutPart, type CutPlan, type Keep, type MusicLevel } from './shared'
import { applyChange, applyKeepChange, plainWord, without, ZOOMS } from './pictures'
import type { Word } from '../moments/shared'

/**
 * Notes on a place of the finished video. The user stops the video, marks the place and says what should change; the director reads each
 * note as exact changes of the picture plan, and only those are cut again. Everything the notes don't name stays as it is, unlike a wish,
 * which plans the video anew. Pure rules only: the reading lives in spots.ts, the screen in SpotPanel.
 */
export const MAX_SPOTS = 8
/** The marked part of the picture, 0 to 1 of its width and height; none means the whole picture. */
export const boxSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) })
export type SpotBox = z.infer<typeof boxSchema>
export type Spot = { at: number; box: SpotBox | null; text: string }

export const SPOT_FORMS = ['full', 'split', 'circle', 'graphic'] as const
/** 1 exact change. pic and keep are places in the plan the note was read against. */
export const spotChangeSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('pic_out'), pic: z.number().int().min(0).max(40) }),
  z.object({ do: z.literal('pic_swap'), pic: z.number().int().min(0).max(40), n: z.number().int().min(0).max(5) }),
  z.object({ do: z.literal('pic_form'), pic: z.number().int().min(0).max(40), form: z.enum(SPOT_FORMS) }),
  z.object({ do: z.literal('person'), keep: z.number().int().min(0).max(399), person: z.number().int().min(0).max(3) }),
  z.object({ do: z.literal('room'), keep: z.number().int().min(0).max(399) }),
  z.object({ do: z.literal('zoom'), keep: z.number().int().min(0).max(399), size: z.enum(['wide', 'medium', 'close']) }),
  z.object({ do: z.literal('cut'), keep: z.number().int().min(0).max(399) }),
  z.object({ do: z.literal('back'), keep: z.number().int().min(0).max(399) }),
  z.object({ do: z.literal('music'), keep: z.number().int().min(0).max(399), level: z.enum([...MUSIC_LEVELS, 'normal']) }),
  z.object({ do: z.literal('spell'), keep: z.number().int().min(0).max(399), w: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40), all: z.boolean().catch(false) }),
  z.object({ do: z.literal('unspell'), w: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40) }),
  z.object({ do: z.literal('title'), text: z.string().trim().max(70) }),
  z.object({ do: z.literal('block_out'), keep: z.number().int().min(0).max(399) }),
])
export type SpotChange = z.infer<typeof spotChangeSchema>
const SIZE = { wide: ZOOMS[0], medium: ZOOMS[1], close: ZOOMS[2] } as const

/** What the changes are checked against: what the video has at all, and the words of every kept sentence. */
export type SpotContext = { people: number[]; music: boolean; captions: boolean; words: (keep: number) => Word[]; speaking: Set<number> }

const has = (words: Word[], w: string) => { const want = w.split(/\s+/).map(plainWord).filter(Boolean); return want.length > 0 && words.some((_, j) => want.every((x, n) => words[j + n] && plainWord(words[j + n].w) === x)) }

const MAX_FIX = 8
const plainWords = (w: string) => w.split(/\s+/).map(plainWord).filter(Boolean).join(' ')
/**
 * The words as they were heard that a sentence now shows as w: a note names what the captions show, a correction is kept for what was
 * heard. So a word that was corrected before is found by its new spelling, and no longer by the old one.
 */
function heardAs(k: Keep, words: Word[], w: string): string[] {
  const fix = k.fix ?? [], from = fix.filter((f) => plainWords(f.to) === plainWords(w)).map((f) => f.w)
  return has(words, w) && !fix.some((f) => plainWords(f.w) === plainWords(w)) ? [...from, w] : from
}
/** The corrections of a sentence after w is spelled as to; a word that is spelled as heard again needs none. */
function respell(k: Keep, words: Word[], w: string, to: string): NonNullable<Keep['fix']> {
  const heard = heardAs(k, words, w), same = (f: string) => heard.some((h) => plainWords(h) === plainWords(f))
  return [...(k.fix ?? []).filter((f) => !same(f.w)), ...heard.filter((h) => h !== to).map((h) => ({ w: h, to }))]
}

/** Why a change can't be made in this video, or null when it can. */
export function spotProblem(plan: CutPlan, c: SpotChange, x: SpotContext): string | null {
  if ('pic' in c) {
    const b = plan.broll[c.pic]
    if (!b) return 'picture_missing'
    if (c.do === 'pic_swap' && !b.alts[c.n]) return 'alternative_missing'
    if (c.do === 'pic_form' && c.form === 'graphic' && !b.graphic) return 'graphic_missing'
    if (c.do === 'pic_form' && c.form !== 'graphic' && (b.kind === 'graphic' || b.kind === 'gap') && !b.alts.length) return 'footage_missing'
    return null
  }
  if ('keep' in c && !plan.keep[c.keep]) return 'sentence_missing'
  if (c.do === 'person' && x.people[c.person] === undefined) return 'person_missing'
  if (c.do === 'cut' && plan.keep.filter((k, i) => !k.off && i !== c.keep).length === 0) return 'last_sentence'
  if (c.do === 'music' && !x.music) return 'no_music'
  if (c.do === 'spell') {
    if (!x.captions) return 'no_captions'
    if (c.w === c.to || !heardAs(plan.keep[c.keep], x.words(c.keep), c.w).length) return 'word_missing'
    // Every sentence it reaches must have room: an earlier correction is never pushed out by a new one.
    if (plan.keep.some((k, i) => (i === c.keep || c.all) && respell(k, x.words(i), c.w, c.to).length > MAX_FIX)) return 'too_many_words'
  }
  if (c.do === 'title' && !x.captions) return 'no_captions'
  if (c.do === 'block_out' && !plan.behind?.some((b) => b.at === c.keep && b.w)) return 'block_missing'
  return null
}

function applyOne(plan: CutPlan, c: SpotChange, x: SpotContext): CutPlan {
  const keep = (i: number, fn: (k: Keep) => Keep): CutPlan => ({ ...plan, keep: plan.keep.map((k, j) => (j === i ? fn(k) : k)) })
  switch (c.do) {
    case 'pic_out': return applyChange(plan, c.pic, { kind: 'remove' }, x.speaking)
    case 'pic_swap': return applyChange(plan, c.pic, { kind: 'alt', n: c.n }, x.speaking)
    case 'pic_form': return applyChange(plan, c.pic, { kind: 'form', form: c.form }, x.speaking)
    case 'person': return applyKeepChange(plan, c.keep, { kind: 'person', x: x.people[c.person] })
    case 'room': return applyKeepChange(plan, c.keep, { kind: 'room' })
    case 'zoom': return applyKeepChange(plan, c.keep, { kind: 'zoom', z: SIZE[c.size] })
    case 'cut': return keep(c.keep, (k) => ({ ...k, off: true }))
    case 'back': return keep(c.keep, (k) => without(k, 'off'))
    case 'music': { const level = c.level; return keep(c.keep, (k) => (level === 'normal' ? without(k, 'mus') : { ...k, mus: level })) }
    case 'spell': return { ...plan, keep: plan.keep.map((k, j) => {
      if (j !== c.keep && !c.all) return k
      const fix = respell(k, x.words(j), c.w, c.to)
      return fix.length ? { ...k, fix } : without(k, 'fix')
    }) }
    case 'unspell': return { ...plan, keep: plan.keep.map((k) => { if (!k.fix) return k; const fix = k.fix.filter((f) => !(f.w === c.w && f.to === c.to)); return fix.length ? { ...k, fix } : without(k, 'fix') }) }
    case 'title': return { ...plan, title: c.text, title0: plan.title0 ?? plan.title }
    case 'block_out': return applyKeepChange(plan, c.keep, { kind: 'words', lines: [] })
  }
}

/**
 * All changes of all notes on 1 plan. Taking a picture out moves the numbers of the ones behind it, so pictures go last, from the back;
 * a picture taken out twice (by 2 notes) goes once. A change that can't be made stops everything: nothing is half done.
 */
export function applySpots(plan: CutPlan, changes: SpotChange[], x: SpotContext): CutPlan {
  const out = [...new Set(changes.flatMap((c) => (c.do === 'pic_out' ? [c.pic] : [])))].sort((a, b) => b - a)
  const rest = changes.filter((c) => c.do !== 'pic_out' && !('pic' in c && out.includes(c.pic)))
  let next = plan
  for (const c of [...rest, ...out.map((pic): SpotChange => ({ do: 'pic_out', pic }))]) {
    const why = spotProblem(next, c, x)
    if (why) throw new Error(why)
    next = applyOne(next, c, x)
  }
  return next
}

/** The words of a clip with the spelling the notes gave them. Times stay; a word that becomes several shares its time among them. */
export function spellWords(words: Word[], fixes: { s: number; fix: NonNullable<Keep['fix']> }[]): Word[] {
  if (!fixes.length) return words
  return sentences(words).flatMap((s, i) => {
    let list = s.words
    for (const f of fixes.filter((x) => x.s === i).flatMap((x) => x.fix)) {
      const want = f.w.split(/\s+/).map(plainWord).filter(Boolean), to = f.to.split(/\s+/).filter(Boolean)
      if (!want.length || !to.length) continue
      const next: Word[] = []
      for (let j = 0; j < list.length; j++) {
        if (!want.every((w, n) => list[j + n] && plainWord(list[j + n].w) === w)) { next.push(list[j]); continue }
        const first = list[j], last = list[j + want.length - 1], step = (last.e - first.t) / to.length
        // The full stop or comma after the word belongs to the sentence, so it stays.
        const sign = /[.,!?…:;]+$/.exec(last.w)?.[0] ?? ''
        to.forEach((w, n) => next.push({ w: n === to.length - 1 && sign && !/[.,!?…:;]$/.test(w) ? w + sign : w, t: first.t + step * n, e: n === to.length - 1 ? last.e : first.t + step * (n + 1) }))
        j += want.length - 1
      }
      list = next
    }
    return list
  })
}
/** The spelling the plan gives the words of 1 clip (by its place in the plan's list of clips). */
export const fixesOf = (plan: CutPlan | undefined, clip: number) => (plan?.keep ?? []).filter((k) => k.clip === clip && !k.off && k.fix?.length).map((k) => ({ s: k.s, fix: k.fix! }))

/** How much the music changes over a sentence, as a factor on its level: about 6 dB up, 8 dB down, or silent. */
export const MUSIC_GAIN: Record<MusicLevel, number> = { up: 2, down: 0.4, off: 0 }
export type MusicWindow = { from: number; to: number; gain: number }
/** Where in the finished film the music is louder, quieter or silent; neighbouring sentences with the same level are 1 window. */
export function musicWindows(parts: CutPart[], keeps: Keep[], sentenceOf: (i: number) => { source: number; from: number; to: number } | null): MusicWindow[] {
  const found: MusicWindow[] = []
  keeps.forEach((k, i) => {
    const s = k.mus && !k.off ? sentenceOf(i) : null
    if (!s) return
    let t = 0, a = Infinity, b = -Infinity
    for (const p of parts) {
      const from = Math.max(p.from, s.from), to = Math.min(p.to, s.to)
      if (p.source === s.source && to - from > 0.02) { a = Math.min(a, t + from - p.from); b = Math.max(b, t + to - p.from) }
      t += p.to - p.from
    }
    if (b > a) found.push({ from: a, to: b, gain: MUSIC_GAIN[k.mus!] })
  })
  const out: MusicWindow[] = []
  for (const w of found.sort((x, y) => x.from - y.from)) {
    const last = out.at(-1)
    if (last && last.gain === w.gain && w.from - last.to < 1) last.to = Math.max(last.to, w.to)
    else out.push({ ...w })
  }
  return out.map((w) => ({ from: Math.round(w.from * 100) / 100, to: Math.round(w.to * 100) / 100, gain: w.gain }))
}

/**
 * The second of the plan that shows what the finished film shows at second t. They differ while a change waits for its cut (a sentence
 * was taken out or came back): the note is about the film the user sees, its numbers are those of the plan. What no longer plays stays at t.
 */
export function filmToPlan(t: number, film: CutPart[], now: CutPart[], clipOf: (keep: number) => number | undefined): number {
  let at = 0
  const p = film.find((x) => { const d = x.to - x.from; if (t < at + d) return true; at += d; return false })
  if (!p || p.keep === undefined) return t
  const clip = clipOf(p.keep), sec = p.from + Math.max(0, t - at)
  let n = 0
  for (const x of now) {
    if (x.keep !== undefined && clipOf(x.keep) === clip && sec >= x.from - 0.01 && sec < x.to) return n + Math.max(0, sec - x.from)
    n += x.to - x.from
  }
  return t
}

/** A short mark of a plan: notes read against one plan are not applied to another. */
export function planStamp(plan: CutPlan): string {
  let h = 5381
  for (const ch of JSON.stringify([plan.title, plan.keep, plan.broll, plan.behind ?? []])) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0
  return h.toString(36)
}

/** The model's answer: for every note its changes, and 1 sentence for what can't be done here. Broken changes fall out on their own. */
export const spotAnswerSchema = z.object({
  notes: z.array(z.object({
    n: z.number().int().min(0),
    changes: z.array(z.unknown()).catch([]).transform((list) => list.flatMap((c) => { const r = spotChangeSchema.safeParse(c); return r.success ? [r.data] : [] }).slice(0, 12)),
    cannot: z.string().trim().max(240).nullable().catch(null),
  })),
})
/** 1 note as the director understood it. lost: a change he named that this video can't take. */
export type ReadSpot = { changes: SpotChange[]; cannot: string | null; lost: boolean }
export function readSpotAnswer(answer: unknown, count: number, plan: CutPlan, x: SpotContext): ReadSpot[] {
  const read = spotAnswerSchema.parse(answer)
  return Array.from({ length: count }, (_, n) => {
    const note = read.notes.find((r) => r.n === n)
    const ok = (note?.changes ?? []).filter((c) => !spotProblem(plan, c, x))
    return { changes: ok, cannot: note?.cannot || null, lost: !!note && ok.length < note.changes.length }
  })
}
