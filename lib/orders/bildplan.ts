import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { sentences, frameAt, type CutPlan, type Graphic, type OrderFrames, type OrderOutput, type OrderSpec, type Picture, type PictureForm } from './shared'
import { behindOf, cutClipsOf, groupOf, wordFrame, type GroupCut, type OrderGroup, type OrderPlan } from './run'
import type { SelfCheck } from './check-shared'
import { readCheck } from './check'
import { applySpots, planStamp, spellWords, type SpotChange, type SpotContext } from './spots-shared'
import type { MusicLevel } from './shared'
import { applyChange, applyKeepChange, beatSpans, behindRoles, blockMain, BEHIND, peopleOf, personAt, plainWord, shownWord, ZOOMS, type BehindRole, type KeepChange, type PictureChange } from './pictures'
import { TITLE_SECONDS } from '../series/captions'
import { FORMATS } from '../series/plan'
import { angleReady } from '../higgsfield'
import { anglesOf } from './angles'
import type { Extra } from './free-footage'

/**
 * The picture plan of 1 cut version: what the video is about, its sections, and every picture with the sentence it lies over,
 * what it must carry, why it fits, where it comes from and how it sits. Pictures can be swapped, re-formed or turned into their
 * graphic; the video is then cut again. Everything here works with the service client and checks the owner on every row.
 */
const db = () => adminClient() as unknown as SupabaseClient

export type PlanSource = 'med' | 'same' | 'free' | 'graf' | 'gap' | 'gen'
export type PlanAlt = { n: number; clipId: string; from: number; source: PlanSource; name: string; thumb: string | null }
export type PlanRow = {
  pic: number; at: number; to: number; quote: string; idea: string; why: string; form: PictureForm; source: PlanSource; folder: string | null; name: string
  thumb: string | null; graphic: Graphic | null; credit: { name: string; url: string } | null; alts: PlanAlt[]; beat: number; job: string | null
}
/**
 * 1 kept sentence as the framing panel shows it: where it starts in the video, what is said, a picture of its moment, who it is framed on
 * (or the whole room), how close, and its generated angle with what it cost.
 */
export type PlanKeep = {
  i: number; at: number; text: string; frame: string | null; wide: boolean; ar: number; inCut: boolean
  person: number | null; x: number | null; unsure: boolean; room: boolean; z: (typeof ZOOMS)[number]; soft: boolean
  /** What the director chose, also after a change by hand: the plan marks it. */
  director: { person: number | null; room: boolean; z: (typeof ZOOMS)[number] }
  /** The director's tip for several cameras: the strongest sentence of its part of the story. */
  tip: boolean
  angle: { on: boolean; lag: number; thumb: string | null; video: string | null; frames: string[]; usd: number | null; seconds: number | null } | null
  making: boolean; failed: string | null
  /**
   * The word block of this sentence (null when the video has none): its lines in the order they are said, each with what it is in the
   * block (null: the block stands, this line doesn't), the main word the director had chosen (null: the director chose no block here),
   * the words of the sentence that can be added, whether a picture over the sentence leaves no room for a block, which of the 2 colours
   * the block takes, whether it stands in the cut and if not why (dropped: the finished film couldn't set it, for the reason in why), and
   * the picture of it from the finished film when the film shows exactly these lines.
   */
  word: { lines: { w: string; role: BehindRole | null }[]; director: string | null; options: string[]; blocked: boolean; tone: 0 | 1; state: 'ok' | 'picture' | 'title' | 'close' | 'missing' | 'dropped' | null; why: string | null; frame: string | null } | null
}
export type PlanPerson = { x: number; frame: string | null; count: number; from: number; to: number }
export type Bildplan = {
  variantId: string; orderId: string; index: number; title: string; format: string; duration: number; thumb: string | null; video: string | null
  about: string; read: number; beats: { name: string; from: number; to: number }[]; track: { from: number; to: number; source: PlanSource | 'speaker' }[]
  rows: PlanRow[]; changed: boolean; rendering: boolean; editable: boolean; lang: 'de' | 'en' | 'es'
  keeps: PlanKeep[]; people: PlanPerson[]; lane: { from: number; to: number; who: number | 'room' | 'one' }[]; narrow: number; screen: number
  angleReady: boolean; angles: { count: number; usd: number }
  /** Word blocks behind the head are on for this video: the order asked for them, or the plan has some. */
  words: boolean
  /** How many word blocks stand in the cut as it is now. */
  blocks: number
  /** What the director found when he checked the finished video; null for a video from before the self-check. */
  check: SelfCheck | null
  /** What a note on a place of the video can be read against: whether it has music and captions, its title, and how many versions share this cut. */
  spots: { stamp: string; music: boolean; captions: boolean; title: string; versions: number }
  /** What notes changed that no other part of the plan shows: sentences taken out, music turned, words spelled differently, the title. Each can go back. */
  edits: PlanEdit[]
}
export type PlanEdit = { kind: 'cut'; keep: number; at: number; text: string } | { kind: 'music'; keep: number; at: number; level: MusicLevel; text: string } | { kind: 'spell'; w: string; to: string; count: number } | { kind: 'title'; now: string; was: string }

export type OrderRow = { id: string; user_id: string; project_id: string; status: string; lang: 'de' | 'en' | 'es'; spec: OrderSpec; plan: OrderPlan | null; outputs: OrderOutput[]; updated_at: string }
type ClipRow = { id: string; name: string; folder: string | null; thumbnail_path: string | null; duration: number; width: number; height: number }

export const keyOf = (x: { clips: number[]; video?: number; length?: OrderGroup['length'] }) => `${x.clips.join('+')}|${x.video ?? 0}|${x.length ?? '-'}`

export async function orderOfVariant(userId: string, variantId: string) {
  const { data: v, error } = await db().from('variants').select('id,plan,title,format,duration,thumbnail_path,file_path').eq('id', variantId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  const ref = (v?.plan ?? null) as { order?: string; output?: string } | null
  if (!v || !ref?.order) return null
  const { data: o, error: oe } = await db().from('orders').select('id,user_id,project_id,status,lang,spec,plan,outputs,updated_at').eq('id', ref.order).eq('user_id', userId).maybeSingle()
  if (oe) throw oe
  if (!o) return null
  const order = o as OrderRow
  // The version this cut is, or (after it was cut again) the one that took its place.
  let index = order.outputs.findIndex((x) => x.variantId === variantId)
  if (index < 0) index = order.outputs.findIndex((x) => x.key === ref.output)
  if (index < 0) return null
  const out = order.outputs[index]
  const gi = order.plan?.groups.findIndex((g) => keyOf(g) === keyOf(out)) ?? -1
  type V = { id: string; plan: { words?: { at: number; text: string; role?: string }[]; missed?: { at: number; why: string }[]; check?: unknown } | null; title: string; format: string; duration: number; thumbnail_path: string | null; file_path: string }
  // After a new cut the version is another video: the plan shows and plays that one, even when it was opened from the old one.
  let current = v as V
  if (out.variantId && out.variantId !== variantId) {
    const { data: now } = await db().from('variants').select('id,plan,title,format,duration,thumbnail_path,file_path').eq('id', out.variantId).eq('user_id', userId).maybeSingle()
    if (now) current = now as V
  }
  return { v: current, order, index, out, gi, group: gi >= 0 ? order.plan!.groups[gi] : null }
}

/**
 * The videos of a list that have a picture plan to open: a version the director cut and whose cut is stored sentence by sentence. Older
 * versions, cut before the plan was kept, have none: the gallery doesn't offer them a plan that would stay empty.
 */
export async function withPlan(userId: string, rows: { id: string; plan: unknown }[]): Promise<Set<string>> {
  const refs = rows.map((r) => ({ id: r.id, ref: (r.plan ?? null) as { order?: string; output?: string } | null })).filter((r) => typeof r.ref?.order === 'string')
  const ids = [...new Set(refs.map((r) => r.ref!.order!))]
  const out = new Set<string>()
  if (!ids.length) return out
  const { data, error } = await db().from('orders').select('id,outputs,plan').eq('user_id', userId).in('id', ids)
  if (error) throw error
  const orders = new Map((data as Pick<OrderRow, 'id' | 'outputs' | 'plan'>[]).map((o) => [o.id, o]))
  for (const r of refs) {
    const o = orders.get(r.ref!.order!)
    if (!o?.plan) continue
    let i = o.outputs.findIndex((x) => x.variantId === r.id)
    if (i < 0) i = o.outputs.findIndex((x) => x.key === r.ref!.output)
    const g = i >= 0 ? o.plan.groups.find((x) => keyOf(x) === keyOf(o.outputs[i])) : undefined
    if (g?.cut) out.add(r.id)
  }
  return out
}

/** Where a picture comes from, as the plan shows it. */
export function sourceOf(b: Picture, id: string | undefined, speaking: Set<string>): PlanSource {
  if (b.kind === 'graphic') return 'graf'
  if (b.kind === 'gap' || b.kind === 'search') return 'gap'
  if (!id) return 'gap'
  if (id.startsWith('x:job-')) return 'gen'
  if (id.startsWith('x:')) return 'free'
  return speaking.has(id) ? 'same' : 'med'
}

export async function loadBildplan(userId: string, variantId: string): Promise<Bildplan | null> {
  const found = await orderOfVariant(userId, variantId)
  if (!found) return null
  const { v, order, index, out, group } = found
  const cut: GroupCut | undefined = group?.cut
  const extras: Record<string, Extra> = group?.extras ?? {}
  const plan: CutPlan | undefined = cut?.plan
  const ids = cut ? cut.all : group?.sources ?? []
  const own = ids.filter((id) => !id.startsWith('x:'))
  const { data: clipData } = own.length ? await db().from('source_clips').select('id,name,folder,thumbnail_path,duration,width,height').eq('user_id', userId).in('id', own) : { data: [] }
  const clips = (clipData ?? []) as ClipRow[]
  const speaking = new Set(plan ? plan.keep.map((k) => ids[k.clip]) : [])
  const { data: readData } = speaking.size ? await db().from('clip_readings').select('clip_id,words').in('clip_id', [...speaking].filter((x) => x && !x.startsWith('x:'))) : { data: [] }
  const reads = (readData ?? []) as { clip_id: string; words: Parameters<typeof sentences>[0] }[]
  const frames: OrderFrames = order.plan?.frames ?? {}

  // Every picture needs a picture of itself: a frame of its moment, the clip's own thumbnail, or the preview of a found clip.
  const want = new Set<string>()
  const thumbOf = (id: string | undefined, from: number) => {
    if (!id) return null
    const p = extras[id]?.preview ?? frameAt(frames, id, from) ?? clips.find((c) => c.id === id)?.thumbnail_path ?? null
    if (p) want.add(p)
    return p
  }
  const nameOf = (id: string | undefined) => (id ? (extras[id] ? '' : clips.find((c) => c.id === id)?.name ?? '') : '')
  const folderOf = (id: string | undefined) => (id ? clips.find((c) => c.id === id)?.folder ?? null : null)

  const parts = group?.parts ?? []
  const track: Bildplan['track'] = []
  const rows: PlanRow[] = []
  let t = 0
  const keepAt = new Map<number, number>()
  for (const p of parts) {
    const d = p.to - p.from
    if (p.keep !== undefined && !keepAt.has(p.keep)) keepAt.set(p.keep, t)
    const b = plan && p.pic !== undefined ? plan.broll[p.pic] : undefined
    const id = b?.clip !== undefined ? ids[b.clip] : undefined
    const source: PlanSource | null = b ? sourceOf(b, id, speaking) : null
    track.push({ from: t, to: t + d, source: source ?? 'speaker' })
    if (b && source && p.pic !== undefined) {
      const k = plan!.keep[b.at]
      const sentence = k ? sentences(reads.find((r) => r.clip_id === ids[k.clip])?.words ?? [])[k.s]?.text ?? '' : ''
      const shows = source === 'graf' || source === 'gap'
      rows.push({
        pic: p.pic, at: t, to: t + d, quote: sentence, idea: b.idea, why: b.why, form: shows ? 'graphic' : b.form, source, folder: folderOf(id), name: nameOf(id),
        thumb: shows ? null : thumbOf(id, b.from), graphic: b.graphic ?? null, credit: id && extras[id]?.credit.name ? extras[id].credit : null,
        alts: b.alts.map((a, n) => ({ n, clipId: ids[a.clip], from: a.from, source: sourceOf({ ...b, kind: 'clip' }, ids[a.clip], speaking), name: nameOf(ids[a.clip]), thumb: thumbOf(ids[a.clip], a.from) })).filter((a) => !!a.clipId),
        beat: 0, job: b.job ?? null,
      })
    }
    t += d
  }

  // Who is in the picture: every kept sentence with its moment, its person and how close it is framed.
  const narrow = Math.min(...order.spec.formats.map((f) => FORMATS[f].width / FORMATS[f].height))
  const jobs = group ? await anglesOf(order.id, keyOf(group)) : []
  const keepList = plan?.keep ?? []
  const arOf = (id: string | undefined) => { const c = clips.find((x) => x.id === id); return c ? Number(c.width) / Math.max(1, Number(c.height)) : 16 / 9 }
  const wideOf = (k: (typeof keepList)[number]) => arOf(ids[k.clip]) > narrow + 0.1
  const people = peopleOf(keepList.filter((k) => wideOf(k) && !k.room && k.x !== undefined).map((k) => k.x!))
  const textOf = (k: (typeof keepList)[number]) => sentences(reads.find((r) => r.clip_id === ids[k.clip])?.words ?? [])[k.s]
  // A sentence as its captions show it, with the spelling a note gave it.
  const shownText = (k: (typeof keepList)[number]) => { const s = textOf(k); return !s ? '' : k.fix?.length ? spellWords(s.words, [{ s: 0, fix: k.fix }]).map((w) => w.w).join(' ') : s.text }
  // Where a sentence starts in the video: its own stretch, or (where sentences run together as 1 stretch) inside the stretch that holds it.
  const starts: number[] = []
  parts.reduce((n, p) => (starts.push(n), n + p.to - p.from), 0)
  const timeOf = (i: number, id: string, from: number | undefined) => {
    if (keepAt.has(i)) return keepAt.get(i)!
    if (from === undefined) return null
    const j = parts.findIndex((p) => group?.sources[p.source] === id && from >= p.from - 0.1 && from < p.to)
    return j >= 0 ? starts[j] + Math.max(0, from - parts[j].from) : null
  }
  // Word blocks behind the head: where each stands in this cut, what every line is in it, and for a block that does not stand, why.
  const wordsOn = !!order.spec.behind || !!plan?.behind?.some((b) => b.w)
  const wordsOfClip = (id: string) => reads.find((r) => r.clip_id === id)?.words ?? []
  const after = group?.title ? TITLE_SECONDS : 0
  const standing = group && plan ? behindOf(group, parts, wordsOfClip, after) : []
  const rendered = v.plan?.words ?? [], missed = v.plan?.missed ?? []
  // While nothing was changed since the cut, the finished film says what stands: a line the room above the head had no space for, or a
  // block the film couldn't set, is shown as missing. After a change the plan shows what the next cut will make.
  const asCut = !order.outputs.some((x) => keyOf(x) === keyOf(out) && x.changed)
  const wordOf = (i: number): PlanKeep['word'] => {
    if (!wordsOn || !plan || !group) return null
    const own = (plan.behind ?? []).filter((x) => x.at === i && plainWord(x.w)), said = textOf(plan.keep[i])?.words ?? []
    // Where a line is said in its sentence: the plan lists the lines in that order and shows them as they are said. A line that is no
    // longer said there goes last.
    const where = (w: string) => {
      const want = w.split(/\s+/).map(plainWord).filter(Boolean)
      const n = said.findIndex((_, j) => want.every((x, k) => said[j + k] && plainWord(said[j + k].w) === x))
      return { n: n < 0 ? Infinity : n, text: n < 0 ? shownWord(w) : shownWord(said.slice(n, n + want.length).map((x) => x.w).join(' ')) }
    }
    const ordered = own.map((x) => ({ x, ...where(x.w) })).sort((a, b) => a.n - b.n)
    const wins = standing.filter((x) => x.lines.some((l) => l.at === i))
    const shown = wins.flatMap((x) => x.lines).filter((l) => l.at === i)
    const film = rendered.filter((x) => x.at === i), lost = missed.find((x) => x.at === i)
    const inFilm = asCut && wins.length > 0 && film.length > 0
    // A block that stands shows each line as the film shows it; a block that doesn't, as it would stand: only 1 line trails after the
    // main word.
    const would = behindRoles(ordered.map((o) => ({ text: o.x.w, main: o.x.main }))), alone = would.map((r, n) => (r === 'ghost' && would.indexOf('ghost') !== n ? null : r))
    const roleOf = (o: (typeof ordered)[number], n: number): BehindRole | null => {
      if (inFilm) {
        const f = film.find((x) => plainWord(x.text) === plainWord(o.x.w))
        return f ? ((f.role as BehindRole | undefined) ?? shown.find((l) => plainWord(l.text) === plainWord(o.x.w))?.role ?? null) : null
      }
      return wins.length ? shown.find((l) => plainWord(l.text) === plainWord(o.x.w))?.role ?? null : alone[n]
    }
    const lines = ordered.map((o, n) => ({ w: o.text, role: roleOf(o, n) }))
    const hand = (plan.behind ?? []).find((x) => x.at === i && x.d !== undefined), main = hand ? hand.d ?? null : blockMain(plan, i)
    // Short filler (que, und, the) is not offered; numbers are. A word that already stands in the block isn't offered again.
    const taken = new Set(own.flatMap((x) => x.w.split(/\s+/).map(plainWord))), seen = new Set<string>()
    const options = lines.length >= BEHIND.lines ? [] : said.map((x) => shownWord(x.w)).filter((x) => { const k = plainWord(x); if (!k || (k.length < 4 && !/\d/.test(k)) || seen.has(k) || taken.has(k)) return false; seen.add(k); return true })
    const blocked = (plan.broll ?? []).some((p) => p.at === i)
    let state: NonNullable<PlanKeep['word']>['state'] = null, why: string | null = null
    if (own.length) {
      if (wins.length && asCut && lost && !film.length) { state = 'dropped'; why = lost.why }
      else if (wins.length) state = 'ok'
      else if (blocked) state = 'picture'
      else {
        const solo = behindOf({ ...group, cut: { ...group.cut!, plan: { ...plan, behind: own } } }, parts, wordsOfClip)
        state = !solo.length ? 'missing' : solo[0].from < after ? 'title' : 'close'
      }
    }
    // The picture from the finished film: as cut, whenever the film shows the block; after a change, only while the film shows exactly
    // these lines, each as what it is in the block.
    const key = (l: { text: string; role?: string | null }) => `${plainWord(l.text)}:${l.role ?? ''}`
    const roles = film.every((x) => x.role)
    const same = !!film.length && film.length === shown.length && shown.every((l) => film.some((x) => (roles ? key(x) === key(l) : plainWord(x.text) === plainWord(l.text))))
    const frame = state === 'ok' && (inFilm || same) ? wordFrame(userId, v.id, i) : null
    if (frame) want.add(frame)
    return { lines, director: main === null ? null : shownWord(main), options, blocked, tone: wins[0]?.tone ?? 0, state, why, frame }
  }
  const keeps: PlanKeep[] = keepList.map((k, i) => {
    const id = ids[k.clip], sent = textOf(k), mid = sent ? (sent.from + sent.to) / 2 : 0, at = k.off ? null : timeOf(i, id, sent?.from)
    const frame = k.f ?? frameAt(frames, id, mid) ?? clips.find((c) => c.id === id)?.thumbnail_path ?? null
    if (frame) want.add(frame)
    const job = jobs.find((j) => j.keep === i)
    const doneJob = k.angle ? jobs.find((j) => j.keep === i && j.status === 'done' && ids[k.angle!.clip] === `x:angle-${j.id}`) : undefined
    const angleExtra = k.angle ? extras[ids[k.angle.clip]] : undefined
    const angleThumb = angleExtra?.preview ?? null, angleVideo = angleExtra?.path ?? null, angleFrames = doneJob?.frames ?? []
    for (const p of [angleThumb, angleVideo, ...angleFrames]) if (p) want.add(p)
    const wide = wideOf(k), z = k.room ? 1 : k.z ?? 1
    const near = (n: number) => ZOOMS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))
    const zl = near(z)
    const dd = k.d ?? { x: k.x, z: k.z, room: k.room }
    const h = Number(clips.find((c) => c.id === id)?.height ?? 1080)
    return {
      i, at: at ?? -1, text: shownText(k), frame, wide, ar: arOf(id), inCut: at !== null,
      person: wide && !k.room ? personAt(people, k.x) : null, x: k.x ?? null, unsure: !!k.u, room: !!k.room, z: zl,
      soft: zl === 2 && h <= 1080 && !(k.angle && !k.angle.off),
      director: { person: wide && !dd.room ? personAt(people, dd.x) : null, room: !!dd.room, z: dd.room ? 1 : near(dd.z ?? 1) },
      tip: false,
      angle: k.angle ? { on: !k.angle.off, lag: k.angle.lag, thumb: angleThumb, video: angleVideo, frames: angleFrames, usd: doneJob ? Number(doneJob.usd) : null, seconds: doneJob ? Number(doneJob.seconds) : null } : null,
      making: !!k.angleJob, failed: !k.angleJob && !k.angle && job?.status === 'failed' ? job.error ?? 'failed' : null,
      word: wordOf(i),
    }
  })
  // The parts of the story start where their first sentence plays in the video, also inside a stretch that holds several sentences.
  const spans = beatSpans(plan?.story?.beats ?? [], new Map(keeps.filter((k) => k.inCut).map((k) => [k.i, k.at])), t)
  for (const r of rows) spans.forEach((b, i) => { if (b.from <= r.at + 0.01) r.beat = i })
  // The director's tips for several cameras: in every part of the story, the sentence it moved in on (its strong moment) that no
  // picture covers and that lasts long enough; at most 3, never where cameras are already there.
  const pictured = new Set((plan?.broll ?? []).map((b) => b.at))
  const strong = (k: PlanKeep) => k.inCut && !k.angle && !k.making && !pictured.has(k.i) && (plan?.zoom.includes(k.i) || (keepList[k.i].d?.z ?? 1) > 1.2) && (textOf(keepList[k.i])?.to ?? 0) - (textOf(keepList[k.i])?.from ?? 0) >= 1.2
  const bounds = (plan?.story?.beats ?? []).map((b) => b.at).sort((a, b) => a - b)
  const groupsOf = bounds.length ? bounds.map((a, n) => keeps.filter((k) => k.i >= a && k.i < (bounds[n + 1] ?? Infinity))) : [keeps]
  for (const g of groupsOf.slice(0, 3)) { const k = g.find(strong); if (k) k.tip = true }
  const peopleOut: PlanPerson[] = people.map((x, n) => {
    const mine = keeps.filter((k) => k.person === n && k.inCut)
    return { x, frame: mine[0]?.frame ?? null, count: mine.length, from: mine.length ? Math.min(...mine.map((k) => k.at)) : 0, to: 0 }
  })
  const lane: Bildplan['lane'] = []
  let lt = 0
  for (const p of parts) {
    const d = p.to - p.from, k = p.keep !== undefined ? keeps[p.keep] : undefined
    const who: number | 'room' | 'one' = !k || !k.wide ? 'one' : k.room ? 'room' : k.person ?? 'one'
    const last = lane.at(-1)
    if (last && last.who === who) last.to = lt + d
    else lane.push({ from: lt, to: lt + d, who })
    lt += d
  }
  for (const pp of peopleOut) pp.to = lane.filter((l) => l.who === peopleOut.indexOf(pp)).reduce((n, l) => Math.max(n, l.to), 0)
  const done = jobs.filter((j) => j.status === 'done')

  const paths = [...want, ...(v.thumbnail_path ? [v.thumbnail_path] : []), v.file_path].filter((p) => p.startsWith(`${userId}/`))
  const { data: signedData } = paths.length ? await db().storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600) : { data: [] }
  const url = (p: string | null) => (p ? signedData?.find((s) => s.path === p)?.signedUrl ?? null : null)
  for (const r of rows) { r.thumb = url(r.thumb); for (const a of r.alts) a.thumb = url(a.thumb) }
  for (const k of keeps) { if (k.word) k.word.frame = url(k.word.frame); k.frame = url(k.frame); if (k.angle) { k.angle.thumb = url(k.angle.thumb); k.angle.video = url(k.angle.video); k.angle.frames = k.angle.frames.map(url).filter((f): f is string => !!f) } }
  for (const pp of peopleOut) pp.frame = url(pp.frame)
  const read = [...speaking].reduce((n, id) => n + Number(clips.find((c) => c.id === id)?.duration ?? 0), 0)
  const siblings = order.outputs.filter((x) => keyOf(x) === keyOf(out))
  // Where a sentence that was taken out would play: at the next one that still does.
  const later = (i: number) => keeps.find((k) => k.i > i && k.inCut)?.at ?? t
  const edits: PlanEdit[] = keepList.flatMap((k, i): PlanEdit[] => (k.off ? [{ kind: 'cut', keep: i, at: later(i), text: shownText(k) }] : k.mus && keeps[i].inCut ? [{ kind: 'music', keep: i, at: keeps[i].at, level: k.mus, text: shownText(k) }] : []))
  const spelled = new Map<string, Extract<PlanEdit, { kind: 'spell' }>>()
  for (const f of keepList.flatMap((k) => k.fix ?? [])) { const e = spelled.get(`${f.w}>${f.to}`); if (e) e.count++; else spelled.set(`${f.w}>${f.to}`, { kind: 'spell', w: f.w, to: f.to, count: 1 }) }
  edits.push(...spelled.values())
  if (plan?.title0 !== undefined && plan.title0 !== plan.title) edits.push({ kind: 'title', now: plan.title, was: plan.title0 })
  const rendering = siblings.some((x) => x.status === 'queued' || x.status === 'rendering')
  return {
    variantId, orderId: order.id, index, title: v.title, format: v.format, duration: Number(v.duration), thumb: url(v.thumbnail_path), video: url(v.file_path),
    about: plan?.story?.about ?? '', read, beats: spans, track, rows,
    changed: siblings.some((x) => x.changed), rendering, editable: !!cut && order.status !== 'running' && !rendering, lang: order.lang,
    keeps, people: peopleOut, lane, narrow, screen: FORMATS[out.format as keyof typeof FORMATS] ? FORMATS[out.format as keyof typeof FORMATS].width / FORMATS[out.format as keyof typeof FORMATS].height : narrow, angleReady: angleReady(), angles: { count: done.length, usd: Math.round(done.reduce((n, j) => n + Number(j.usd), 0) * 100) / 100 },
    words: wordsOn, blocks: keeps.filter((k) => k.word?.state === 'ok').length,
    check: readCheck(v.plan?.check),
    spots: { stamp: plan ? planStamp(plan) : '', music: !!order.spec.musicId, captions: !!out.style, title: group?.title ?? '', versions: siblings.length }, edits,
  }
}

/** Writes the order again only if nobody wrote in between; otherwise reads it again and repeats the change. */
export async function changeOrder(userId: string, orderId: string, fn: (o: OrderRow) => Promise<Partial<OrderRow> | null>) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await db().from('orders').select('id,user_id,project_id,status,lang,spec,plan,outputs,updated_at').eq('id', orderId).eq('user_id', userId).single()
    if (error) throw error
    const o = data as OrderRow
    const patch = await fn(o)
    if (!patch) return o
    const next = new Date(Math.max(Date.now(), Date.parse(o.updated_at) + 1)).toISOString()
    const { data: done, error: we } = await db().from('orders').update({ ...patch, updated_at: next }).eq('id', orderId).eq('updated_at', o.updated_at).select('id')
    if (we) throw we
    if (done?.length) return { ...o, ...patch }
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120))
  }
  throw new Error('order_busy')
}

/** Rebuilds 1 video of the order from its changed plan and marks all its versions as changed. */
export async function rebuildVideo(userId: string, o: OrderRow, gi: number, plan: CutPlan, extras?: Record<string, Extra>, all?: string[]): Promise<Partial<OrderRow>> {
  const g = o.plan!.groups[gi]
  const cut: GroupCut = { ...g.cut!, plan, ...(all ? { all } : {}) }
  const ex = extras ?? g.extras ?? {}
  const { all: list, cutClips } = await cutClipsOf(userId, cut, ex)
  const next = groupOf({ ...o.spec, broll: true }, plan, list, cutClips, ex, cut.limit, { clips: g.clips, video: g.video, length: g.length })
  const groups = o.plan!.groups.map((x, i) => (i === gi ? next : x))
  // Only a change the film shows asks for a new cut; a gap that keeps its graphic looks the same.
  const said = (p: CutPlan) => (p.behind ?? []).filter((b) => b.w).map((b) => JSON.stringify([b.at, plainWord(b.w), !!b.main])).sort()
  // The music over a sentence and the spelling of its captions don't move the cut, but the film shows them.
  const heard = (p: CutPlan) => p.keep.map((k) => (k.off ? 0 : [k.mus ?? '', k.fix ?? []]))
  const shows = JSON.stringify([next.parts, next.sources, next.title, said(plan), heard(plan)]) !== JSON.stringify([g.parts, g.sources, g.title, g.cut ? said(g.cut.plan) : [], g.cut ? heard(g.cut.plan) : []])
  return { plan: { ...o.plan!, groups }, outputs: o.outputs.map((x) => (shows && keyOf(x) === keyOf(g) ? { ...x, changed: true } : x)) }
}

export async function changePicture(userId: string, variantId: string, pic: number, change: PictureChange) {
  const found = await orderOfVariant(userId, variantId)
  if (!found || found.gi < 0 || !found.group?.cut) throw new Error('plan_missing')
  const gi = found.gi
  await changeOrder(userId, found.order.id, async (o) => {
    if (o.status === 'running') throw new Error('order_running')
    const g = o.plan!.groups[gi]
    if (!g?.cut) throw new Error('plan_missing')
    // While this video is being cut again, a change would miss the cut that is running and then count as done.
    if (o.outputs.some((x) => keyOf(x) === keyOf(g) && (x.status === 'queued' || x.status === 'rendering'))) throw new Error('order_rendering')
    const speakingIdx = new Set(g.cut.plan.keep.map((k) => k.clip))
    return rebuildVideo(userId, o, gi, applyChange(g.cut.plan, pic, change, speakingIdx))
  })
}

/** Frames 1 kept sentence differently: another person, the whole room, closer or wider, its angle on or off, its lips a frame earlier or later. */
export async function changeKeep(userId: string, variantId: string, keep: number, change: KeepChange) {
  const found = await orderOfVariant(userId, variantId)
  if (!found || found.gi < 0 || !found.group?.cut) throw new Error('plan_missing')
  const gi = found.gi
  await changeOrder(userId, found.order.id, async (o) => {
    if (o.status === 'running') throw new Error('order_running')
    const g = o.plan!.groups[gi]
    if (!g?.cut) throw new Error('plan_missing')
    if (o.outputs.some((x) => keyOf(x) === keyOf(g) && (x.status === 'queued' || x.status === 'rendering'))) throw new Error('order_rendering')
    // Every line of a word block must be said in its sentence, word after word as it stands: only there the film can show it.
    if (change.kind === 'words' && change.lines.length) {
      const { cutClips } = await cutClipsOf(userId, g.cut, g.extras ?? {})
      const k = g.cut.plan.keep[keep], words = (k ? cutClips[k.clip]?.sentences[k.s]?.words : undefined) ?? []
      const said = (line: string) => { const want = line.split(/\s+/).map(plainWord).filter(Boolean); return want.length > 0 && words.some((_, j) => want.every((x, n) => words[j + n] && plainWord(words[j + n].w) === x)) }
      if (!change.lines.every((l) => said(l.w))) throw new Error('word_missing')
    }
    return rebuildVideo(userId, o, gi, applyKeepChange(g.cut.plan, keep, change))
  })
}

/** What a note on this video can be checked against: the people in it, whether it has music and captions, and what every sentence says. */
export async function spotContext(userId: string, o: Pick<OrderRow, 'spec'>, g: OrderGroup, style: string | null): Promise<SpotContext> {
  const { cutClips } = await cutClipsOf(userId, g.cut!, g.extras ?? {})
  const { data } = await db().from('source_clips').select('id,width,height').eq('user_id', userId).in('id', g.cut!.all.filter((id) => !id.startsWith('x:')))
  const narrow = Math.min(...o.spec.formats.map((f) => FORMATS[f].width / FORMATS[f].height))
  const wide = new Set((data ?? []).filter((c) => Number(c.width) / Math.max(1, Number(c.height)) > narrow + 0.1).map((c) => c.id as string))
  const keep = g.cut!.plan.keep
  return {
    // The same people, in the same order, as the plan shows them.
    people: peopleOf(keep.filter((k) => wide.has(g.cut!.all[k.clip]) && !k.room && k.x !== undefined).map((k) => k.x!)),
    music: !!o.spec.musicId, captions: !!style, speaking: new Set(keep.map((k) => k.clip)),
    words: (i) => (keep[i] ? cutClips[keep[i].clip]?.sentences[keep[i].s]?.words ?? [] : []),
  }
}

/** Puts the changes of all notes into the plan at once, or none of them. The notes must have been read against the plan as it is now. */
export async function changeBySpots(userId: string, variantId: string, stamp: string | null, changes: SpotChange[]) {
  const found = await orderOfVariant(userId, variantId)
  if (!found || found.gi < 0 || !found.group?.cut) throw new Error('plan_missing')
  const gi = found.gi
  await changeOrder(userId, found.order.id, async (o) => {
    if (o.status === 'running') throw new Error('order_running')
    const g = o.plan!.groups[gi]
    if (!g?.cut) throw new Error('plan_missing')
    if (o.outputs.some((x) => keyOf(x) === keyOf(g) && (x.status === 'queued' || x.status === 'rendering'))) throw new Error('order_rendering')
    if (stamp !== null && planStamp(g.cut.plan) !== stamp) throw new Error('plan_changed')
    return rebuildVideo(userId, o, gi, applySpots(g.cut.plan, changes, await spotContext(userId, o, g, found.out.style)))
  })
}

/** The versions of this video that are cut again: every format and caption style of it. */
export async function queueAgain(userId: string, variantId: string): Promise<{ orderId: string; indexes: number[] }> {
  const found = await orderOfVariant(userId, variantId)
  if (!found) throw new Error('plan_missing')
  let indexes: number[] = []
  await changeOrder(userId, found.order.id, async (o) => {
    if (o.status === 'running') throw new Error('order_running')
    const key = keyOf(found.out)
    indexes = o.outputs.map((x, i) => (keyOf(x) === key && x.status !== 'queued' && x.status !== 'rendering' ? i : -1)).filter((i) => i >= 0)
    if (!indexes.length) return null
    return { outputs: o.outputs.map((x, i) => (indexes.includes(i) ? { ...x, status: 'queued' as const, error: null } : x)) }
  })
  return { orderId: found.order.id, indexes }
}

/** Where a gap of the plan stands: its picture, its order and the job that will fill it. */
export async function gapOf(userId: string, variantId: string, pic: number) {
  const found = await orderOfVariant(userId, variantId)
  const b = found?.group?.cut?.plan.broll[pic]
  if (!found || !b) throw new Error('picture_missing')
  return { found, b }
}

/** Remembers the job that makes the picture, so the plan shows it as being made. */
export async function markJob(userId: string, orderId: string, gi: number, pic: number, job: string) {
  await changeOrder(userId, orderId, async (o) => {
    const g = o.plan?.groups[gi]
    if (!g?.cut?.plan.broll[pic]) throw new Error('picture_missing')
    const broll = g.cut.plan.broll.map((x, i) => (i === pic ? { ...x, job } : x))
    const groups = o.plan!.groups.map((x, i) => (i === gi ? { ...x, cut: { ...g.cut!, plan: { ...g.cut!.plan, broll } } } : x))
    return { plan: { ...o.plan!, groups } }
  })
}

/** How the job for a picture stands: done with a clip, failed, or still being made. */
export async function jobState(jobId: string): Promise<'done' | 'failed' | 'wait'> {
  const { data: tries } = await db().from('tries').select('id').eq('job_id', jobId).limit(1)
  if (tries?.length) return 'done'
  const { data: j } = await db().from('production_jobs').select('status').eq('id', jobId).maybeSingle()
  if (!j || ['needs_juan', 'failed', 'cancelled'].includes(String(j.status))) return 'failed'
  return 'wait'
}

/** Puts the generated clip into the plan as the picture's footage; a failed job leaves the picture as its graphic. */
export async function attachJob(orderId: string, groupKey: string, pic: number, jobId: string, done: boolean) {
  const { data: o0 } = await db().from('orders').select('user_id').eq('id', orderId).single()
  const userId = String(o0?.user_id)
  const { data: t } = done ? await db().from('tries').select('file_path,thumbnail_path').eq('job_id', jobId).order('created_at', { ascending: false }).limit(1).maybeSingle() : { data: null }
  const { data: j } = await db().from('production_jobs').select('parameters').eq('id', jobId).maybeSingle()
  const params = (j?.parameters ?? {}) as { aspect_ratio?: string; duration?: number }
  await changeOrder(userId, orderId, async (o) => {
    const gi = o.plan?.groups.findIndex((g) => keyOf(g) === groupKey) ?? -1
    const g = gi >= 0 ? o.plan!.groups[gi] : null
    if (!g?.cut?.plan.broll[pic]) return null
    const id = `x:job-${jobId}`
    const all = g.cut.all.includes(id) ? g.cut.all : [...g.cut.all, id]
    const vertical = (params.aspect_ratio ?? '9:16') === '9:16'
    const extras = t?.file_path ? { ...(g.extras ?? {}), [id]: { path: String(t.file_path), preview: (t.thumbnail_path as string | null) ?? null, width: vertical ? 1080 : 1920, height: vertical ? 1920 : 1080, duration: Number(params.duration ?? 4), name: 'generated', credit: { name: '', url: '' } } } : g.extras ?? {}
    const broll = g.cut.plan.broll.map((x, i) => {
      if (i !== pic) return x
      const rest = { ...x, job: undefined }
      return t?.file_path ? { ...rest, kind: 'clip' as const, clip: all.indexOf(id), from: 0, form: rest.form === 'graphic' ? ('full' as const) : rest.form } : rest
    })
    return rebuildVideo(userId, o, gi, { ...g.cut.plan, broll }, extras, all)
  })
}
