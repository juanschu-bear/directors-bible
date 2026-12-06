import { applyCut, emptyCut, type CutEvent, type CutState, type CutStep, type Txt } from './cut-events'

/**
 * Director's Cut: the directors at the cutting table.
 * Every event of the cut is the work of 1 of 7 small directors. This file says who does what and where on the table,
 * so the page only has to draw them. Nobody moves unless the cut reported something: an idle table stands still.
 * Pure, so the browser and the tests share it.
 */
export const CREW = ['runner', 'cut', 'voice', 'music', 'caps', 'fx', 'check'] as const
export type Role = (typeof CREW)[number]
/** The strips on the table, from top to bottom. The shelf is the film store above the table, where the runner fetches clips. */
export const LANES = ['pic', 'sound', 'voice', 'music', 'caps', 'fx'] as const
export type Lane = (typeof LANES)[number]
export type Spot = { lane: Lane | 'shelf'; x: number }
/** A ready-made sentence of the page (filled with numbers), or text the cut wrote itself. */
export type ActText = { key: string; v?: Record<string, string | number> } | { txt: Txt }
export type Director = {
  role: Role
  /** Where the director stands, and where he came from: the page draws the walk and the trail between the 2. */
  at: Spot; from: Spot
  /** The event that moved him last; 0 while he has not worked yet. */
  seq: number
  /** How many events were his work. */
  done: number
  text: ActText | null
  /** A clip under the arm, on the way from the film store to the table. */
  carry: string | null
}
/** `head` is the second of the film the table worked on last; nothing before the film has a length. */
export type Walk = { role: Role; from: Spot; at: Spot; seq: number }
/** How many of the last walks still glow on the table. */
export const TRAIL = 14
export type Room = { state: CutState; crew: Director[]; last: Role | null; head: number | null; headSeq: number; trail: Walk[] }

const HOME: Record<Role, Spot> = { runner: { lane: 'shelf', x: .04 }, cut: { lane: 'pic', x: .08 }, voice: { lane: 'voice', x: .13 }, music: { lane: 'music', x: .08 }, caps: { lane: 'caps', x: .13 }, fx: { lane: 'fx', x: .08 }, check: { lane: 'pic', x: .96 } }
const STEP_ROLE: Record<CutStep, Role> = { material: 'runner', listen: 'voice', select: 'voice', pauses: 'voice', timeline: 'cut', music: 'music', check: 'check', deliver: 'check' }
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const unit = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
const len = (v: unknown) => (Array.isArray(v) ? v.length : 0)
/** A spot for work that has no place in time: the same event always lands on the same spot, and 2 events in a row never on the same one. */
const scatter = (seq: number) => .08 + ((seq * 0.6180339887) % 1) * .84

const clockText = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` }
export const filmLength = (s: CutState) => (s.duration > 0 ? s.duration : Math.max(1, ...s.pic.map((b) => b.at + b.dur)))

type Act = { role: Role; at: Spot; text: ActText | null; carry?: string | null }
/** Whose work an event is, where on the table it happens and what he says about it. `s` is the picture after the event. */
export function actOf(e: CutEvent, s: CutState, prev: Director[]): Act | null {
  const d = e.data, total = filmLength(s), voice = s.voice?.duration || Math.max(1, ...s.sentences.map((x) => x.t))
  const on = (lane: Lane, t: number, whole = total): Spot => ({ lane, x: unit(t / whole) })
  const span = () => num(d.at) + num(d.dur) / 2
  const stay = (role: Role) => prev.find((p) => p.role === role)!.at
  switch (e.kind) {
    case 'clips': return { role: 'runner', at: HOME.runner, text: { key: 'clips', v: { n: s.clips.length } } }
    case 'place':
      if (d.lane === 'sound') return { role: 'voice', at: on('sound', span()), text: { key: 'placeSound' } }
      if (d.lane === 'voice') return { role: 'voice', at: on('voice', span()), text: { key: 'placeVoice' } }
      return typeof d.frame === 'string' ? { role: 'runner', at: on('pic', span()), text: { key: 'placePic', v: { n: s.pic.length } }, carry: d.frame } : { role: 'cut', at: on('pic', span()), text: { key: 'placeCard' } }
    case 'voice': return { role: 'voice', at: on('voice', .5, 1), text: { key: 'heard' } }
    case 'sentences': return { role: 'voice', at: on('voice', s.sentences.at(-1)?.t ?? 0, voice), text: { key: 'sentences', v: { n: s.sentences.length } } }
    case 'use': return { role: 'voice', at: { lane: 'voice', x: scatter(e.seq) }, text: { key: 'use', v: { n: s.sentences.filter((x) => x.use).length } } }
    case 'gap_cut': { const g = s.gaps[num(d.i, -1)]; return { role: 'voice', at: g ? on('voice', (g[0] + g[1]) / 2, voice) : stay('voice'), text: { key: 'gapCut', v: { n: s.gone.length } } } }
    case 'gaps': return { role: 'voice', at: on('voice', s.gaps.at(-1)?.[0] ?? 0, voice), text: { key: 'gaps', v: { n: s.gaps.length } } }
    case 'tighten': return { role: 'voice', at: { lane: 'voice', x: scatter(e.seq) }, text: { key: 'tighten' } }
    case 'timeline': return { role: 'cut', at: { lane: 'pic', x: .5 }, text: { key: 'timeline' } }
    case 'clear': return { role: 'cut', at: { lane: 'pic', x: .5 }, text: { key: 'clear' } }
    // The last pass of the render: the captions go in second by second, or picture and sound are finished second by second.
    case 'burn': return d.caps === true ? { role: 'caps', at: on('caps', num(d.t)), text: { key: 'burnCaps', v: { x: clockText(num(d.t)) } } } : { role: 'check', at: on('pic', num(d.t)), text: { key: 'burnPic', v: { x: clockText(num(d.t)) } } }
    case 'cut_part': { const b = s.pic[num(d.index, -1)]; return { role: 'cut', at: b ? on('pic', b.at + b.dur / 2) : stay('cut'), text: { key: 'cutPart', v: { n: num(d.index) + 1, of: s.pic.length } } } }
    case 'snap': return { role: 'cut', at: { lane: 'pic', x: scatter(e.seq) }, text: { key: 'snap' } }
    case 'trim': { const b = s.pic[num(d.index, -1)]; return { role: 'cut', at: b ? on('pic', b.at + b.dur / 2) : stay('cut'), text: { key: d.beat === true ? 'trimBeat' : 'trim', v: { n: num(d.index) + 1 } } } }
    case 'replace': { const b = s.pic[num(d.index, -1)]; return { role: 'cut', at: b ? on('pic', b.at + b.dur / 2) : stay('cut'), text: { key: 'replace' } } }
    case 'music': return { role: 'music', at: { lane: 'music', x: .12 }, text: s.music ? { txt: s.music.name } : null }
    case 'mix': return { role: 'music', at: { lane: 'music', x: scatter(e.seq) }, text: { key: 'mix' } }
    case 'mix_point': return { role: 'music', at: on('music', num(d.t)), text: { key: 'mixPoint' } }
    case 'move': return { role: 'music', at: on('music', (num(d.from) + num(d.to)) / 2), text: s.moves.length ? { txt: s.moves[s.moves.length - 1].why } : null }
    case 'peak': return { role: 'music', at: on('music', num(d.t)), text: s.peak ? { txt: s.peak.label } : null }
    case 'loudness': return { role: 'music', at: { lane: 'music', x: .9 }, text: { key: 'loudness' } }
    case 'caption': return { role: 'caps', at: on('caps', num(d.at)), text: s.caps.length ? { txt: s.caps[s.caps.length - 1].text } : null }
    case 'fx': return { role: 'fx', at: on('fx', num(d.at)), text: s.fx.length ? { txt: s.fx[s.fx.length - 1].label } : null }
    case 'sheet': return { role: 'check', at: { lane: 'pic', x: .5 }, text: { key: 'sheet', v: { n: len(d.frames) } } }
    case 'flag': return { role: 'check', at: { lane: 'pic', x: unit((num(d.i) + .5) / Math.max(1, s.sheet?.length ?? 1)) }, text: { key: d.ok === true ? 'flagOk' : 'flagBad', v: { n: num(d.i) + 1 } } }
    case 'play': return { role: 'check', at: { lane: 'pic', x: .06 }, text: { key: 'play' } }
    case 'deliver': return { role: 'check', at: { lane: 'pic', x: .94 }, text: { key: 'deliver' } }
    case 'log': { const role = STEP_ROLE[e.step]; return { role, at: role === 'runner' ? stay(role) : { ...stay(role), x: scatter(e.seq) }, text: s.log.length ? { txt: s.log[s.log.length - 1].text } : null } }
    // A still for the monitor or a wait is nobody's walk.
    default: return null
  }
}

export const emptyCrew = (): Director[] => CREW.map((role) => ({ role, at: HOME[role], from: HOME[role], seq: 0, done: 0, text: null, carry: null }))
/** The second of the film an event works on, when it has one. */
export function headOf(e: CutEvent, s: CutState): number | null {
  const d = e.data
  switch (e.kind) {
    case 'place': return num(d.at)
    case 'caption': case 'fx': return num(d.at)
    case 'move': return num(d.from)
    case 'mix_point': case 'peak': case 'burn': return num(d.t)
    case 'trim': case 'replace': case 'cut_part': { const b = s.pic[num(d.index, -1)]; return b ? b.at : null }
    // The finished version runs through from its first second.
    case 'play': return 0
    default: return null
  }
}
/** The picture of the cutting room and the directors in it, up to any point of the playback. */
export function foldRoom(events: CutEvent[], upTo = events.length): Room {
  let state = emptyCut(), crew = emptyCrew(), last: Role | null = null, head: number | null = null, headSeq = 0
  const trail: Walk[] = []
  for (const e of events.slice(0, upTo)) {
    state = applyCut(state, e)
    const h = headOf(e, state)
    if (h !== null) { head = h; headSeq = e.seq }
    const act = actOf(e, state, crew)
    if (!act) continue
    last = act.role
    const was = crew.find((p) => p.role === act.role)!.at
    if (was.lane !== act.at.lane || was.x !== act.at.x) { trail.push({ role: act.role, from: was, at: act.at, seq: e.seq }); if (trail.length > TRAIL) trail.shift() }
    crew = crew.map((p) => (p.role === act.role ? { role: p.role, from: p.at, at: act.at, seq: e.seq, done: p.done + 1, text: act.text ?? p.text, carry: act.carry ?? null } : p))
  }
  return { state, crew, last, head, headSeq, trail }
}
