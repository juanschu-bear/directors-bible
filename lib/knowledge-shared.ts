import { z } from 'zod'

/* ───────── The knowledge base ─────────
   What the platform knows about the film maker's own ground: the brand in 6 answers, the ways of thinking the ideas are written from,
   and everything the film maker throws in (articles, documents, loose ideas). Every idea is written from this, never from nothing. */
export const BRAND_FIELDS = ['who', 'stands', 'audience', 'terms', 'rules', 'proof'] as const
export type BrandField = (typeof BRAND_FIELDS)[number]
export type Brand = Record<BrandField, string>
export const EMPTY_BRAND: Brand = { who: '', stands: '', audience: '', terms: '', rules: '', proof: '' }

/** The ways of thinking an idea can be written from. The principle is what the model is told; the page shows its own names. */
export const MINDS = {
  reptile: 'The reptile brain: people move away from loss and towards safety, control and status. Find the fear or the status at stake, in the cultural code of the audience, and build the idea on it.',
  proof: 'Proof instead of promise: show the result happening on screen instead of claiming it. Dream outcome high, effort low, doubt removed by something the viewer sees with their own eyes.',
  thesis: "The film maker's own thesis, taken from the brand: state it as a provocation that splits the audience, then make it undeniable with 1 concrete scene.",
  principles: 'First principles: strip the subject down to what is physically true, drop every assumption the market repeats, and show the thing others call impossible as the obvious next step.',
  investor: 'The investor: would anyone put money on this? Name the most expensive problem, the size of what is lost every month, and why now.',
} as const
export type MindId = keyof typeof MINDS
export const MIND_IDS = Object.keys(MINDS) as MindId[]
export const DEFAULT_MINDS: MindId[] = ['reptile', 'proof', 'thesis']

const text = (max: number) => z.string().trim().max(max).default('')
export const brandInput = z.object({
  brand: z.object({ who: text(1500), stands: text(2500), audience: text(1500), terms: text(1500), rules: text(2000), proof: text(4000) }).strict(),
  minds: z.array(z.enum(MIND_IDS as [MindId, ...MindId[]])).min(2).max(5),
}).strict()
export const knowledgeInput = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().max(60).default(''),
  body: z.string().trim().min(1).max(40000),
  source: z.union([z.literal(''), z.url().max(600)]).default(''),
}).strict()
export const categoryInput = z.string().trim().max(60)

export function readBrand(v: unknown): Brand {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  return Object.fromEntries(BRAND_FIELDS.map((k) => [k, typeof o[k] === 'string' ? (o[k] as string).trim() : ''])) as Brand
}
export const readMinds = (v: unknown): MindId[] => { const m = (Array.isArray(v) ? v : []).filter((x): x is MindId => MIND_IDS.includes(x as MindId)); return m.length >= 2 ? [...new Set(m)] : DEFAULT_MINDS }
/** A brand is usable once it says who speaks and what they stand for. */
export const brandReady = (b: Brand) => b.who.length > 0 && b.stands.length > 0

export type KnowledgeNote = { title: string; category: string; body: string }
/** The ground every idea is written from. */
export type Ground = { brand: string; minds: { id: MindId; name: string; principle: string }[]; notes: string }
const BRAND_HEADS: Record<BrandField, string> = { who: 'Who speaks', stands: 'What they stand for', audience: 'Who they speak to', terms: 'Their words, and words they never use', rules: 'Rules every video must keep', proof: 'Real cases, stories and proof' }
/** How much of the knowledge base 1 question may carry. The newest entries come first; a long entry gives its beginning. */
export const NOTES_LIMIT = 14000
export function buildGround(brand: Brand, minds: MindId[], names: Record<MindId, string>, notes: KnowledgeNote[]): Ground | null {
  if (!brandReady(brand)) return null
  let room = NOTES_LIMIT
  const kept: string[] = []
  for (const n of notes) {
    if (room < 300) break
    const part = `## ${n.title}${n.category ? ` (${n.category})` : ''}\n${n.body.slice(0, Math.min(3500, room))}`
    kept.push(part); room -= part.length
  }
  return {
    brand: BRAND_FIELDS.filter((k) => brand[k]).map((k) => `${BRAND_HEADS[k]}:\n${brand[k]}`).join('\n\n'),
    minds: minds.map((id) => ({ id, name: names[id], principle: MINDS[id] })),
    notes: kept.join('\n\n'),
  }
}
