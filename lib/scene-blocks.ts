/**
 * The first blocks of a film: 1 block per scene of the shot plan, in film order. A block is 1 clip with cuts,
 * and a scene is the natural unit for that. They can be split and merged afterwards as before.
 */
export function sceneBlocks(shots: { no: number; act: number }[]): { position: number; shot_from: number; shot_to: number }[] {
  const sorted = [...shots].sort((a, b) => a.no - b.no), blocks: { position: number; shot_from: number; shot_to: number }[] = []
  let act: number | null = null
  for (const s of sorted) {
    const last = blocks[blocks.length - 1]
    if (last && s.act === act && s.no === last.shot_to + 1) last.shot_to = s.no
    else blocks.push({ position: blocks.length + 1, shot_from: s.no, shot_to: s.no })
    act = s.act
  }
  return blocks
}

/**
 * Blocks for a selection of shots, for a short version of the film: "3, 5, 7-9, 18" gives 1 block per run of neighbouring shots.
 * Numbers the film does not have are dropped; null means the text names no shot of the film at all.
 */
export function pickedBlocks(text: string, have: number[]): { position: number; shot_from: number; shot_to: number }[] | null {
  const wanted = new Set<number>()
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?$/.exec(part)
    if (!m) continue
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a
    for (let n = Math.min(a, b); n <= Math.max(a, b) && n - Math.min(a, b) < 1000; n++) wanted.add(n)
  }
  const nos = have.filter((n) => wanted.has(n)).sort((x, y) => x - y)
  if (!nos.length) return null
  const blocks: { position: number; shot_from: number; shot_to: number }[] = []
  for (const n of nos) {
    const last = blocks[blocks.length - 1]
    if (last && n === last.shot_to + 1) last.shot_to = n
    else blocks.push({ position: blocks.length + 1, shot_from: n, shot_to: n })
  }
  return blocks
}
