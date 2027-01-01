import { CAPTION_INFO, CAPTION_STYLES, type CaptionStyle } from './series/captions'

/**
 * The toolbox: everything the directors can do with a video, in 7 drawers, each with whether it works today.
 * The words live in the dictionaries under `toolbox.items`, the example pictures under /series/toolbox. Free of React, so the page and the tests read the same list.
 *
 * on: chosen in an order. always: every cut has it. cost: made on request, for money. setup: built, but the access it needs is not connected. soon: planned.
 */
export type ToolStatus = 'on' | 'always' | 'cost' | 'setup' | 'soon'
/** What depends on an access key: the free footage database and the generated camera angles. */
export type ToolAccess = { free: boolean; angle: boolean }
/** tall: an upright example beside its text. strip: a flat one above it. wide: a landscape picture above it. */
type Shape = 'tall' | 'strip' | 'wide'
export type Tool = { id: string; status: ToolStatus | ((a: ToolAccess) => ToolStatus); shape?: Shape }

const on = (...ids: string[]): Tool[] => ids.map((id) => ({ id, status: 'on' }))
const always = (...ids: string[]): Tool[] => ids.map((id) => ({ id, status: 'always' }))
const soon = (...ids: string[]): Tool[] => ids.map((id) => ({ id, status: 'soon' }))

export const DRAWERS = [
  { key: 'you', tone: 't1', shape: 'tall', tools: [
    ...on('zoom', 'behind', 'block', 'circle', 'split'), ...always('follow'),
    { id: 'angle', status: (a: ToolAccess) => (a.angle ? 'cost' : 'setup') }, ...soon('card', 'room', 'world')] },
  { key: 'pictures', tone: 't2', shape: 'tall', tools: [
    ...on('broll'), { id: 'free', status: (a: ToolAccess) => (a.free ? 'on' : 'setup') }, { id: 'made', status: 'cost' },
    ...soon('photo', 'ui', 'paperworld', 'product', 'remake')] },
  { key: 'type', tone: 't3', shape: 'tall', tools: [...on('words', 'bigword'), ...soon('wall', 'controls')] },
  { key: 'cut', tone: 't4', shape: 'strip', tools: [...on('pauses', 'series', 'formats', 'lengths'), ...always('look', 'check'), ...soon('beat')] },
  { key: 'sound', tone: 't5', shape: 'strip', tools: [...on('duck'), ...always('voice', 'loud', 'sfx'), ...soon('langs')] },
  { key: 'open', tone: 't3', shape: 'tall', tools: [...always('board'), ...soon('o_anti', 'o_question', 'o_number', 'o_first', 'o_silence', 'o_warn', 'o_proof', 'o_promise')] },
  { key: 'long', tone: 't4', shape: 'wide', tools: [
    ...on('l_number', 'l_quote', 'l_clip'),
    ...soon('l_chapter', 'l_chain', 'l_layers', 'l_product', 'l_session', 'l_before', 'l_with', 'l_bars', 'l_time', 'l_sum', 'l_lights', 'l_steps', 'l_end')] },
] as const satisfies readonly { key: string; tone: string; shape: Shape; tools: readonly Tool[] }[]
export type DrawerKey = (typeof DRAWERS)[number]['key']
/** The caption styles lie in the lettering drawer as 1 shelf; each of them works in an order. */
export const SHELF: DrawerKey = 'type'

export const statusOf = (tool: Tool, access: ToolAccess): ToolStatus => (typeof tool.status === 'function' ? tool.status(access) : tool.status)
/** Usable today: in an order, in every cut, or on request. */
export const works = (s: ToolStatus) => s === 'on' || s === 'always' || s === 'cost'

export const SHOWS = ['all', 'now', 'later'] as const
export type Show = (typeof SHOWS)[number]
export const readShow = (v: unknown): Show => (SHOWS as readonly unknown[]).includes(v) ? (v as Show) : 'all'

export type OpenDrawer = { key: DrawerKey; tone: string; shape: Shape; tools: { id: string; status: ToolStatus }[]; styles: CaptionStyle[]; now: number; total: number }
/** The drawers as the page shows them: what works first, only the chosen part, and how much of each drawer works. */
export function openDrawers(access: ToolAccess, show: Show = 'all'): OpenDrawer[] {
  return DRAWERS.map((d) => {
    const tools = (d.tools as readonly Tool[]).map((t) => ({ id: t.id, status: statusOf(t, access) }))
    const styles = d.key === SHELF ? [...CAPTION_STYLES] : []
    const ready = tools.filter((t) => works(t.status)), later = tools.filter((t) => !works(t.status))
    return {
      key: d.key, tone: d.tone, shape: d.shape, now: ready.length + styles.length, total: tools.length + styles.length,
      tools: show === 'now' ? ready : show === 'later' ? later : [...ready, ...later], styles: show === 'later' ? [] : styles,
    }
  })
}
export const energyOf = (s: CaptionStyle) => CAPTION_INFO[s].energy
