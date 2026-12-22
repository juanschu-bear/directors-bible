import ranges from '@/data/blocks.json'
import master from '@/data/master_prompt.json'
import type { Shot } from '@/lib/shots'

export type Block = {
  no: number
  from: number
  to: number
  shots: Shot[]
  total: number
  cuts: { shot: number; start: number; end: number }[]
  refs: string[]
  missing: string[]
}

// Block plan for the video stage. Seed from the first full pass (2026-11-28); editable once the database exists.
export function planBlocks(shots: Shot[], custom?: number[][]): Block[] {
  return (custom ?? (ranges as number[][])).map(([from, to], i) => {
  const list = shots.filter((s) => s.no >= from && s.no <= to)
  let t = 0
  const cuts = list.map((s) => {
    const c = { shot: s.no, start: t, end: t + s.dur }
    t += s.dur
    return c
  })
  const all = [...new Set(list.flatMap((s) => s.attach.split(',').map((x) => x.trim()).filter(Boolean)))]
  return {
    no: i + 1, from, to, shots: list, total: t, cuts,
    refs: all.filter((r) => !r.includes('to create')),
    missing: all.filter((r) => r.includes('to create')).map((r) => r.replace(/\s*\(to create\)/, '')),
  }
  })
}

export const masterPrompt = master

const f1 = (n: number) => n.toFixed(1)

// The prompt text goes to the video agent, so it is always English, whatever the interface language.
export function blockPrompt(block: Block, modelLine: string, shotCount: number, project: { title: string; aspect_ratio: string }) {
  const first = block.shots[0]
  let out = master.text + '\n\n\nATTACHED SHOT PLANNER EXCERPT (source of truth)\n'
  out += `${project.title}: Shot Planner. Excerpt: Shots ${block.from} to ${block.to} of ${shotCount}. Act ${first.act}: ${first.actSub}. Total ${f1(block.total)} s. Format ${project.aspect_ratio}.\n`
  for (const s of block.shots) {
    out += `\nShot ${s.no}\nSize: ${s.size}\nAngle: ${s.angle}\nCamera movement: ${s.move}\nDuration: ${f1(s.dur)} s\nImage and action: ${s.desc} ${s.action}\nNarrative purpose: ${s.purpose}\nReference images: ${s.attach}\nDialogue: ${s.vo ?? 'No dialogue'}\n`
  }
  out += '\nADDITIONAL RULES FOR THIS RUN\n'
  out += '- Produce ONE single video for this excerpt, with hard cuts inside it. Do not deliver separate videos per shot.\n'
  out += `- Cut times must be exact: ${block.cuts.map((c) => `${f1(c.start)} to ${f1(c.end)} s = Shot ${c.shot}`).join('; ')}.\n`
  out += '- Use each reference image only for the shots that list it under "Reference images". Do not let a reference from one shot change another shot.\n'
  out += '- A reference marked "(to create)" does not exist as an image. Build that view from the shot text and the other references only.\n'
  out += '- No attached image is a starting frame unless it already shows exactly the framing of the first shot.\n'
  if (project.title === 'The Long Table' && block.to < 20) out += '- All lanterns stay unlit in these shots.\n'
  out += "- Keep every character's wardrobe exactly as in the references. Do not change clothing.\n"
  out += '- No background music. Natural ambience only. Spoken lines only where "Dialogue" gives a line, in English.\n'
  out += `\n${modelLine}\n`
  return out
}

/** Added to every shot image prompt: image models drift toward an average slim body unless told to hold the reference. */
export const FIGURE_LINE = 'Every person keeps exactly the body build, weight, height, age, hair and clothing of their reference image. Do not slim anyone down. Everyone is at true human scale: next to a standing adult the top of a dining table is at hip height and the back of a dining chair reaches the waist. Furniture is never knee-high beside a person, and a person in the foreground does not tower over the table like a giant. The main subject is in sharp focus with fine detail.'
