/**
 * The self-check of 1 finished video: what the director measured on the file and what he saw when he looked at it, before he handed it over.
 * A finding is serious when the video can't go out like this (no sound, black picture); a note is something to look at.
 */
export const CHECK_AREAS = ['length', 'sound', 'picture', 'captions', 'blocks', 'look'] as const
export type CheckArea = (typeof CHECK_AREAS)[number]
/** Measured on the file: length, nosound, silence, quiet, loud, black, frozen, bright, dark, captions, block. Seen by the director: seen. */
export type CheckKind = 'length' | 'nosound' | 'silence' | 'quiet' | 'loud' | 'black' | 'frozen' | 'bright' | 'dark' | 'captions' | 'block' | 'seen'
export type CheckFinding = {
  kind: CheckKind; area: CheckArea; level: 'serious' | 'note'
  /** Where in the video, in seconds; null when it concerns the whole video. */
  at: number | null
  /** The measured figure the sentence names: seconds, or a share in percent. */
  n?: number
  /** What the director saw, in his own words, in the language of the order. Only with kind seen. */
  text?: string
}
export type SelfCheck = {
  /** How many pictures of the finished video the director looked at; 0 when he only measured. */
  looked: number
  /** The areas that were checked at all: captions only when ordered, blocks only when the video has some. */
  areas: CheckArea[]
  findings: CheckFinding[]
}

export type CheckState = 'ok' | 'note' | 'serious'
const worst = (list: CheckFinding[]): CheckState => (list.some((f) => f.level === 'serious') ? 'serious' : list.length ? 'note' : 'ok')
/** How the whole video came out, and each checked area on its own. */
export const checkState = (c: SelfCheck): CheckState => worst(c.findings)
export const areaState = (c: SelfCheck, a: CheckArea): CheckState => worst(c.findings.filter((f) => f.area === a))
/** The findings in the order they are read: the serious ones first, then by their place in the video. */
export const sortedFindings = (c: SelfCheck) => [...c.findings].sort((a, b) => Number(b.level === 'serious') - Number(a.level === 'serious') || (a.at ?? -1) - (b.at ?? -1))
