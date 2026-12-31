// A wish on a finished video: 1 sentence on the video itself becomes an order. The gallery sends it, the order window takes it.

/** The gallery raises this on the window; the order window opens with the video as its material and the wish already written. */
export const WISH_EVENT = 'dos:wish'
/** fromNote: the wish is a note that was already written on the video; it is cleared once its order has started. */
export type VideoWish = { variantId: string; wish: string; fromNote?: boolean }

/** The toolbox raises this with 1 sentence for the wish ("Mit B-Roll aus meinem Material."); the order window opens with it and takes the event, so nobody else has to. */
export const TOOL_EVENT = 'dos:tool'
export type ToolWish = { wish: string }
/** Adds a tool's sentence to what is already written; the same sentence is never written twice. */
export const withTool = (wish: string, tool: string) => (wish.includes(tool) ? wish : [wish.trim(), tool].filter(Boolean).join(' '))

/**
 * The clips a video of the director stands on: the ones somebody speaks in, in the order they are used, without pictures laid over them
 * and without footage found elsewhere ("x:"). A new order takes these, because the finished video already has its captions and music in the picture.
 */
export function speakersOf(g: { sources: string[]; cut?: { all: string[]; plan: { keep: { clip: number }[] } } }): string[] {
  const ids = g.cut ? g.cut.plan.keep.map((k) => g.cut!.all[k.clip]) : g.sources
  return [...new Set(ids.filter((id): id is string => !!id && !id.startsWith('x:')))]
}

/** The clips a video of a series stands on: every part of it names its clip. */
export function partClips(plan: unknown): string[] {
  const parts = (plan as { parts?: unknown } | null)?.parts
  if (!Array.isArray(parts)) return []
  return [...new Set(parts.map((p) => (p as { clipId?: unknown } | null)?.clipId).filter((id): id is string => typeof id === 'string' && !!id && !id.startsWith('x:')))]
}
