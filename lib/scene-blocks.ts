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
