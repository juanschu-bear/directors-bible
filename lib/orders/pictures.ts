import { PICTURE_FORMS, type Behind, type CutPart, type CutPlan, type Keep, type Picture, type PictureForm } from './shared'
import type { Word } from '../moments/shared'
import type { GraphicItem } from './graphics'
import { TITLE_SECONDS } from '../series/captions'

/** Pure rules for the pictures of a video: changing a picture in the plan, the sounds and graphics a cut carries, the clip to copy, the prompt of a gap. */

export type PictureChange = { kind: 'alt'; n: number } | { kind: 'form'; form: PictureForm } | { kind: 'graphic' } | { kind: 'remove' }

/** Applies 1 change to a picture of the plan in memory. The picture it replaces goes into the alternatives, so it can come back. */
export function applyChange(plan: CutPlan, pic: number, change: PictureChange, speakingIdx: Set<number>): CutPlan {
  const b = plan.broll[pic]
  if (!b) throw new Error('picture_missing')
  // Without a picture the speaker is seen over the whole sentence.
  if (change.kind === 'remove') return { ...plan, broll: plan.broll.filter((_, i) => i !== pic) }
  const next: Picture = { ...b, alts: [...b.alts] }
  const current = b.clip !== undefined && (b.kind === 'clip' || b.kind === 'same') ? { clip: b.clip, from: b.from } : null
  if (change.kind === 'alt') {
    const a = b.alts[change.n]
    if (!a) throw new Error('alternative_missing')
    next.kind = speakingIdx.has(a.clip) ? 'same' : 'clip'
    next.clip = a.clip; next.from = a.from
    if (next.form === 'graphic') next.form = 'full'
    next.alts = [...(current ? [current] : []), ...b.alts.filter((_, i) => i !== change.n)].slice(0, 3)
  } else if (change.kind === 'graphic') {
    if (!b.graphic) throw new Error('graphic_missing')
    next.kind = 'graphic'; next.form = 'graphic'
    next.alts = [...(current ? [current] : []), ...b.alts].slice(0, 3)
  } else {
    if (!PICTURE_FORMS.includes(change.form)) throw new Error('form_invalid')
    if (change.form === 'graphic') return applyChange(plan, pic, { kind: 'graphic' }, speakingIdx)
    if (b.kind === 'graphic' || b.kind === 'gap') {
      // A graphic turned back into footage takes the first alternative.
      if (!b.alts.length) throw new Error('footage_missing')
      return applyChange({ ...plan, broll: plan.broll.map((x, i) => (i === pic ? { ...x, form: change.form } : x)) }, pic, { kind: 'alt', n: 0 }, speakingIdx)
    }
    next.form = change.form
  }
  return { ...plan, broll: plan.broll.map((x, i) => (i === pic ? next : x)) }
}

/**
 * The title board stands at the top for the first seconds, where the speaker's circle sits too. A graphic that starts under the title plays
 * without the circle, and a picture meant with the speaker in a circle fills the frame instead, so the title stays readable.
 */
export function clearUnderTitle(parts: CutPart[], seconds = TITLE_SECONDS): CutPart[] {
  let t = 0
  return parts.map((p) => {
    const at = t
    t += p.to - p.from
    if (at >= seconds) return p
    if (p.graphic?.circle) return { ...p, graphic: { ...p.graphic, circle: false } }
    if (p.cover?.form === 'circle') return { ...p, cover: { ...p.cover, form: 'full' } }
    return p
  })
}

/** The graphics of a video and its sounds: a whoosh into every picture, a hit under every graphic, never 2 sounds closer than a second. */
export function graphicsAndSounds(parts: CutPart[]) {
  const items: GraphicItem[] = [], sfx: { t: number; kind: 'whoosh' | 'hit' }[] = []
  let t = 0
  for (const p of parts) {
    const d = p.to - p.from
    const sound = p.graphic ? { t, kind: 'hit' as const } : p.cover ? { t: Math.max(0, t - 0.3), kind: 'whoosh' as const } : null
    if (p.graphic) items.push({ at: t, dur: d, g: p.graphic })
    if (sound && !sfx.some((x) => Math.abs(x.t - sound.t) < 1)) sfx.push({ t: Math.round(sound.t * 100) / 100, kind: sound.kind })
    t += d
  }
  return { items, sfx }
}

/** The file to copy: an mp4 whose short side is at least 720 pixels, as small as that allows; otherwise the largest there is. */
export function pickFile(v: { video_files: { file_type: string; width: number | null; height: number | null; link: string; quality: string | null }[] }) {
  const mp4 = v.video_files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height)
  const short = (f: (typeof mp4)[number]) => Math.min(f.width!, f.height!)
  const good = mp4.filter((f) => short(f) >= 720).sort((a, b) => short(a) - short(b))
  return good[0] ?? mp4.sort((a, b) => short(b) - short(a))[0] ?? null
}

/** The prompt for a generated picture: 1 continuous description, from the idea and the search words, made for a picture without text. */
export function gapPrompt(b: Picture, vertical: boolean) {
  const what = [b.query, b.idea].filter(Boolean).join('. ')
  return `${what}. Realistic, cinematic footage with natural light and gentle camera movement, ${vertical ? 'vertical framing' : 'wide framing'}, no text, no logos, nobody looks into the camera.`.slice(0, 900)
}


/** How close a sentence can be framed: wide fills the height, medium and close move in on the face. */
export const ZOOMS = [1, 1.4, 2] as const
/** 1 step of the lips control: about 1 frame at 25 fps. */
export const LIPS_STEP = 0.04

/** A copy of an object without some of its keys. */
export function without<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const c = { ...o }
  for (const k of keys) delete c[k]
  return c
}

export type KeepChange =
  | { kind: 'person'; x: number }
  | { kind: 'room' }
  | { kind: 'zoom'; z: (typeof ZOOMS)[number] }
  | { kind: 'angle'; on: boolean }
  | { kind: 'lips'; dir: 'early' | 'late' }
  /** The word behind the head in this sentence; "" takes it out. */
  | { kind: 'word'; w: string }

/**
 * Changes how 1 kept sentence is framed: on another person, the whole room, how close, its generated angle on or off, or its angle a frame
 * earlier or later against the voice. Lips that come too early mean the picture has to come later, so less of its lag is taken back.
 */
export function applyKeepChange(plan: CutPlan, i: number, c: KeepChange): CutPlan {
  const k = plan.keep[i]
  if (!k) throw new Error('sentence_missing')
  if (c.kind === 'word') {
    // The word lives with the plan, by sentence; the first change by hand keeps the director's word (or that it had none).
    const list = plan.behind ?? [], cur = list.find((b) => b.at === i)
    const d = cur ? (cur.d !== undefined ? cur.d : cur.w || null) : null
    const next: Behind = { at: i, w: c.w.trim().slice(0, 40), d }
    return { ...plan, behind: [...list.filter((b) => b.at !== i), next].sort((a, b) => a.at - b.at) }
  }
  let next: Keep
  // The first change by hand keeps what the director had chosen.
  const d = k.d ?? { ...(k.x !== undefined ? { x: k.x } : {}), ...(k.z !== undefined ? { z: k.z } : {}), ...(k.room ? { room: true } : {}) }
  if (c.kind === 'person') next = { ...without(k, 'room', 'u'), x: Math.round(Math.max(0, Math.min(1, c.x)) * 1000) / 1000 }
  else if (c.kind === 'room') next = { ...k, room: true }
  else if (c.kind === 'zoom') next = { ...without(k, 'room'), z: c.z }
  else {
    if (!k.angle) throw new Error('angle_missing')
    if (c.kind === 'angle') next = { ...k, angle: c.on ? without(k.angle, 'off') : { ...k.angle, off: true } }
    else next = { ...k, angle: { ...k.angle, lag: Math.round(Math.max(-0.2, Math.min(0.5, k.angle.lag + (c.dir === 'early' ? -LIPS_STEP : LIPS_STEP))) * 1000) / 1000 } }
  }
  if (c.kind === 'person' || c.kind === 'room' || c.kind === 'zoom') next = { ...next, d }
  return { ...plan, keep: plan.keep.map((x, j) => (j === i ? next : x)) }
}

/**
 * The people a wide clip shows, from where its sentences frame the speaker: places closer than 0.15 of the width are 1 person. Left to
 * right, at most 4; each with the middle of its places.
 */
export function peopleOf(xs: number[], gap = 0.15): number[] {
  const sorted = [...xs].filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  const groups: number[][] = []
  for (const x of sorted) { const g = groups.at(-1); if (g && x - g.at(-1)! < gap) g.push(x); else groups.push([x]) }
  const centres = groups.map((g) => Math.round((g.reduce((n, x) => n + x, 0) / g.length) * 1000) / 1000)
  // More than 4 places: the 4 with the most sentences, still left to right.
  if (centres.length <= 4) return centres
  return groups.map((g, i) => ({ c: centres[i], n: g.length })).sort((a, b) => b.n - a.n).slice(0, 4).map((g) => g.c).sort((a, b) => a - b)
}
/** The person a place belongs to: the nearest, if it is close enough. */
export function personAt(people: number[], x: number | undefined, gap = 0.15): number | null {
  if (x === undefined || !people.length) return null
  let best = 0
  people.forEach((p, i) => { if (Math.abs(p - x) < Math.abs(people[best] - x)) best = i })
  return Math.abs(people[best] - x) <= gap ? best : null
}

/**
 * Which kept sentences get a sharp picture: those of wide clips first, up to their own budget, because only they are read for who speaks;
 * then those of narrow clips for the monitor. Sentences of narrow clips that come first never push a wide clip out of the speaker look.
 */
export function sentencesToPicture<K extends { clip: number }>(kept: K[], wide: (clip: number) => boolean, max = 40): K[] {
  return [...kept.filter((k) => wide(k.clip)).slice(0, max), ...kept.filter((k) => !wide(k.clip)).slice(0, max)]
}

/**
 * Where each part of the story starts in the cut video. `playsAt` holds every sentence that plays in the video with its moment, also
 * those that run inside another sentence's stretch. A part starts at its first sentence that plays; a part with none of its sentences
 * in the video is left out, and of 2 parts that would start at the same moment only the later one stays (the earlier one has nothing
 * of its own in the video). Without this a part whose first sentence had no stretch of its own fell back to 0:00 and named the opening.
 */
export function beatSpans(beats: { name: string; at: number }[], playsAt: Map<number, number>, total: number) {
  const kept = [...playsAt.keys()].sort((a, b) => a - b)
  const placed = [...beats].sort((a, b) => a.at - b.at).flatMap((b) => {
    const i = kept.find((k) => k >= b.at)
    return i === undefined ? [] : [{ name: b.name, from: playsAt.get(i)! }]
  })
  const own = placed.filter((b, n) => placed[n + 1]?.from === undefined || Math.abs(placed[n + 1].from - b.from) > 0.01)
  const sorted = own.sort((a, b) => a.from - b.from)
  return sorted.map((b, n) => ({ ...b, to: sorted[n + 1]?.from ?? total }))
}

/** A word as the matching sees it: no accents, no signs, lower case ("Influencia." and "influencia" are the same word). */
export const plainWord = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/** A word as it stands behind the head: as said, with its accents, without signs around it, in capitals. */
export const shownWord = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLocaleUpperCase()

export const BEHIND = { lead: 0.06, hold: 0.9, least: 1.4, most: 2.2, shortest: 0.6, every: 4 }
/** 1 word behind the head in the finished video: its sentence, when it stands, the word as shown, and the piece of the cut it lies in. */
export type BehindWindow = { at: number; from: number; to: number; text: string; part: number }

/**
 * Where the words behind the head stand in the finished video. Each word is found where it is really said: in a stretch of the video that
 * plays its sentence's clip around the sentence's time, so it is found also when the sentence runs inside the stretch of the sentence
 * before. It comes in just before it is said and stays a little longer than the word, at least 1.4 s, at most 2.2 s, never past its
 * stretch. Never over a picture or a graphic, never before `after` (the title board of the first seconds), at most 1 word every 4 seconds,
 * and never 2 at once.
 */
export function behindWindows(parts: CutPart[], picks: Behind[], sentenceOf: (at: number) => { source: number; from: number; to: number } | null, wordsOf: (source: number) => Word[], after = 0): BehindWindow[] {
  let at = 0
  const spans = parts.map((p, part) => { const s = { p, start: at, part }; at += p.to - p.from; return s })
  const found: BehindWindow[] = []
  for (const pick of [...picks].filter((b) => plainWord(b.w)).sort((a, b) => a.at - b.at)) {
    const s = sentenceOf(pick.at)
    if (!s) continue
    for (const { p, start, part } of spans) {
      if (p.cover || p.graphic || p.source !== s.source) continue
      const w = wordsOf(p.source).find((x) => x.t >= Math.max(p.from, s.from) - 0.02 && x.t < Math.min(p.to, s.to) && plainWord(x.w) === plainWord(pick.w))
      if (!w) continue
      const t = start + Math.max(0, w.t - p.from), e = start + Math.min(p.to, w.e) - p.from, end = start + p.to - p.from
      const from = Math.max(start, t - BEHIND.lead), to = Math.min(end, t + BEHIND.most, Math.max(e + BEHIND.hold, t + BEHIND.least))
      if (to - from >= BEHIND.shortest && from >= after) found.push({ at: pick.at, from: Math.round(from * 1000) / 1000, to: Math.round(to * 1000) / 1000, text: shownWord(w.w), part })
      break
    }
  }
  const out: BehindWindow[] = []
  for (const w of found.sort((a, b) => a.from - b.from)) {
    const last = out.at(-1)
    if (last && (w.from < last.to + 0.3 || w.from - last.from < BEHIND.every)) continue
    out.push(w)
  }
  return out
}
